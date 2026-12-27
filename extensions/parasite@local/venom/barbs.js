// The island is loath to let go: barbs stretch after the pointer as it leaves, then pull back. Nothing runs before or after.
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {geometry} from '../island.js';
import {mood} from '../mood.js';
import {Look, Spikes} from './look.js';
import {Barbs as Reach, rootOf} from './reach.js';
import {HALF, Wet} from './sheet.js';
import {isPanel} from './web.js';

const WIDE = 90, DEEP = 130;      // the sheet's scale, and its room beside and below the island

export class Barbs extends Wet {
    _kinds = [Look, Spikes];

    enable() {
        super.enable();
        this._states = new Map();
        this._watchTop();
    }

    disable() {
        super.disable();
        for (const state of [...this._items()])
            this._forget(state, true);
    }

    _watch(actor) {
        if (actor.name !== 'isleIsland' || this._states.has(actor) || !geometry(actor) ||
            typeof actor.hovered !== 'boolean')
            return;
        const state = {actor, growth: {shown: false, canvas: null}};
        const listen = (signal, fn) => actor.connect(signal, () => this._guard(fn));
        state.ids = [
            listen('notify::hovered', () => !actor.hovered && this._start(state)),
            listen('notify::mapped', () => this._clear(state)),
            listen('destroy', () => this._forget(state, false)),
        ];
        this._states.set(actor, state);
    }

    _forget(state, alive) {
        this._states.delete(state.actor);
        this._clear(state);
        if (alive)
            state.ids.forEach(id => state.actor.disconnect(id));
    }

    _start(state) {
        const {actor, growth} = state, box = geometry(actor), s = this._scale;
        if (!box || mood.light || mood.webbed || !actor.mapped || actor.opacity !== 255 || box.width < 100 * s ||
            isPanel({width: box.toWidth, height: box.toHeight}, s) || !this._interface.get_boolean('enable-animations'))
            return;
        this._clear(state);
        state.reach = new Reach(box.width / s);
        const [canvas, look, spikes] = this._sheet(Spikes);
        Object.assign(state, {look, spikes});
        growth.canvas = canvas;
        this._group.insert_child_below(canvas, actor);
        growth.shown = true;
        this._wake();
    }

    _clear({growth}) {
        growth.canvas?.destroy();
        growth.canvas = null;
        growth.shown = false;
    }

    _step(state, dt) {
        const {actor, reach, growth: {canvas}} = state, s = this._scale, box = geometry(actor);
        const [px, py] = global.get_pointer();
        if (!box || mood.webbed || !reach.step(dt, [(px - box.x) / s, (py - box.y) / s])) {
            this._clear(state);
            return false;
        }
        const half = Math.ceil((box.width / 2 + WIDE * s) / HALF), height = Math.ceil(DEEP * s / HALF);
        const x = Math.round(box.x) - half * HALF, y = Math.round(box.y - 8 * s), unit = s / HALF;
        canvas.set_position(x, y);
        canvas.set_size(half * 2, height);
        const monitor = Main.layoutManager.findMonitorForActor(actor) ?? Main.layoutManager.primaryMonitor;
        const sheet = {frame: [half * 2, height], place: [(box.x - x) / HALF, 0, unit, unit * Math.ceil(actor.get_resource_scale() || 1)]};
        state.spikes.setUniforms({...sheet, tips: reach.tips.flatMap((tip, i) => [rootOf(i, box.width / s), tip.x, tip.y, -tip.vx * 0.02])});
        state.look.setUniforms({...sheet, time: [0, 7, 0, 0], room: [0, 0, 0], ...this._light(),
            screen: [(box.x - monitor.x) / s, (y - monitor.y) / s, monitor.width / s, monitor.height / s]});
        canvas.queue_redraw();
        return true;
    }

    // tests only: there is no part of the way to hold them at
    freeze() {}
    unfreeze() {}
}
