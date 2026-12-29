// Venom's app windows: the goo comes up from the app's icon in the taskbar and dries into the window, and takes it down
// again (apps.js). GNOME still opens, minimises and closes them. Its own animation of one that comes up or goes down is ended
// at once, the ordinary way, and a clone of the window is what shows; of one that closes, a picture. Lite's Windows hands
// them over (mood.apps); dialogs stay with it.
import Clutter from 'gi://Clutter';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {mood} from '../mood.js';
import {isApp} from '../windows.js';
import {Short, UP} from './apps.js';
import {Climb, Dry, ROUND} from './apps-look.js';
import {Look} from './look.js';
import {PACE, Wet} from './sheet.js';
import {FULL} from './web.js';

const MOST = 4;             // windows at once
const SLOWER = 1.18;        // than its sample: that was a little too quick to watch, day in day out
const AROUND = 40;          // logical pixels around the window, for its shadow

const boxOf = ({x, y, width, height}) => ({x, y, width, height});
const isLauncher = win => /vicinae/i.test(win.get_wm_class() ?? '');       // the island pours that one out itself

export class Apps extends Wet {
    _kinds = [Look, Climb, Dry];

    enable() {
        super.enable();
        this._states = new Map();
        const wm = global.window_manager, on = (from, signal, fn) => from.connectObject(signal, (_, ...args) => {
            this._guard(() => fn(...args));
        }, this);
        on(wm, 'minimize', actor => this.takes(actor) && this._down(actor));
        on(wm, 'unminimize', actor => this._takes(actor, '_unminimizing') && this._rise(actor));
        on(wm, 'size-change', actor => this._forget(actor));
        on(wm, 'switch-workspace', () => this._clear());
        on(global.display, 'restacked', () => this._states.forEach(state => state.layer.get_parent() && this._stack(state)));
        on(Main.overview, 'showing', () => this._clear());
        this._changed = this._interface.connect('changed::enable-animations', () => this._guard(() => this._clear()));
        mood.apps = (actor, closing) => isLauncher(actor.meta_window) ||
            (this._guard(() => (closing ? this._close(actor) : this._open(actor))) ?? false);
    }

    disable() {
        mood.apps = null;
        global.window_manager.disconnectObject(this);
        Main.overview.disconnectObject(this);
        global.display.disconnectObject(this);
        if (this._changed)
            this._interface.disconnect(this._changed);
        this._changed = 0;
        super.disable();
        this._clear();
    }

    // whether GNOME is animating it, and it is one for the goo
    _takes(actor, doing) {
        const win = actor.meta_window;
        return !!win && this._able && Main.wm[doing]?.has(actor) && (this._states.size < MOST || this._states.has(actor)) &&
            actor.get_parent() === global.window_group && isApp(win) && win.get_window_type() === Meta.WindowType.NORMAL &&
            !win.get_transient_for() && !isLauncher(win) && !!this._monitor(win);
    }

    /** Whether it goes down in goo now. */
    takes(actor) {
        return this._takes(actor, '_minimizing') || !!this._states.get(actor)?.under;
    }

    _monitor(win) {
        return Main.layoutManager.monitors[win.get_monitor()];
    }

    // a new window. GNOME may wait for the overview to go away before it starts
    _open(actor) {
        if (!this._takes(actor, '_mapping'))
            return false;
        const state = this._state(actor);
        state.growth.shown = false;
        state.waits = actor.connect('notify::opacity', () => this._guard(() => {
            if (!actor.get_transition('opacity'))
                return;
            actor.disconnect(state.waits);
            state.waits = 0;
            this._rise(actor);
        }));
        return true;
    }

    _rise(actor) {
        const state = this._states.get(actor) ?? this._state(actor);
        actor.remove_all_transitions();         // GNOME puts it where it belongs, and is done with it
        actor.opacity = 0;
        state.hidden = true;
        state.under = false;
        state.over = null;
        state.web.rise();
        this._start(state);
    }

    _down(actor) {
        const state = this._states.get(actor) ?? this._state(actor, true);
        this._remember(state);
        actor.remove_all_transitions();
        this._seen(state);
        state.under = true;
        state.web.sink();
        this._start(state);
    }

