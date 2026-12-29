// What Venom's menus and dialogs share: a box GNOME opens is cut to where the goo over it has dried. GNOME's own opening and
// closing run underneath; as it hides a box at once, it is a picture of it that the goo takes back.
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {rectOf} from '../growth.js';
import {HALF, Wet} from './sheet.js';

const ROOM = 40;            // around the box, for its shadow and the swell
const PATIENCE = 1;         // seconds to wait for GNOME to give a new box its place

export class Carry extends Wet {
    enable() {
        super.enable();
        this._states = new Map();
    }

    disable() {
        super.disable();
        for (const state of [...this._items()])
            this._forget(state);
    }

    // For the parts: `_kinds` = [what cuts, Look, the height picture].
    // _make(state, box): its numbers, laid out; _draw(state, size, corner): {cut, goo, look, x: where their 0 is, from its left}

    /** `key` has opened `box`, which hangs from what `anchor()` tells. corner: its corners, where its style does not say. */
    _opened(key, {box, anchor, border = null, style = null, corner = null}) {
        let state = this._states.get(key);
        if (!state) {
            state = {key, box, anchor, border, corner, plain: corner !== null, web: null, picture: null, cuts: new Map(), growth: {shown: false, canvas: null}};
            state.alive = box.connect('destroy', () => {
                state.alive = 0;
                state.cuts.delete(box);
                this._guard(() => !state.picture && this._forget(state));
            });
            this._states.set(key, state);
            if (style !== null) {
                state.style = [box.get_style()];
                box.set_style(`${state.style[0] ?? ''} ${style}`);
            }
        }
        this._drop(state, state.picture);
        state.picture?.destroy();
        state.picture = null;
        state.waiting = 0;
        this._show(state);
        return state;
    }

    /** It closes; true: with goo. */
    _closed(state) {
        if (state.waiting === null && this._able && (state.picture || state.web.bare)) {
            state.web.close();
            this._show(state);
            return true;
        }
        this._forget(state);
        return false;
    }

    // the goo is there: what it covers is cut, and GNOME's own box behind it is out of the way
    _show(state) {
        const {box, picture, growth, border} = state, [Dried] = this._kinds;
        for (const on of [state.alive ? box : null, picture]) {
            if (on && !state.cuts.has(on)) {
                const cut = new Dried();
                cut.setUniforms(this._hidden);
                state.cuts.set(on, cut);
                on.add_effect(cut);
            }
        }
        if (border)
            border.opacity = 0;
        growth.shown = true;
        if (state.web)
            this._place(state);
        this._wake();
    }

    /** The box as it is, before GNOME hides it. */
    _keep(state) {
        const {box, web, growth} = state, rect = rectOf(box);
        if (!web || web.bare || !rect || !this._able)
            return;
        this._drop(state, box);
        growth.canvas?.hide();
        const [x, y, right, bottom] = rect.map(Math.round);
        const picture = this._photo({x, y, width: right - x, height: bottom - y}, Math.ceil(box.get_resource_scale() || 1));
        growth.canvas?.show();
        state.picture?.destroy();
        state.picture = picture;
        state.rect = rect;
        this._group.insert_child_above(picture, this._holder(state));
    }

    // the piece of the screen the box is in
    _holder(state) {
        if (!state.alive)
            return state.picture;
        let actor = state.box;
        while (actor.get_parent() !== this._group)
            actor = actor.get_parent();
        return actor;
    }

    _drop(state, actor) {
        if (state.cuts.has(actor) && (actor !== state.box || state.alive))
            actor.remove_effect(state.cuts.get(actor));
        state.cuts.delete(actor);
    }

    // all of it is dry, or none is left: as if it had never been there
    _rest(state) {
        const {growth, border} = state;
        growth.canvas?.destroy();
        for (const on of [...state.cuts.keys()])
            this._drop(state, on);
        state.picture?.destroy();
        growth.canvas = state.picture = state.look = state.goo = null;
        growth.shown = false;
        if (state.alive && border && !state.style)
            border.opacity = 255;
    }

