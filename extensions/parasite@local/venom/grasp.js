// Venom's Alt+Tab: the open windows themselves are seized and held up side by side, live. Switcher hands the popup over
// (mood.seize); GNOME's own runs underneath unseen, with its keys and its choosing. The real windows stay where they are:
// what moves are clones of them, over a clone of the desktop.
import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import St from 'gi://St';
import * as AltTab from 'resource:///org/gnome/shell/ui/altTab.js';
import * as Background from 'resource:///org/gnome/shell/ui/background.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {mood} from '../mood.js';
import {Grab as Hands, MOST} from './grab.js';
import {Grasp} from './grab-look.js';
import {Look} from './look.js';
import {PACE, Wet, within} from './sheet.js';

const ROOM = 90;            // how far the goo and its shadow go beside the windows it holds
const NAME = 'color: white; font-size: 11pt; font-weight: 600; text-align: center; text-shadow: 0 1px 4px rgba(0, 0, 0, 0.7);';

const actorOf = window => window?.get_compositor_private() ?? null;

// The wallpaper and the widgets have a clone over them then, and need not be drawn twice. Not the windows: one that is shared
// would go blank.
function cover(on) {
    const widgets = global.window_group.get_children().find(({name}) => name === 'deskwidgets');
    for (const each of [Main.layoutManager._backgroundGroup, widgets])
        each?.set_opacity(on ? 0 : 255);
}

export class Grab extends Wet {
    _kinds = [Look, Grasp];

    enable() {
        super.enable();
        mood.seize = popup => this._guard(() => this._seize(popup)) ?? false;
    }

    disable() {
        mood.seize = null;
        super.disable();
        this._clear();
    }

    _items() {
        return this._held ? [this._held] : [];
    }

    // what the popup lets you choose from: the window of each item, or null where one has none that could be held
    _choices(popup) {
        const list = popup._items.map((item, i) => {
            const windows = item.cachedWindows ?? [item.window], at = i === popup._selectedIndex ? Math.max(0, popup._currentWindow ?? 0) : 0;
            const window = windows[at] ?? windows[0], name = item.app && !(i === popup._selectedIndex && popup._currentWindow >= 0) ? item.app.get_name() : window?.get_title();
            if (!actorOf(window))
                return null;
            const {width, height} = window.get_frame_rect();
            return {id: item.cachedWindows ? item.app.get_id() : window.get_id(), window, name: name ?? '', key: `${window.get_id()} ${width} ${height}`};
        });
        return list.length && list.length <= MOST && list.every(each => each) ? list : null;
    }

    // whether it took this popup, which is about to show
    _seize(popup) {
        if (!(popup instanceof AltTab.AppSwitcherPopup || popup instanceof AltTab.WindowSwitcherPopup) || !this._able || Main.overview.visible ||
            Main.modalCount > 1)          // the dashboard is open, and in front of where they would be held
            return false;
        const list = this._choices(popup);
        if (!list)
            return false;
        const state = this._held ??= this._start();
        this._drop(state);
        state.popup = popup;
        state.away = false;
        state.layer.opacity = 255;
        state.hands.again();
        this._fill(state, list);
        // GNOME's own is there, but neither seen nor in the way of the mouse
        const aside = actor => (actor.translation_y = -10 * global.stage.height);
        popup.opacity = 0;
        popup.get_children().forEach(aside);
        const wake = () => this._wake(), {_select: select, _finish: finish} = popup;
        popup._select = (...args) => {
            select.apply(popup, args);
            wake();
        };
        popup._finish = (...args) => {
            this._guard(() => this._choose(state));
            finish.apply(popup, args);
        };
        state.ids = [
            popup.connect('child-added', (p, actor) => aside(actor)),
            popup.connect('motion-event', (p, event) => this._guard(() => this._point(state, event)) ?? Clutter.EVENT_PROPAGATE),
            // beside them is a way out, once they are there
            popup.connect('button-press-event', (p, event) => (this._under(state, event) < 0 && state.held?.every(({firm}) => firm > 0.3)
                ? Clutter.EVENT_PROPAGATE : Clutter.EVENT_STOP)),
            popup.connect('button-release-event', (p, event) => {
                const i = this._under(state, event);
                if (i >= 0)
                    popup._itemActivated(popup._switcherList, i);
                return Clutter.EVENT_STOP;
            }),
            popup.connect('destroy', () => {
                state.popup = null;
                state.hands.letGo();
                wake();
            }),
        ];
        wake();
        return true;
    }

