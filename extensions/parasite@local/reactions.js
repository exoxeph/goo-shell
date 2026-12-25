// The symbiote notices things: small, short reactions at Isle's island. None takes input, holds anything up or keeps
// the screen redrawing once it is over. Without Isle's island (or with one it does not know) nothing happens here.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Mtk from 'gi://Mtk';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {GENTLE, ISLAND, Spring} from './goo.js';
import {rectOf} from './growth.js';
import {geometry} from './island.js';
import {Limbs, islandActor} from './limb.js';
import {mood, setTired} from './mood.js';
import {Part} from './part.js';

const ISLE = 'isle@zickrian.github.io';
const LONELY = 4 * 60 * 1000;   // left alone this long: one breath
const REACH = 130;              // CSS px under the island where it starts reaching for a window
const SNAP = 48;                // let go this near the top: it is pulled the rest of the way
const LOW = 20;                 // percent

const cut = v => Math.max(0, Math.min(1, v));
const ease = t => (t = cut(t), t * t * (3 - 2 * t));

// The cat on the taskbar shows some of this itself: one reaction to one thing. It says so only while it can be seen.
function askCat(what, ...args) {
    const cat = Main.extensionManager.lookup('goocat@local');
    try {
        return cat?.state === 1 && cat.stateObj?.[what]?.(...args) === true;
    } catch {
        return false;
    }
}
const catMinds = kind => askCat('minds', kind), catShowed = event => askCat('showed', event);

// Set when the lock screen turns this off, so that turning back on afterwards is known to be an unlock.
let wasLocked = false;

/** The island's lower edge: {root: [x1, y, x2, y], x, y, width}; null when it isn't one we know. */
function edgeOf(actor) {
    const box = actor?.get_parent() ? geometry(actor) : null;
    if (!box)
        return null;
    const half = Math.max(4, box.width / 2 - box.radius);
    return {...box, root: [box.x - half, box.y, box.x + half, box.y]};
}

// One swelling or spike: `shape(t)` gives {depth, half (width), sharp} in CSS px, or null when over.
class Swell {
    constructor(island, shape, name) {
        this.island = island;
        this.shape = shape;
        this.name = name;
        this.t = 0;
        this.limbs = new Limbs(island);
    }

    step(dt, s) {
        this.t += dt;
        const now = this.shape(this.t), edge = edgeOf(this.island);
        if (!now || !edge || this.limbs.gone)
            return false;
        const half = Math.min(now.half * s, edge.width / 2 - 2 * s), depth = now.depth * s;
        const pad = 6 * s;
        this.limbs.draw([edge.x - edge.width / 2, edge.y - pad, edge.x + edge.width / 2, edge.y + Math.max(0, depth) + 2 * pad],
            edge.root, s, {swell: [edge.x, half, depth, now.sharp ?? 0]});
        return true;
    }

    destroy() {
        this.limbs.destroy();
    }
}

/** Zorin's panel of window layouts, which drops in under the island during a drag; null on desktops without it. */
function layoutPanel() {
    for (const group of [Main.layoutManager.uiGroup, global.window_group]) {
        for (const child of group.get_children()) {
            const panel = child.get_first_child();
            if (panel?.has_style_class_name?.('snap-assistant'))
                return panel;
        }
    }
    return null;
}

// Strands reaching for the window being dragged; they let go as it touches the island, leaves, or is let go.
class Reach {
    constructor(island, win, panel) {
        Object.assign(this, {island, win, panel, name: 'reach', time: 0, held: true});
        this.limbs = new Limbs(island);
        this.tips = [0, 1, 2].map(i => ({x: new Spring(0, {...ISLAND, stiffness: 155 - 25 * i}),
            y: new Spring(0, {...ISLAND, stiffness: 155 - 25 * i})}));
        this.out = new Spring(0, {...GENTLE, eps: 0.004});
        this.lip = new Spring(0, {...GENTLE, eps: 0.004});   // the island's own bulge over the layout panel
        this.fresh = true;
    }