    _close(actor) {
        if (!this._takes(actor, '_destroying'))
            return false;
        const state = this._states.get(actor) ?? this._state(actor, true);
        this._seen(state);
        this._remember(state);
        const content = actor.paint_to_content(null);
        if (!content) {
            this._forget(actor);
            return false;
        }
        this._lay(state);
        const {width, height} = state.buffer;
        state.view.destroy();
        state.view = new St.Widget({content, width, height, reactive: false});
        state.pane.add_child(state.view);
        actor.set_clip(0, 0, 0, 0);             // GNOME fades it out where nobody sees it
        state.gone = true;
        state.web.sink();
        this._start(state);
        return true;
    }

    // what is in front of it now: GNOME puts a window that is minimised behind all others at once
    _remember(state) {
        const list = global.window_group.get_children(), from = list.indexOf(state.layer.get_parent() ? state.layer : state.actor);
        state.over = list.slice(from + 1).filter(each => each.visible && (each.meta_window || each.name === state.layer.name));
    }

    // its goo right over the window, or, once that is on its way out, where that was
    _stack({actor, layer, over}) {
        const group = global.window_group;
        if (over) {
            const list = group.get_children(), next = over.find(each => list.includes(each) && each.visible) ?? null;
            if (layer.get_next_sibling() === next)
                return;
            if (next)
                group.set_child_below_sibling(layer, next);
            else
                group.set_child_above_sibling(layer, null);
        } else if (actor?.get_parent() === group && actor.get_next_sibling() !== layer) {
            group.set_child_above_sibling(layer, actor);
        }
    }

    // the real window as it was
    _seen(state) {
        if (state.waits)
            state.actor.disconnect(state.waits);
        state.waits = 0;
        if (state.hidden)
            state.actor.opacity = 255;
        state.hidden = false;
    }

    /** `there`: it is on the desktop already. */
    _state(actor, there = false) {
        const layer = new St.Widget({reactive: false, name: 'gooVenomApp'});
        const pane = new St.Widget({reactive: false, clip_to_allocation: true}), dry = new Dry(), web = new Short();
        pane.add_effect(dry);
        layer.add_child(pane);
        const view = new Clutter.Clone({source: actor});
        pane.add_child(view);
        web.t = there ? UP : 0;
        const state = {actor, layer, pane, dry, view, web, win: actor.meta_window, waits: 0, hidden: false, under: false, gone: false, over: null,
            growth: {shown: true, canvas: layer}};
        this._states.set(actor, state);
        actor.connectObject('destroy', () => this._guard(() => {
            state.actor = null;
            if (!state.gone)
                this._forget(actor);
        }), layer);
        return state;
    }

    _start(state) {
        this._lay(state);
        this._place(state);
        state.growth.shown = true;
        this._wake();
    }

    // where the window and its icon are now
    _lay(state) {
        const {win, actor, web, layer} = state, s = this._scale;
        const frame = boxOf(win.get_frame_rect()), buffer = boxOf(win.get_buffer_rect()), monitor = this._monitor(win) ?? state.monitor;
        Object.assign(state, {frame, buffer, monitor});
        const middle = frame.x + frame.width / 2, icon = this._icon(win, monitor), [wide, high] = [frame.width / s, frame.height / s];
        web.lay(wide, high, icon && icon[1] > frame.y + frame.height - 40 * s ? [(icon[0] - middle) / s, (icon[1] - frame.y) / s] : null);
        // the sheet has the window and the threads
        const foot = web.icon ?? [0, high], left = Math.min(-wide / 2, foot[0]) - 30, right = Math.max(wide / 2, foot[0]) + 30;
        const size = [right - left, Math.max(high, foot[1]) + 30].map(Math.ceil);
        if (state.sheet?.key !== size.join()) {
            state.sheet?.frame.destroy();
            state.sheet = {...this._wide(Climb, ...size), key: size.join()};
            layer.add_child(state.sheet.frame);
        }
        state.at = [-left, 0];
        state.sheet.frame.set_position(middle + left * s, frame.y);
        // the clone, or the picture, over the window itself
        const {pane, view} = state, room = AROUND * s;
        pane.set_position(buffer.x - room, buffer.y - room);
        pane.set_size(buffer.width + 2 * room, buffer.height + 2 * room);
        view.set_position(room, room);
        if (layer.get_parent() !== global.window_group)
            global.window_group.insert_child_above(layer, actor);
    }