    // the popup it had before, if that is still there
    _drop(state) {
        const {popup, ids} = state;
        if (popup) {
            ids.forEach(id => popup.disconnect(id));
            delete popup._select;
            delete popup._finish;
        }
        state.popup = null;
    }

    _start() {
        const monitor = Main.layoutManager.primaryMonitor, s = this._scale, [wide, high] = [monitor.width / s, monitor.height / s];
        const layer = new St.Widget({reactive: false, width: global.stage.width, height: global.stage.height});
        const state = {monitor, layer, wide, high, hands: new Hands(wide, high), holds: new Map(), others: [], popup: null, ids: [],
            growth: {shown: true, canvas: layer}, dim: new St.Widget({style: 'background-color: black;', opacity: 0, width: layer.width, height: layer.height})};
        // a clone of the wallpaper would only have the parts of it that no window covers
        state.walls = Main.layoutManager.monitors.map((each, monitorIndex) => new Background.BackgroundManager({container: layer, monitorIndex}));
        for (const child of global.window_group.get_children()) {
            if (!child.meta_window && child.visible && child !== Main.layoutManager._backgroundGroup)
                layer.add_child(new Clutter.Clone({source: child, x: child.x, y: child.y}));
        }
        layer.add_child(state.dim);
        // windows that are not held fade: they are clones too
        for (const child of global.window_group.get_children()) {
            if (child.meta_window && child.visible) {
                const clone = new Clutter.Clone({source: child, x: child.x, y: child.y});
                state.others.push([child.meta_window, clone]);
                layer.add_child(clone);
            }
        }
        const sheet = state.sheet = this._wide(Grasp, wide, high);
        sheet.frame.set_position(monitor.x, monitor.y);
        layer.add_child(sheet.frame);
        this._group.insert_child_above(layer, global.window_group);
        return state;
    }

    _home(window, {monitor}) {
        const s = this._scale, {x, y, width, height} = window.get_frame_rect();
        return [(x - monitor.x) / s, (y - monitor.y) / s, Math.max(1, width / s), Math.max(1, height / s)];
    }

    // holds what there is to choose from now
    _fill(state, list) {
        const {hands, holds, layer, others, sheet} = state, seen = new Set(others.map(([window]) => window));
        for (const [id, hold] of [...holds]) {
            if (!list.some(each => each.id === id && each.key === hold.key)) {
                hold.box.destroy();
                hold.label.destroy();
                holds.delete(id);
            }
        }
        for (const {id, window, name, key} of list) {
            if (holds.has(id))
                continue;
            const {x, y, width, height} = window.get_frame_rect(), at = window.get_buffer_rect();
            const box = new Clutter.Actor(), dull = new St.Widget({style: 'background-color: black; border-radius: 12px;', opacity: 0, width, height});
            box.add_child(new Clutter.Clone({source: actorOf(window), x: at.x - x, y: at.y - y}));
            box.add_child(dull);
            layer.insert_child_below(box, sheet.frame);
            const label = new St.Label({text: name, style: NAME, opacity: 0});
            label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
            layer.add_child(label);
            window.connectObject('size-changed', () => this._wake(), box);
            holds.set(id, {window, key, box, dull, label, size: width});
        }
        // as they lie on the desktop
        const order = others.map(([window]) => window);
        for (const {box} of [...holds.values()].sort((a, b) => order.indexOf(a.window) - order.indexOf(b.window)))
            layer.set_child_below_sibling(box, sheet.frame);
        state.list = list;
        hands.set(list.map(({id, window}) => ({id, home: this._home(window, state), hidden: !seen.has(window)})));
        for (const each of others)
            each[2] = list.some(({window}) => window === each[0]);
    }