    step(dt, s) {
        const edge = edgeOf(this.island);
        if (!edge || this.limbs.gone)
            return false;
        this.time += dt;
        const frame = this.held ? this.win.get_frame_rect() : null;
        let want = 0;
        if (frame) {
            const gap = frame.y - edge.y;
            const inside = frame.x < edge.root[2] && frame.x + frame.width > edge.root[0];
            if (inside && gap > 0 && gap < REACH * s)
                want = 1 - 0.75 * gap / (REACH * s);
            this.near = want > 0;
        }
        this.out.target = want * (0.5 + 0.5 * mood.power);
        // the layout panel drops in right under the island and would cover the strands: they hook over its top instead
        const panel = this.held ? this._panelBox(edge, s) : null, target = panel ?? frame;
        this.limbs.above(panel ? this.panel.get_parent() : null);
        if (panel) {
            want = 1;
            this.out.target = 0.5 + 0.5 * mood.power;
        }
        const goalY = panel ? panel.grip : want ? frame.y + 3 * s : edge.y - 6 * s;
        this.lip.target = panel ? 1 : 0;
        let moving = !this.out.step(dt);
        moving = !this.lip.step(dt) || moving;
        this.tips.forEach((tip, i) => {
            const spread = panel ? (i - 1) * 26 * s : want ? (i - 1) * Math.min(56 * s, target.width * 0.2) : (i - 1) * 16 * s;
            const mid = want ? Math.max(target.x + 60 * s, Math.min(target.x + target.width - 60 * s, edge.x)) : edge.x;
            if (this.fresh) {
                tip.x.reset(edge.x + (i - 1) * 16 * s);
                tip.y.reset(edge.y - 6 * s);
            }
            tip.x.target = mid + spread;
            tip.y.target = goalY;
            moving = !tip.x.step(dt) || moving;
            moving = !tip.y.step(dt) || moving;
        });
        this.fresh = false;
        const out = this.out.value;
        if (out < 0.02 && !want && this.lip.value < 0.02) {
            this.limbs.canvas.hide();
            // still being dragged somewhere else: rest until it comes near
            return this.held ? 'rest' : false;
        }
        const tip = i => [this.tips[i].x.value, Math.max(edge.y - 4 * s, this.tips[i].y.value),
            (i === 1 ? 9 : 6.5) * s * Math.min(1, out * 1.6)];
        const xs = this.tips.map(t => t.x.value), ys = this.tips.map(t => t.y.value), pad = 26 * s;
        this.limbs.draw([Math.min(edge.root[0], ...xs) - pad, edge.y - 8 * s, Math.max(edge.root[2], ...xs) + pad,
            Math.max(edge.y, ...ys) + pad], edge.root, s,
        {swell: [edge.x, Math.min(60 * s, edge.width / 2 - 2 * s), 7 * s * cut(this.lip.value), 0],
            tip0: tip(0), tip1: tip(1), tip2: tip(2), tone: [1, this.time, Math.min(1, Math.abs(out)) * (moving ? 1 : 0.4), 1]});
        return moving || 'rest';
    }

    /** The layout panel once it is out, and how far down its rim a strand may end without covering a layout. */
    _panelBox(edge, s) {
        const panel = this.panel;
        if (!panel?.mapped || !panel.showing)
            return null;
        const [x, y] = panel.get_transformed_position(), [width] = panel.get_transformed_size();
        const grip = y + (panel.get_first_child()?.y ?? 0) - 11 * s;   // the thickest end is 9 wide
        return y > edge.y - 12 * s && grip > edge.y - 6 * s && x < edge.root[2] && x + width > edge.root[0]
            ? {x, y, width, grip} : null;
    }

    destroy() {
        this.limbs.destroy();
    }
}

// A body that closes over something, holds a breath, sags, and is drawn up into the island. `cargo` (an actor of ours) is
// carried along inside; `faces` fade while it still has its first size, so nothing is ever squashed.
class Gulp {
    constructor(island, from, {radius, hold, over, faces = [], cargo = null, fit = null, name}) {
        Object.assign(this, {island, from, radius, hold, faces, cargo, fit, name, t: 0, over});
        this.limbs = new Limbs(island, over);
        this.body = from.map(v => new Spring(v, ISLAND));
        this.first = [from[2] - from[0], from[3] - from[1]];
        const group = Main.layoutManager.uiGroup;
        for (const actor of [cargo, ...faces].filter(Boolean)) {
            group.insert_child_above(actor, this.limbs.canvas);
            actor.connect('destroy', () => (actor._gone = true));
        }
        this.top = null;
    }