    // [x, y] of the middle of its icon on the taskbar of that monitor, or null
    _icon(win, monitor) {
        const on = ([x, y, w, h]) => (w > 1 && x >= monitor.x && x < monitor.x + monitor.width && y >= monitor.y && y < monitor.y + monitor.height
            ? [x + w / 2, y + h / 2] : null);
        const [ok, {x, y, width, height}] = win.get_icon_geometry();
        const own = ok ? on([x, y, width, height]) : null;
        if (own)
            return own;
        // a new one has none yet: where its app is, or else where new apps come
        const icons = global.zorinTaskbar?.panels?.find(panel => panel.monitor?.index === monitor.index)?.taskbar?._box?.get_children() ?? [];
        const app = Shell.WindowTracker.get_default().get_window_app(win), seen = icons.filter(icon => icon.mapped && icon.width > 1);
        const icon = seen.find(({child}) => child?._delegate?.app === app) ?? seen.at(-1);
        return icon ? on([...icon.get_transformed_position(), ...icon.get_transformed_size()]) : null;
    }

    _step(state, dt) {
        const moving = state.web.step(dt / PACE / SLOWER);
        if (!moving && this._frozen === null) {
            this._forget(state.actor, state);
            return false;
        }
        this._place(state);
        return moving;
    }

    _place(state) {
        const {win, web, pane, dry, sheet, frame, buffer, monitor, at, gone} = state, s = this._scale, dots = this._dots;
        if (!gone) {
            const now = win.get_frame_rect();
            if (['x', 'y', 'width', 'height'].some(key => now[key] !== frame[key]))
                return void (this._lay(state), this._place(state));
        }
        this._stack(state);
        const {pane: size, run, ends, ways} = web.uniforms(), {seed, calm} = web, whole = win.get_maximized?.() || win.is_maximized?.();
        const shape = [whole ? 0 : ROUND, seed, web.band, size[1]], middle = frame.x + frame.width / 2, [look, goo] = sheet.effects, z = sheet.size.place[2];
        pane.visible = web.front > 0;           // a picture as large as the window need not be drawn while there is nothing on it
        dry.setUniforms({frame: pane.get_size(), place: [middle - buffer.x + AROUND * s, frame.y - buffer.y + AROUND * s, s, s * dots],
            pane: size, run, shape, calm});
        pane.queue_redraw();
        const place = [at[0] * z, at[1] * z, z, sheet.size.place[3]];
        goo.setUniforms({frame: sheet.size.frame, place, pane: size, run, shape, stir: 0, ends, ways});
        look.setUniforms({frame: sheet.size.frame, place, ...this._light(), time: [1.2 + (FULL - 1.2) * calm, seed, 0, 0],
            room: [size[0] / 2, size[1], shape[0]], screen: [(middle - monitor.x) / s, (frame.y - monitor.y) / s, monitor.width / s, monitor.height / s]});
        sheet.canvas.queue_redraw();
    }

    _forget(actor, state = this._states.get(actor)) {
        if (!state)
            return;
        for (const [key, each] of this._states) {
            if (each === state)
                this._states.delete(key);
        }
        if (state.actor) {
            this._seen(state);          // before anything that could go wrong
            state.actor.disconnectObject(state.layer);
        }
        state.layer.destroy();
    }

    _clear() {
        for (const state of [...this._states?.values() ?? []])
            this._forget(state.actor, state);
    }

    // tests only: hold all of them `t` seconds of the sample on their way
    freeze(t) {
        this._frozen = t;
        this._clock?.stop();
        for (const state of this._states.values()) {
            const {web} = state;
            if (!web.up && web.t > t || web.up && web.t > t)
                web.t = 0;
            while (web.t < t && web.step(0.002));
            this._guard(() => this._place(state));
        }
    }
}