    // let go of the keys: the chosen one stays in front, and is where it will be
    _choose(state) {
        const {hands, holds, list, layer, sheet} = state, {id, window} = list[hands.chosen] ?? {};
        if (!window || !actorOf(window))
            return;
        state.away = !window.located_on_workspace(global.workspace_manager.get_active_workspace());
        if (window.minimized && !state.away) {
            Main.wm.skipNextEffect(actorOf(window));
            hands.items[hands.chosen].hidden = false;
        }
        layer.set_child_below_sibling(holds.get(id).box, sheet.frame);
    }

    // which window is under the pointer; those still on their way there do not count
    _under({held, monitor, popup}, event) {
        const s = this._scale, [x, y] = event.get_coords().map((v, k) => (v - [monitor.x, monitor.y][k]) / s);
        const on = ({at: [left, top, w, h], firm}) => firm > 0.3 && x >= left && x < left + w && y >= top && y < top + h;
        return popup && held ? held.findIndex(on) : -1;
    }

    _point(state, event) {
        const {popup} = state, i = this._under(state, event);
        if (i >= 0 && i !== popup._selectedIndex)
            popup._itemEntered(popup._switcherList, i);
        return Clutter.EVENT_PROPAGATE;
    }

    _step(state, dt) {
        const {hands, popup} = state;
        if (popup) {
            const list = this._choices(popup);
            if (list && list.map(({key}) => key).join() !== state.list.map(({key}) => key).join())
                this._fill(state, list);
            hands.choose(popup._selectedIndex);
        }
        const moving = hands.step(dt / PACE);
        if (this._frozen === null && hands.done) {
            this._clear();
            return false;
        }
        this._place(state);
        return moving;
    }

    _place(state) {
        const {hands, holds, others, dim, sheet, monitor, wide, high, layer, list} = state, s = this._scale, held = state.held = hands.held, {dark} = hands;
        dim.opacity = 255 * dark;
        for (const [, clone, taken] of others)
            clone.opacity = taken ? 0 : 255 * (1 - 2 * dark);
        const covered = !state.away || hands.open;
        if (covered !== state.covered)
            cover(state.covered = covered);
        if (state.away && !hands.open)
            layer.opacity = 255 * Math.max(0, 1 - hands.gone / 0.25);
        held.forEach(({at: [x, y, w, h], firm, big, seen}, i) => {
            const {box, dull, label, size} = holds.get(list[i].id), k = w * s / size;
            box.set({translation_x: monitor.x + x * s, translation_y: monitor.y + y * s, scale_x: k, scale_y: k, opacity: 255 * seen});
            dull.opacity = 255 * 0.38 * firm * (1 - big);
            const room = w + 50;
            label.set({width: room * s, opacity: 255 * big * firm, translation_x: monitor.x + (x - 25) * s, translation_y: monitor.y + (y + h + 36) * s});
        });
        const [look, goo] = sheet.effects, goes = hands.uniforms(held);
        goo.setUniforms({...sheet.size, ...goes});
        look.setUniforms({...sheet.size, ...this._light(), time: [1.2, hands.seed, 0, 0], room: [0, 0, 0], screen: [0, 0, wide, high]});
        within(sheet, [...held.map(({at: [x, y, w, h]}) => [x, y, x + w, y + h]), [wide / 2, high / 2, wide / 2, high / 2]], ROOM);
        sheet.canvas.queue_redraw();
    }

    _clear() {
        const state = this._held;
        this._held = null;
        if (!state)
            return;
        const {popup} = state;
        this._drop(state);
        cover(false);
        state.walls.forEach(wall => wall.destroy());
        state.layer.destroy();
        // switched off under your fingers: GNOME's own again
        if (popup) {
            popup.get_children().forEach(actor => (actor.translation_y = 0));
            popup.opacity = 255;
        }
    }

    // tests only: hold it at `t` of the way, of half a second
    freeze(t) {
        this._frozen = t;
        this._clock?.stop();
        for (const state of this._items()) {
            const {hands} = state;
            for (let i = 0; i < 1000 && (hands.open ? hands.since : hands.gone) < t / 2; i++)
                hands.step(0.002);
            this._guard(() => this._place(state));
        }
    }
}