    step(dt, s) {
        const edge = edgeOf(this.island);
        if (!edge || this.limbs.gone)
            return false;
        // the closed island, which this goes into; its present size while a shrinking alert is still on its way there
        const y = this.over ? this.island.y + edge.toHeight : edge.y;
        const half = Math.max(8 * s, Math.min(edge.width, edge.toWidth) / 2 - 16 * s);
        const root = [edge.x - half, y, edge.x + half, y];
        this.t += dt;
        const t = this.t - this.hold;
        for (const actor of this.faces.filter(a => !a._gone))
            actor.opacity = Math.round(255 * (1 - ease(this.t / this.hold)));
        if (t >= 0) {
            const small = 20 * s;
            const goal = t < 0.13 + 0.05 * mood.power ? [edge.x - 2 * small, y + 16 * s, edge.x + 2 * small, y + 16 * s + 2 * small]
                : [edge.x, y - 6 * s, edge.x, y - 6 * s];
            if (!this.pulled) {
                this.pulled = true;
                this.body[3].speed = 420 * s * mood.power;
            }
            this.body.forEach((spring, i) => {
                spring.target = goal[i];
                spring.step(dt);
            });
        }
        const b = this.body.map(spring => spring.value);
        const wide = b[2] - b[0], tall = b[3] - b[1];
        if (t > 0.1 && (wide < 5 * s || tall < 3 * s || b[3] < y + 1 || t > 1.6))
            return false;
        const pad = 46 * s;
        const joined = ease((t - 0.02) / 0.1);
        const neck = Math.min(26 * s, wide * 0.3) * joined;
        const speed = this.body.reduce((sum, spring) => sum + Math.abs(spring.speed), 0);
        const corner = t < 0 ? this.radius : Math.max(this.radius, Math.min(wide, tall) / 2 * ease(t / 0.2));
        this.limbs.draw([Math.min(b[0], root[0]) - pad, Math.min(b[1], y) - 8 * s, Math.max(b[2], root[2]) + pad,
            Math.max(b[3], y) + pad], root, s,
        {body: b, look: [corner, neck, 14 * s, Math.min(1, speed / (1800 * s))],
            // below the island's edge only, once what it covered there is gone
            tone: [this.over ? ease((t - 0.05) / 0.12) : 1, this.t, 0, 1]});
        if (this.cargo && !this.cargo._gone)
            this.fit?.(this.cargo, b, this.first, cut((b[3] - y) / (30 * s)), s);
        return true;
    }

    destroy() {
        this.limbs.destroy();
        for (const actor of [this.cargo, ...this.faces].filter(a => a && !a._gone))
            actor.destroy();
        this.onGone?.();
    }
}

export class Reactions extends Part {
    enable() {
        super.enable();
        this._acts = new Set();
        this._timers = new Set();
        this._undo = [];
        this._isle = this._dismiss = this._drag = this._undoPull = null;
        this._tired = false;
        const setups = [this._hookIsle, this._hookDrag, this._hookScreenshot, this._hookBattery, this._hookBuilds, this._hookIdle];
        for (const setup of setups)
            this._try(() => setup.call(this));
        if (wasLocked && !Main.sessionMode.isLocked) {
            wasLocked = false;
            this._try(() => this._wakeUp());
        }
    }

    disable() {
        wasLocked = Main.sessionMode.isLocked;
        super.disable();
        for (const id of this._timers ?? [])
            GLib.source_remove(id);
        this._timers = new Set();
        for (const undo of (this._undo ?? []).reverse())
            this._try(undo);
        this._undo = [];
        for (const act of [...this._acts ?? []])
            this._end(act);
        mood.swallowing = false;
        setTired(false);
    }

    // One reaction not fitting (Isle or GNOME changed) leaves the others working.
    _try(fn) {
        try {
            return fn();
        } catch (e) {
            console.log(`parasite: reactions: ${e.message}\n${e.stack}`);
            return undefined;
        }
    }