    _forget(state) {
        this._states.delete(state.key);
        this._rest(state);
        if (!state.alive)
            return;
        state.box.disconnect(state.alive);
        if (state.style) {
            state.box.set_style(state.style[0]);
            if (state.border)
                state.border.opacity = 255;
        }
    }

    _step(state, dt) {
        if (state.waiting !== null && !this._begin(state, dt))
            return state.growth.shown;
        const {web} = state, moving = web.step(dt);
        if (this._frozen === null && !moving) {
            if (web.opening)
                this._rest(state);
            else
                this._forget(state);
            return false;
        }
        this._place(state);
        return true;
    }

    // a box opened for the first time has no place yet
    _begin(state, dt) {
        const {box} = state, rect = box.has_allocation() ? rectOf(box) : null, button = state.anchor();
        if (!rect || !button) {
            state.waiting += dt;
            if (state.waiting > PATIENCE)
                this._forget(state);
            return false;
        }
        state.waiting = null;
        Object.assign(state, {rect, button});
        this._make(state, this._sizes(state));
        const {growth} = state;
        if (!growth.canvas)
            [growth.canvas, state.look, state.goo] = this._sheet(this._kinds[2]);
        growth.canvas.get_parent()?.remove_child(growth.canvas);
        this._group.insert_child_above(growth.canvas, this._holder(state));
        return true;
    }

    // in logical pixels, the button from the box's corner
    _sizes({rect: [left, top, right, bottom], button}) {
        const s = this._scale;
        return {width: (right - left) / s, height: (bottom - top) / s, pill: [button[0] - left, button[1] - top, button[2] - left, button[3] - top].map(v => v / s)};
    }

    _place(state) {
        const {box, growth, web, picture, button} = state, s = this._scale;
        if (web.opening && state.alive)
            state.rect = rectOf(box) ?? state.rect;
        const [left, top, right, bottom] = state.rect;
        if (!growth.canvas) {
            [growth.canvas, state.look, state.goo] = this._sheet(this._kinds[2]);
            this._group.insert_child_above(growth.canvas, picture ?? this._holder(state));
        } else if (picture) {
            this._group.set_child_above_sibling(growth.canvas, picture);
        }
        const {canvas} = growth, dots = Math.ceil(canvas.get_resource_scale() || 1);
        if (state.alive && !state.plain)
            state.corner = box.get_theme_node().get_border_radius(St.Corner.TOPLEFT) / s;
        const {cut, goo, look, x: middle = 0} = this._draw(state, this._sizes(state), state.corner);
        for (const [on, dried] of state.cuts) {
            const hidden = picture && on === box;      // closing: only the picture shows
            dried.setUniforms({...cut, frame: [on.width, on.height], place: [middle * s, 0, s, s * dots], ...hidden ? this._hidden : null});
        }
        const x = Math.floor(Math.min(left, button[0]) - ROOM * s), y = Math.floor(Math.min(top, button[1])), unit = s / HALF;
        const size = [Math.ceil((Math.max(right, button[2]) - x + ROOM * s) / HALF), Math.ceil((Math.max(bottom, button[3]) - y + ROOM * s) / HALF)];
        canvas.set_position(x, y);
        canvas.set_size(...size);
        const sheet = {frame: size, place: [(left - x) / HALF + middle * unit, (top - y) / HALF, unit, unit * dots]};
        state.goo.setUniforms({...goo, ...sheet});
        const at = left + middle * s, monitor = Main.layoutManager.monitors.find(each => at >= each.x && at < each.x + each.width &&
            top >= each.y && top < each.y + each.height) ?? Main.layoutManager.primaryMonitor;
        state.look.setUniforms({...sheet, ...this._light(), ...look,
            screen: [(at - monitor.x) / s, (top - monitor.y) / s, monitor.width / s, monitor.height / s]});
        canvas.queue_redraw();       // or Look would go on lighting the goo of the first frame
    }

    // tests only: hold it at `t` of the way
    freeze(t) {
        this._frozen = t;
        this._clock?.stop();
        for (const state of this._items()) {
            if (!state.growth.shown || state.waiting !== null && !this._begin(state, 0))
                continue;
            this._hold(state.web, t);
            this._guard(() => this._place(state));
        }
    }
}
