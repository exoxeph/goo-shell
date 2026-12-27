// Venom's GitHub panel: a root grows out of its button and forks like a commit graph, flesh fills in between the branches,
// and the panel is what is left when that has dried. Menus hands the panel over (mood.own). GNOME's own opening and closing
// run underneath; as GNOME hides the panel at once, it is a picture of it that the goo takes back.
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import St from 'gi://St';

import {rectOf} from '../growth.js';
import {mood} from '../mood.js';
import {Dried, Root} from './graft-look.js';
import {END, Graft, HEALED, LENGTH, grown} from './graft.js';
import {Look} from './look.js';
import {HALF, Wet} from './sheet.js';
import {FULL} from './web.js';

const ROOM = 40;            // around the panel, for its shadow and the swell
const PATIENCE = 1;         // seconds to wait for GNOME to give a new panel its place
// a panel that shows nothing yet
const HIDDEN = {place: [0, 0, 1, 1], panel: [1, 1, 0, 1], fit: [1, 1], time: [0, 0, 0, 0]};

export class Github extends Wet {
    _kinds = [Dried, Look, Root];

    enable() {
        super.enable();
        this._states = new Map();
        mood.own = (menu, open) => this._guard(() => this._toggle(menu, open)) ?? false;
    }

    disable() {
        mood.own = null;
        super.disable();
        for (const state of [...this._items()])
            this._forget(state);
    }

    // a menu was opened or closed; whether that is for this part
    _toggle(menu, open) {
        let state = this._states.get(menu);
        if (!open) {
            if (state?.waiting === null && this._able && (state.picture || state.graft.bare)) {
                state.graft.close();
                this._show(state);
            } else if (state) {
                this._forget(state);
            }
            return !!state;
        }
        if (menu !== Main.panel.statusArea['codepulse@local']?.menu || !this._able) {
            if (state)
                this._forget(state);
            return false;
        }
        if (!state) {
            state = {menu, graft: null, cuts: new Map(), growth: {shown: false, canvas: null}};
            // it is gone from the screen by the time it says that it has closed
            const close = menu.close;
            state.close = animate => {
                this._guard(() => menu.isOpen && this._keep(state));
                close.call(menu, animate);
            };
            menu.close = state.close;
            state.alive = menu.box.connect('destroy', () => {
                state.alive = 0;
                this._forget(state);
            });
            this._states.set(menu, state);
        }
        this._drop(state, state.picture);
        state.picture?.destroy();
        state.picture = null;
        state.waiting = 0;
        this._show(state);
        return true;
    }

    // the goo is there: what it covers is cut, and GNOME's own black box behind the panel is out of the way
    _show(state) {
        const {menu, picture, growth} = state;
        for (const on of [menu.box, picture]) {
            if (on && !state.cuts.has(on)) {
                const cut = new Dried();
                cut.setUniforms(HIDDEN);
                state.cuts.set(on, cut);
                on.add_effect(cut);
            }
        }
        if (menu._boxPointer._border)
            menu._boxPointer._border.opacity = 0;
        growth.shown = true;
        if (state.graft)
            this._place(state);
        this._wake();
    }

    // the panel as it was, before GNOME hides it
    _keep(state) {
        const {menu, graft, growth} = state, rect = rectOf(menu.box);
        if (!graft || graft.bare || !rect || !this._able)
            return;
        this._drop(state, menu.box);
        growth.canvas?.hide();
        const [x, y, right, bottom] = rect.map(Math.round);
        const picture = this._photo({x, y, width: right - x, height: bottom - y}, Math.ceil(menu.box.get_resource_scale() || 1));
        growth.canvas?.show();
        state.picture?.destroy();
        state.picture = picture;
        this._group.insert_child_above(picture, this._holder(menu));
    }

    // the piece of the screen the menu is in
    _holder(menu) {
        let actor = menu.actor;
        while (actor.get_parent() !== this._group)
            actor = actor.get_parent();
        return actor;
    }

    _drop(state, actor) {
        if (state.cuts.has(actor) && (actor !== state.menu.box || state.alive))
            actor.remove_effect(state.cuts.get(actor));
        state.cuts.delete(actor);
    }

    // all of it is dry, or none is left: as if it had never been there
    _rest(state) {
        const {menu, growth} = state;
        growth.canvas?.destroy();
        for (const on of [...state.cuts.keys()])
            this._drop(state, on);
        state.picture?.destroy();
        growth.canvas = state.picture = state.look = state.goo = null;
        growth.shown = false;
        if (state.alive && menu._boxPointer._border)
            menu._boxPointer._border.opacity = 255;
    }

