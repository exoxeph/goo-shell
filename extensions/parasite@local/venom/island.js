// Venom's island: a panel opens as a web shot to its edges, with the goo running down it, and closes the same way back.
// Underneath, Isle changes size as it always does; what shows of it is cut to where the goo has dried. Alerts and
// everything else smaller than a panel move as in Lite.
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {geometry} from '../island.js';
import {mood} from '../mood.js';
import {Cut, Goo, Look, Spikes} from './look.js';
import {HALF, Wet} from './sheet.js';
import {FULL, REACH, Web, isPanel} from './web.js';

const TYPICAL = Math.sqrt(900 * 660);
const NONE = {pill: [0, 0, 0], hang: [0, 0]};

export class Venom extends Wet {
    _kinds = [Cut, Look, Goo, Spikes];

    enable() {
        super.enable();
        this._states = new Map();
        this._watchTop();
    }

    disable() {
        super.disable();
        for (const state of [...this._items()])
            this._forget(state);
    }

    _watch(actor) {
        if (actor.name !== 'isleIsland' || this._states.has(actor) || typeof actor.morph !== 'function' || !geometry(actor))
            return;
        const state = {actor, web: null, closed: null, cuts: new Map(), growth: {shown: false, canvas: null}};
        // the size it is told to take is known here before anything of it has moved
        const morph = actor.morph;
        state.morph = (size, view) => {
            this._guard(() => this._before(state, size));
            morph.call(actor, size, view);
            this._guard(() => state.turn && this._begin(state));
        };
        actor.morph = state.morph;
        const listen = (signal, fn) => actor.connect(signal, () => this._guard(fn));
        state.ids = [
            listen('destroy', () => {
                state.dead = true;
                this._forget(state);
            }),
            listen('notify::mapped', () => !actor.mapped && this._clear(state)),
            // Isle moves on a clock of its own
            listen('geometry-changed', () => state.growth.shown && this._place(state)),
        ];
        this._states.set(actor, state);
    }

    _forget(state) {
        this._states.delete(state.actor);
        this._clear(state);
        if (state.dead)
            return;
        for (const id of state.ids)
            state.actor.disconnect(id);
        if (state.actor.morph === state.morph)
            delete state.actor.morph;
    }

    // about to take `size`: is that a panel opening or closing, and what is needed of it as it still is
    _before(state, size) {
        const {actor, growth} = state, s = this._scale;
        const from = geometry(actor);
        if (!from)
            return;
        const was = isPanel({width: from.toWidth, height: from.toHeight}, s), to = isPanel(size, s);
        if (!to)
            state.closed = this._shape(actor, size);
        const able = this._able && actor.mapped && actor.opacity === 255 && from.width > 1;
        if (!able) {
            this._clear(state);
            return;
        }
        if (was === to) {
            if (to && growth.shown)     // on its way there, and told another size of it
                state.panel = {...size};
            return;
        }
        if (to) {
            state.panel = {...size};
            state.closed ??= this._shape(actor, {width: from.toWidth, height: from.toHeight, radius: from.radius, shoulder: 0});
            this._drop(state, state.picture);
            state.picture?.destroy();
            state.picture = null;
        } else {
            state.panel ??= {width: from.width, height: from.height, radius: from.radius};
            state.room = [from.width / 2 / s, from.height / s, from.radius / s];
            this._keep(state);
        }
        state.turn = to ? 'open' : 'close';
        this._webbed(true);
    }

    // the closed island in logical pixels, as Isle draws one of `size`
    _shape(actor, {width, height, radius, shoulder}) {
        const s = this._scale, top = Math.min(actor.topInset ?? 0, height);
        return {pill: [width / 2 / s, height / s, radius / s], hang: [Math.min(shoulder, (height - top) / 2) / s, top / s]};
    }

    // the panel as it was, while Isle already closes underneath; only the stage can be photographed
    _keep(state) {
        const {actor, growth} = state;
        this._drop(state, actor);
        growth.canvas?.hide();
        const picture = this._photo(actor, Math.ceil(actor.get_resource_scale() || 1));
        growth.canvas?.show();
        state.picture?.destroy();
        state.picture = picture;
        this._group.insert_child_above(state.picture, actor);
    }

    _begin(state) {
        const {actor, growth, picture, panel, closed, turn} = state, s = this._scale;
        state.turn = null;
        const box = {width: panel.width / s, height: panel.height / s, pill: closed.pill[0] * 2, bar: closed.pill[1]};
        if (!state.web) {
            state.web = new Web(box);
            state.web.front = turn === 'close' ? FULL : 0;
        }
        state.web[turn]();
        for (const cut of [actor, picture]) {
            if (cut && !state.cuts.has(cut)) {
                state.cuts.set(cut, new Cut());
                cut.add_effect(state.cuts.get(cut));
            }
        }
        if (!growth.canvas) {
            [growth.canvas, state.look, state.goo] = this._sheet(Goo);
            this._group.insert_child_above(growth.canvas, picture ?? actor);
        } else {
            this._group.set_child_above_sibling(growth.canvas, picture ?? actor);
        }
        growth.shown = true;
        this._step(state, 0);
        this._wake();
    }