    _later(ms, fn) {
        const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            this._timers.delete(id);
            this._try(fn);
            return GLib.SOURCE_REMOVE;
        });
        this._timers.add(id);
    }

    /** The island, if a reaction may play now. */
    get _stage() {
        return St.Settings.get().enable_animations && !Main.sessionMode.isLocked && this._clock ? islandActor() : null;
    }

    _play(act) {
        this._acts.add(act);
        this._wake();
        return act;
    }

    _end(act) {
        this._acts.delete(act);
        this._try(() => act.destroy());
    }

    _frame(step) {
        const now = GLib.get_monotonic_time();
        const dt = step ?? Math.min(0.05, (now - (this._last ?? now)) / 1e6) * mood.hurry;
        this._last = now;
        let busy = false;
        for (const act of [...this._acts]) {
            const more = this._try(() => act.step(dt, this._scale));
            if (!more)
                this._end(act);
            busy = busy || more === true;
        }
        if (!busy)
            this._clock?.stop();
        return busy;
    }

    freeze() {}
    unfreeze() {}

    get shownCount() {
        return [...this._acts].filter(act => act.name !== 'reach').length;
    }

    /** A swelling or spike, one at a time: `name` lets tests tell which. */
    _swell(name, shape) {
        const island = this._stage;
        if (!island || [...this._acts].some(act => act instanceof Swell || act instanceof Gulp))
            return null;
        return this._play(new Swell(island, shape, name));
    }

    // ── left alone, a failed build, a low battery, waking ──────────────────

    _breathe() {
        const deep = (5 + 7 * mood.power) * mood.droop, pace = mood.pace;
        const monitor = Main.layoutManager.primaryMonitor;
        if (monitor?.inFullscreen || Main.overview.visible)
            return null;
        // in over two seconds, out over three; then nothing
        return this._swell('breath', t => (t *= pace) > 5 ? null
            : {depth: deep * (t < 2 ? ease(t / 2) : 1 - ease((t - 2) / 3)), half: 46});
    }

    _spike() {
        const deep = 18 + 26 * mood.power;
        return this._swell('spike', t => t > 0.75 ? null
            : {depth: deep * (t < 0.07 ? ease(t / 0.07) : t < 0.2 ? 1 : 1 - ease((t - 0.2) / 0.5)), half: 34, sharp: 1});
    }

    _sag() {
        const deep = (10 + 12 * mood.power) * mood.droop;
        return this._swell('droop', t => t > 6 ? null
            : {depth: deep * (t < 2.6 ? ease(t / 2.6) : 1 - ease((t - 3) / 3)), half: 30});
    }

    // Lockrice greets you back at the island and does its own stretching; without it, the island stretches here.
    _wakeUp() {
        const other = Main.extensionManager.lookup('lockrice@local');
        if (other?.state === 1)
            return;
        let tries = 0;
        const go = () => {
            if (catMinds('you'))
                return;
            if (this._stage)
                this._swell('wake', t => t > 1.3 ? null : {half: 60 - 26 * ease(t / 0.5),
                    depth: (12 + 16 * mood.power) * (t < 0.28 ? ease(t / 0.28) : Math.exp(-(t - 0.28) * 4.5) * Math.cos((t - 0.28) * 7) *
                        (1 - ease((t - 0.9) / 0.4)))});
            else if (tries++ < 20)
                this._later(200, go);
        };
        this._later(300, go);
    }

    _hookIdle() {
        const monitor = global.backend.get_core_idle_monitor();
        // GNOME calls it once each time the keyboard and pointer have been still that long
        const id = monitor.add_idle_watch(LONELY, () => this._try(() => catMinds('you') || this._breathe()));
        this._undo.push(() => monitor.remove_watch(id));
    }

    _hookBuilds() {
        let engine = null, id = 0;
        const drop = () => {
            if (engine && id)
                this._try(() => engine.disconnect(id));
            engine = null;
            id = 0;
        };
        const look = () => {
            const ext = Main.extensionManager.lookup('codepulse@local');
            const now = ext?.state === 1 ? ext.stateObj?._engine : null;
            if (now === engine)
                return;
            drop();
            if (typeof now?.connect !== 'function')
                return;
            engine = now;
            id = now.connect('arrived', items => this._try(() => {
                if (Array.isArray(items) && items.some(item => item.runId && item.tone === 'negative'))
                    this._later(300, () => catShowed('failed') || this._spike());     // the cat hears of it just after this
            }));
        };
        look();
        const changed = Main.extensionManager.connect('extension-state-changed', (_, ext) => {
            if (ext.uuid === 'codepulse@local')
                this._try(look);
        });
        this._undo.push(() => Main.extensionManager.disconnect(changed), drop);
    }

    _hookBattery() {
        const cancel = new Gio.Cancellable();
        let proxy = null, id = 0;
        this._undo.push(() => {
            cancel.cancel();
            if (id)
                proxy.disconnect(id);
        });
        const read = () => {
            const get = name => proxy.get_cached_property(name)?.deepUnpack();
            this._battery(get('IsPresent') && get('State') === 2 ? get('Percentage') : null);
        };
        Gio.DBusProxy.new_for_bus(Gio.BusType.SYSTEM, Gio.DBusProxyFlags.DO_NOT_AUTO_START, null, 'org.freedesktop.UPower',
            '/org/freedesktop/UPower/devices/DisplayDevice', 'org.freedesktop.UPower.Device', cancel, (_, res) => {
                try {
                    proxy = Gio.DBusProxy.new_for_bus_finish(res);
                    id = proxy.connect('g-properties-changed', () => this._try(read));
                    read();
                } catch (e) {
                    if (!cancel.is_cancelled())
                        console.log(`parasite: reactions: no battery to feel: ${e.message}`);
                }
            });
    }

    /** `percent` left while on battery; null when plugged in. */
    _battery(percent) {
        // a little room, so it does not flicker about the line
        const tired = percent !== null && percent <= (this._tired ? LOW + 3 : LOW);
        if (tired === Boolean(this._tired))
            return;
        this._tired = tired;
        setTired(tired);
        if (tired && !catMinds('laptop'))
            this._sag();
    }

    // ── a window dragged near the top ───────────────────────────────────────

    _hookDrag() {
        const display = global.display;
        const begin = display.connect('grab-op-begin', (_, win, op) => this._try(() => this._grabbed(win, op)));
        const end = display.connect('grab-op-end', (_, win) => this._try(() => this._letGo(win)));
        this._undo.push(() => display.disconnect(begin), () => display.disconnect(end), () => this._letGo(null),
            () => this._undoPull?.());
    }

    _grabbed(win, op) {
        this._letGo(null);
        const island = this._stage;
        // moving, by pointer or keys; the unconstrained flag (Ctrl held) may come with either
        const free = Meta.GrabOp.WINDOW_FLAG_UNCONSTRAINED ?? 0x400;
        if (!island || !win || ![Meta.GrabOp.MOVING, Meta.GrabOp.KEYBOARD_MOVING].includes(op & ~free))
            return;
        const panel = layoutPanel();
        const act = this._play(new Reach(island, win, panel));
        // it slides in and out on its own, also while the window is held still
        const slide = panel?.connect('notify::y', () => this._wake());
        const lost = panel?.connect('destroy', () => {
            act.panel = null;
            if (this._drag?.act === act)
                this._drag.panel = null;
        });
        const id = win.connect('position-changed', () => this._wake());
        const gone = win.connect('unmanaging', () => this._letGo(null));
        const {width, height} = win.get_frame_rect();
        this._drag = {act, win, panel, slides: [slide, lost], ids: [id, gone], size: [width, height]};
    }

    _letGo(win) {
        const drag = this._drag;
        if (!drag)
            return;
        this._drag = null;
        for (const id of drag.ids)
            this._try(() => drag.win.disconnect(id));
        for (const id of drag.panel ? drag.slides : [])
            this._try(() => drag.panel.disconnect(id));
        const near = drag.act.near;
        drag.act.held = false;
        this._wake();
        // GNOME's edge snapping and Zorin's tiles come first: look once they have had their say
        if (win === drag.win && near)
            this._later(250, () => this._pull(win, drag.size));
    }

    // Close to the top but not on it: the rest of the way. The window is there at once; only its picture travels.
    _pull(win, [width, height]) {
        const actor = win.get_compositor_private();
        if (!actor || win.get_maximized() || win.is_fullscreen() || !win.allows_move() || this._drag ||
            !this._stage || win.get_monitor() !== Main.layoutManager.primaryIndex)
            return;
        const frame = win.get_frame_rect(), space = win.get_work_area_current_monitor(), s = this._scale;
        const gap = frame.y - space.y;
        // it was given a place, or another size, by something else: that stands
        if (win.assignedTile || frame.width !== width || frame.height !== height)
            return;
        if (gap <= 0 || gap > SNAP * s || frame.y + frame.height > space.y + space.height + gap)
            return;
        win.move_frame(true, frame.x, space.y);
        actor.translation_y = gap;
        actor.ease({translation_y: 0, duration: 260, mode: Clutter.AnimationMode.EASE_OUT_BACK});
        this._undoPull = () => {
            this._undoPull = null;
            if (actor.is_destroyed?.() ?? !actor.meta_window)
                return;
            actor.remove_transition('translation-y');
            actor.translation_y = 0;
        };
        this._later(400, () => (this._undoPull = null));
    }

    // ── a notification put away ─────────────────────────────────────────────

    _hookIsle() {
        const group = Main.layoutManager.uiGroup;
        const hook = () => {
            const controller = Main.extensionManager.lookup(ISLE)?.stateObj?._controller;
            if (!controller || controller === this._isle || typeof controller._dismissAlert !== 'function')
                return;
            this._unhookIsle();
            this._isle = controller;
            const original = controller._dismissAlert;
            this._dismiss = (...args) => {
                const seen = this._try(() => this._swallowable(controller));
                const result = original.apply(controller, args);
                if (seen)
                    this._try(() => this._swallow(controller, seen));
                return result;
            };
            controller._dismissAlert = this._dismiss;
        };
        hook();
        // Isle makes itself anew after each unlock
        const added = group.connect('child-added', (_, actor) => {
            if (actor.name === 'isleIsland')
                this._later(0, hook);
        });
        this._undo.push(() => group.disconnect(added), () => this._unhookIsle());
    }

    _unhookIsle() {
        if (this._isle?._dismissAlert === this._dismiss)
            delete this._isle._dismissAlert;
        this._isle = this._dismiss = null;
    }

    // Only a notification the user puts away here and now: not one whose time ran out (no event is being handled then),
    // was dragged aside (it finishes sliding first, likewise), was opened by a click or was answered.
    _swallowable(controller) {
        const alert = controller._alert, event = Clutter.get_current_event(), island = this._stage;
        if (!alert || alert.kind !== 'notification' || alert.answered || !event || !island ||
            controller._presentation !== 'peek' || controller._island !== island)
            return null;
        const type = event.type();
        if (type === Clutter.EventType.BUTTON_RELEASE) {
            const [x, y] = event.get_coords(), close = rectOf(controller._peek?._close);
            const onClose = close && x >= close[0] && x <= close[2] && y >= close[1] && y <= close[3];
            if (!onClose && event.get_button() !== Clutter.BUTTON_SECONDARY)
                return null;
        } else if (type !== Clutter.EventType.SCROLL && type !== Clutter.EventType.KEY_PRESS) {
            return null;
        }
        const box = geometry(island), row = controller._peek?._row, icon = controller._peek?._icon;
        const at = rectOf(row);
        if (!box || !at)
            return null;
        // its picture as it is now, still; Isle's own is already changing shape in the next frame
        const [x, y] = [Math.floor(at[0]), Math.floor(at[1])];
        const face = [x, y, Math.ceil(at[2]), Math.ceil(at[3])];
        const picture = global.stage.paint_to_content(new Mtk.Rectangle({x, y, width: face[2] - x, height: face[3] - y}), 1,
            Clutter.PaintFlag.NO_CURSORS);
        return {island, box, picture, at: face, icon: icon?.mapped ? {gicon: icon.gicon, size: icon.icon_size, at: rectOf(icon)} : null};
    }

    _swallow(controller, {island, box, picture, at, icon}) {
        // the next one is already coming on: that shows, not this
        if (controller._presentation !== 'compact' || controller._alert || mood.swallowing)
            return;
        const text = new Clutter.Actor({content: picture, reactive: false, x: at[0], y: at[1], width: at[2] - at[0],
            height: at[3] - at[1]});
        let cargo = null;
        if (icon?.gicon && icon.at) {
            cargo = new St.Icon({gicon: icon.gicon, icon_size: icon.size, reactive: false});
            cargo.set_pivot_point(0.5, 0.5);
        }
        const from = [box.x - box.width / 2, island.y, box.x + box.width / 2, box.y];
        const start = icon?.at;
        for (const act of [...this._acts].filter(a => a.name !== 'reach'))
            this._end(act);
        const act = new Gulp(island, from, {name: 'swallow', radius: box.radius, hold: 0.13, over: true, faces: [text], cargo,
            fit: (actor, b, _first, left, s) => {
                // from where it stood in the notification to the middle of what is left of it
                const travel = ease((act.t - act.hold) / 0.2), size = icon.size * s;
                const mid = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
                actor.set_position(start[0] + (mid[0] - size / 2 - start[0]) * travel,
                    start[1] + (mid[1] - size / 2 - start[1]) * travel);
                const fits = Math.min(1, Math.min(b[2] - b[0], b[3] - b[1]) / (size * 1.35));
                actor.set_scale(fits, fits);
                actor.opacity = Math.round(255 * left);
                // the picture of the whole row holds it too, until that has faded
                if (act.t < act.hold)
                    actor.opacity = Math.round(255 * ease(act.t / act.hold));
            }});
        mood.swallowing = true;
        act.onGone = () => (mood.swallowing = false);
        this._play(act);
        act.step(0, this._scale);
    }

    // ── a screenshot carried up ─────────────────────────────────────────────

    _hookScreenshot() {
        const ui = Main.screenshotUI;
        if (typeof ui?._saveScreenshot !== 'function' || typeof ui._getSelectedGeometry !== 'function')
            return;
        const original = ui._saveScreenshot;
        const mine = (...args) => {
            // what was taken, before GNOME lets go of it; saving goes on regardless
            const taken = this._try(() => this._taken(ui));
            const saving = original.apply(ui, args);
            if (taken)
                this._later(30, () => this._carry(taken));
            return saving;
        };
        ui._saveScreenshot = mine;
        this._undo.push(() => {
            if (ui._saveScreenshot === mine)
                delete ui._saveScreenshot;
        });
    }

    _taken(ui) {
        if (!this._stage)
            return null;
        if (ui._selectionButton?.checked || ui._screenButton?.checked) {
            const content = ui._stageScreenshot?.get_content();
            const [x, y, w, h] = ui._getSelectedGeometry(false);
            return content && w > 1 && h > 1 ? {content, at: [x, y, x + w, y + h],
                whole: [0, 0, global.stage.width, global.stage.height]} : null;
        }
        const win = ui._windowSelectors?.flatMap(sel => sel.windows()).find(each => each.checked);
        const at = rectOf(win), content = win?.windowContent;
        return content && at ? {content, at, whole: at} : null;
    }

    _carry({content, at, whole}) {
        const island = this._stage, monitor = Main.layoutManager.primaryMonitor;
        if (!island || !monitor || mood.swallowing)
            return;
        // a big one is taken from its middle, already small enough to be carried
        const [w, h] = [at[2] - at[0], at[3] - at[1]];
        const k = Math.min(1, monitor.width * 0.34 / w, monitor.height * 0.34 / h);
        const mid = [(at[0] + at[2]) / 2, (at[1] + at[3]) / 2], s = this._scale;
        const from = [mid[0] - w * k / 2 - 8 * s, mid[1] - h * k / 2 - 8 * s, mid[0] + w * k / 2 + 8 * s, mid[1] + h * k / 2 + 8 * s];
        const cargo = new Clutter.Actor({clip_to_allocation: true, reactive: false});
        const picture = new Clutter.Actor({content});
        cargo.add_child(picture);
        for (const act of [...this._acts].filter(a => a.name !== 'reach'))
            this._end(act);
        const act = new Gulp(island, from, {name: 'carry', radius: 18 * s, hold: 0.12, over: false, cargo,
            fit: (actor, b, _first, left) => {
                const inset = Math.min(8 * s, (b[2] - b[0]) * 0.14, (b[3] - b[1]) * 0.14);
                const [bw, bh] = [b[2] - b[0] - 2 * inset, b[3] - b[1] - 2 * inset];
                if (bw < 2 || bh < 2) {
                    actor.hide();
                    return;
                }
                actor.set_position(b[0] + inset, b[1] + inset);
                actor.set_size(bw, bh);
                // the picture keeps its shape and fills what is left of the body
                const size = Math.max(bw / w, bh / h);
                picture.set_size((whole[2] - whole[0]) * size, (whole[3] - whole[1]) * size);
                picture.set_position((whole[0] - at[0]) * size + (bw - w * size) / 2, (whole[1] - at[1]) * size + (bh - h * size) / 2);
                actor.opacity = Math.round(255 * left * ease(1.25 - act.t * 1.6));
            }});
        this._play(act);
        act.step(0, s);
    }
}