    _forget(state) {
        const {menu} = state;
        this._states.delete(menu);
        this._rest(state);
        if (menu.close === state.close)
            delete menu.close;
        if (state.alive)
            menu.box.disconnect(state.alive);
    }

    _step(state, dt) {
        if (state.waiting !== null && !this._begin(state, dt))
            return state.growth.shown;
        const {graft} = state, moving = graft.step(dt);
        if (this._frozen === null && !moving) {
            if (graft.opening)
                this._rest(state);
            else
                this._forget(state);
            return false;
        }
        this._place(state);
        return true;
    }

    // a panel opened for the first time has no place yet
    _begin(state, dt) {
        const {menu} = state, rect = menu.box.has_allocation() ? rectOf(menu.box) : null, button = rectOf(menu.sourceActor);
        if (!rect || !button) {
            state.waiting += dt;
            if (state.waiting > PATIENCE)
                this._forget(state);
            return false;
        }
        const s = this._scale;
        state.waiting = null;
        state.button = button;
        const box = {width: (rect[2] - rect[0]) / s, height: (rect[3] - rect[1]) / s,
            root: [((button[0] + button[2]) / 2 - rect[0]) / s, (button[3] - rect[1]) / s - 6]};
        state.graft ??= new Graft(box);
        if (state.graft.front === 0)
            state.drawn = box;
        state.graft.open(box);
        const {growth} = state;
        if (!growth.canvas)
            [growth.canvas, state.look, state.goo] = this._sheet(Root);
        growth.canvas.get_parent()?.remove_child(growth.canvas);
        this._group.insert_child_above(growth.canvas, this._holder(menu));
        return true;
    }

    _place(state) {
        const {menu, growth, graft, picture, drawn, button} = state, s = this._scale;
        if (graft.opening)
            state.rect = rectOf(menu.box) ?? state.rect;
        const [left, top, right, bottom] = state.rect, width = (right - left) / s, height = (bottom - top) / s;
        if (!growth.canvas) {
            [growth.canvas, state.look, state.goo] = this._sheet(Root);
            this._group.insert_child_above(growth.canvas, picture ?? this._holder(menu));
        } else if (picture) {
            this._group.set_child_above_sibling(growth.canvas, picture);
        }
        const {canvas} = growth, dots = Math.ceil(canvas.get_resource_scale() || 1);
        const corner = menu.box.get_theme_node().get_border_radius(St.Corner.TOPLEFT) / s;
        const shared = {
            panel: [width, height, corner, graft.size],
            fit: [drawn.width / width, drawn.height / height],
            time: [graft.front, graft.seed, graft.swell, grown(graft.front) * LENGTH * graft.size],
            lines: graft.lines, kinds: graft.kinds, cells: graft.near,
        };
        for (const [on, cut] of state.cuts) {
            const hidden = picture && on === menu.box;      // closing: only the picture shows
            cut.setUniforms({...shared, frame: [on.width, on.height], place: [0, 0, s, s * dots],
                time: hidden ? [0, 0, 0, 0] : shared.time});
        }
        const x = Math.floor(left - ROOM * s), y = Math.floor(Math.min(top, button[1])), unit = s / HALF;
        const size = [Math.ceil((right - x + ROOM * s) / HALF), Math.ceil((bottom - y + ROOM * s) / HALF)];
        canvas.set_position(x, y);
        canvas.set_size(...size);
        const sheet = {frame: size, place: [(left - x) / HALF, (top - y) / HALF, unit, unit * dots]};
        state.goo.setUniforms({...shared, ...sheet, pill: [button[0] - left, button[1] - top, button[2] - left, button[3] - top].map(v => v / s)});
        const monitor = Main.layoutManager.findMonitorForActor(menu.sourceActor) ?? Main.layoutManager.primaryMonitor;
        const fading = Math.max(0, (graft.front - 0.5) / (END - 0.5));
        state.look.setUniforms({...sheet, ...this._light(), time: [1.2 + (FULL - 1.2) * fading, graft.seed, 0, 0],
            room: [1e5, 1e5, 0], screen: [(left - monitor.x) / s, (top - monitor.y) / s, monitor.width / s, monitor.height / s]});
        canvas.queue_redraw();       // or Look would go on lighting the goo of the first frame
    }

    // tests only: hold it at `t` of the way
    freeze(t) {
        this._frozen = t;
        this._clock?.stop();
        for (const state of this._items()) {
            if (!state.growth.shown || state.waiting !== null && !this._begin(state, 0))
                continue;
            const {graft} = state;
            for (let i = 0; graft.opening && i < 2000 && graft.front < t * END; i++)
                graft.step(0.002);
            if (!graft.opening)
                graft.front = (1 - t) * HEALED;
            this._guard(() => this._place(state));
        }
    }
}