    _drop(state, actor) {
        if (state.cuts.has(actor) && !(state.dead && actor === state.actor))
            actor.remove_effect(state.cuts.get(actor));
        state.cuts.delete(actor);
    }

    // the goo and the picture: Isle's own cut goes on until it has its size
    _wipe(state) {
        state.growth.canvas?.destroy();
        this._drop(state, state.picture);
        state.picture?.destroy();
        state.growth.canvas = state.picture = state.look = state.goo = null;
    }

    _clear(state) {
        this._wipe(state);
        this._drop(state, state.actor);
        state.web = state.panel = state.room = state.turn = null;
        state.growth.shown = false;
        this._webbed([...this._items()].some(each => each.growth.shown));
    }

    // the drips under it sit this out
    _webbed(on) {
        mood.webbed = on;
    }

    _step(state, dt) {
        const {actor, web} = state;
        const moving = web.step(dt);
        if (this._frozen === null && !moving) {
            if (!actor.moving) {
                this._clear(state);
                return false;
            }
            if (!web.opening)
                this._wipe(state);
        }
        this._place(state);
        return true;
    }

    _place(state) {
        const {actor, growth: {canvas}, web, panel, picture, closed} = state;
        const now = geometry(actor), s = this._scale;
        if (!web || !now)
            return;
        const logical = {width: panel.width / s, height: panel.height / s};
        const gone = Math.max(0, Math.min(1, (web.front - 1) / 0.35));
        const shared = {
            body: [logical.width / 2, logical.height, panel.radius / s,
                Math.max(0.55, Math.min(1.2, Math.sqrt(logical.width * logical.height) / TYPICAL))],
            time: [web.front, web.seed, web.swell, gone * gone * (3 - 2 * gone)],
            angles: web.lines.map(line => line.angle),
        };
        const dots = Math.ceil(actor.get_resource_scale() || 1);
        for (const [on, cut] of state.cuts) {
            // all that is drawn of it: Isle's layers keep some room around it on the way
            const parts = on === actor ? actor.get_children().filter(each => each.visible && each.width > 0) : [];
            const left = Math.min(0, ...parts.map(each => each.x));
            const width = Math.max(on.width, ...parts.map(each => each.x + each.width)) - left;
            const height = Math.max(on.height, ...parts.map(each => each.y + each.height));
            const own = picture && on === actor;        // closing: it is the closed island already
            cut.setUniforms({...shared, frame: [width, height], place: [now.x - on.x - left, 0, s, s * dots],
                time: own || !canvas ? [0, 0, 0, 0] : shared.time, ...(on === picture ? NONE : closed)});
        }
        if (!canvas)
            return;
        const monitor = Main.layoutManager.findMonitorForActor(actor) ?? Main.layoutManager.primaryMonitor;
        const half = Math.ceil((panel.width / 2 + REACH * s) / HALF), height = Math.ceil((panel.height + REACH * s) / HALF);
        const x = Math.round(now.x) - half * HALF, unit = s / HALF;
        canvas.set_position(x, actor.y);
        canvas.set_size(half * 2, height);
        const sheet = {frame: [half * 2, height], place: [(now.x - x) / HALF, 0, unit, unit * dots]};
        state.goo.setUniforms({...shared, ...sheet,
            ends: web.lines.flatMap(({from, to}) => [...from, ...to]),
            state: web.lines.flatMap(line => [line.out, line.hit, line.wave, line.turns])});
        state.look.setUniforms({...sheet, time: shared.time, ...this._light(),
            room: picture ? state.room : [now.width / 2 / s, now.height / s, now.radius / s],
            screen: [(now.x - monitor.x) / s, (actor.y - monitor.y) / s, monitor.width / s, monitor.height / s]});
        canvas.queue_redraw();       // or Look would go on lighting the goo of the first frame
    }

    // tests only: hold it at `t` of the way
    freeze(t) {
        this._frozen = t;
        this._clock?.stop();
        for (const state of this._items()) {
            const {web, growth} = state;
            if (!growth.shown)
                continue;
            for (let i = 0; web.opening && i < 2000 && web.front < t * FULL; i++)
                web.step(0.002);
            if (!web.opening)
                web.front = (1 - t) * FULL;
            this._guard(() => this._step(state, 0));
        }
    }
}
