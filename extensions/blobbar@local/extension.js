// The bottom taskbar drawn and moving like Isle: black pills behind its two groups, a swell rising under the
// mouse, and window previews that grow out of the bar on living, wobbling tendrils.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {shaped} from './dress-bar.js';
import {Drains} from './drain.js';
import {paint} from './paint.js';
import {Goo} from './goo.js';
import {GENTLE, ISLAND, LIFE, Spring} from './spring.js';
import {Life} from './life.js';
import {measure, rectOf} from './measure.js';
import {Strength} from './strength.js';
import {isLight, toned} from './tone.js';
import {Wears} from './wears.js';
import {Wet, around, isOpen} from './wet.js';

const LIFT = 7, RAISE = 34;    // CSS px: hover swell, preview lift
const BLACK = 'background-color: black;';

export default toned(class BlobBar extends Extension {
    enable() {
        if (this._on)           // GNOME can tell it twice to start, or to stop, when its rounds of restarts overlap
            return;
        this._on = true;
        this._strength = new Strength(this.dir, 'taskbar', () => {
            for (const bar of this._bars?.values() ?? [])
                bar.crew?.refresh();
        });
        this._wears = new Wears(now => {
            this._dress = now;
            for (const bar of this._bars?.values() ?? [])
                this._wear(bar);
        });
        // Zorin may start after us, including on unlock. Leave no timer running without it.
        this._changed = Main.extensionManager.connect('extension-state-changed', (_, extension) => {
            if (extension.uuid === 'zorin-taskbar@zorinos.com')
                this._look();
        });
        this._look();
    }

    disable() {
        if (!this._on)
            return;
        this._on = false;
        Main.extensionManager.disconnect(this._changed);
        this._wears.destroy();
        this._wears = this._dress = this._paint = null;
        this._calm();
        this._stop();
        this._strength.destroy();
        this._strength = null;
    }

    // Zorin's taskbar is there a moment after it says so, and GNOME says nothing when it starts it afresh in a round of
    // restarts: look now, and for five seconds more
    _look() {
        this._calm();
        this._sync();
        let tries = 50;
        this._waits = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 100, () => {
            this._sync();
            if (!this._watch && --tries)
                return GLib.SOURCE_CONTINUE;
            this._waits = 0;
            return GLib.SOURCE_REMOVE;
        });
    }

    _calm() {
        if (this._waits)
            GLib.source_remove(this._waits);
        this._waits = 0;
    }

    _sync() {
        if (!global.zorinTaskbar)
            return this._stop();
        if (this._watch)
            return;
        this._bars = new Map();
        this._time = 0;
        this._drains = new Drains(() => this._bars?.values() ?? [], this._strength, () => paint(this._dress, isLight(), 'solid'));
        // a full look costs over a millisecond: for a few ticks after something may have changed, while the mouse is at
        // the bar, and otherwise twice a second in case something moved without saying so
        this._soon = 3;
        const soon = () => (this._soon = 3);
        global.display.connectObject('restacked', soon, 'window-created', soon, 'grab-op-end', soon, 'in-fullscreen-changed', soon, this);
        global.window_manager.connectObject('size-changed', soon, 'map', soon, 'minimize', soon, 'unminimize', soon, 'destroy', soon,
            'switch-workspace', soon, this);
        Main.overview.connectObject('showing', soon, 'hiding', soon, 'hidden', soon, this);
        let ticks = 0;
        this._watch = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 100, () => {
            try {
                if (!this._soon && ++ticks < 5 && !this._near())
                    return GLib.SOURCE_CONTINUE;
                ticks = 0;
                this._soon = Math.max(0, this._soon - 1);
                this._poll();
            } catch (e) {
                console.log(`blobbar: ${e.message}`);
            }
            return GLib.SOURCE_CONTINUE;
        });
        this._clock = new Clutter.Timeline({actor: global.stage, duration: 1000, repeat_count: -1});
        this._clock.connect('new-frame', () => {
            try {
                this._frame();
            } catch (e) {
                console.log(`blobbar: ${e.message}`);
                this._clock.stop();
            }
        });
    }

    _stop() {
        if (!this._watch)
            return;
        GLib.source_remove(this._watch);
        this._watch = 0;
        for (const from of [global.display, global.window_manager, Main.overview])
            from.disconnectObject(this);
        this._drains.destroy();
        this._drains = null;
        this._clock.stop();
        this._clock = null;
        for (const bar of [...this._bars.values()])
            bar.undo();
        this._bars = null;
    }

    get _scale() {
        return St.ThemeContext.get_for_stage(global.stage).scale_factor;
    }

    // Everything of Zorin's taskbar this leans on, checked before it is touched: if an update renames any of it,
    // this steps aside and Zorin's bar stays exactly as Zorin made it.
    _fits(panel) {
        const fn = (o, k) => typeof o?.[k] === 'function';
        const menu = panel.taskbar?.previewMenu;
        const missing = [
            ['panelBox', panel.panelBox instanceof St.Widget], ['clipContainer', Boolean(panel.clipContainer?.get_parent?.())],
            ['monitor', Boolean(panel.monitor)], ['_setPanelBoxStyle', fn(panel, '_setPanelBoxStyle')],
            ['_resetGeometry', fn(panel, '_resetGeometry')], ['_leftBox', Boolean(panel._leftBox)],
            ['_rightBox', Boolean(panel._rightBox)], ['taskbar._box', Boolean(panel.taskbar?._box)],
            ['previewMenu', Boolean(menu?.menu)], ['_updateClip', fn(menu, '_updateClip')],
            ['_animateOpenOrClose', fn(menu, '_animateOpenOrClose')],
        ].filter(([, ok]) => !ok).map(([name]) => name);
        if (!missing.length)
            return true;
        (this._refused ??= new WeakSet()).add(panel);
        console.log(`blobbar: Zorin's taskbar changed (no ${missing.join(', ')}): leaving it as it is`);
        return false;
    }

    _build(panel) {
        const scale = this._scale;
        const canvas = new St.Widget({reactive: false, style: BLACK});
        const effect = new Goo();
        canvas.add_effect(effect);
        // above windows, under the bar's icons and the previews
        Main.layoutManager.uiGroup.insert_child_below(canvas, panel.clipContainer);
        const menu = panel.taskbar.previewMenu;
        const bar = {
            panel, canvas, effect, menu,
            pills: [0, 1].map(() => ['x1', 'y1', 'x2', 'y2'].map(() => new Spring(0, ISLAND))),
            bump: {x1: new Spring(0, GENTLE), x2: new Spring(0, GENTLE), lift: new Spring(0, ISLAND)},
            prev: ['x1', 'y1', 'x2', 'y2'].map(() => new Spring(0, ISLAND)),
            life: new Spring(0, LIFE),
            open: false, shown: false, anchor: null, fresh: true, scale,
        };
        bar.wet = new Wet(bar, () => around(bar, this._scale), () => this._wake());

        // the bar's padding round the edges goes: the corner button sits in the very corner
        const pad = panel._setPanelBoxStyle;
        panel._setPanelBoxStyle = off => {
            pad.call(panel, off);
            if (!off && panel.panelBox?.get_stage())
                this._flush(panel.panelBox);
        };
        panel._resetGeometry();

        // the previews: room above them for the tendrils, and no slide of their own
        const clip = menu._updateClip;
        menu._updateClip = () => {
            clip.call(menu);
            const lift = RAISE * this._scale;
            menu.set_position(menu.x, menu.y - lift);
        };
        menu._animateOpenOrClose = (show, done) => {
            bar.closing = !show;
            // only its fade and slide: from app to app it is on its way to its new place and size
            for (const name of ['opacity', menu._translationProp.replace('_', '-'), menu._translationProp])
                menu.menu.remove_transition(name);
            menu.menu[menu._translationProp] = 0;
            if (show) {
                menu.menu.opacity = 0;   // faded in as the shape gets there (see _frame)
                done?.();
            } else {
                menu.menu.ease({opacity: 0, duration: 90, mode: Clutter.AnimationMode.EASE_IN_QUAD,
                    onStopped: () => bar.closing && done?.()});     // not when they open again midway: it hides them
            }
            this._wake();
        };
        menu._updateClip();

        // must never throw: the taskbar may already have torn this panel down (it rebuilds them when it is turned
        // off and on, and GNOME then turns this off too, an error here leaving the bar half-dressed)
        // `live`: this panel is still the taskbar's own. A panel it has replaced (after a lid close, a screen change)
        // shares its bar container with the new one, so it must not lay that container out again.
        const box = panel.panelBox;
        try {
            bar.crew = new Life(bar, this._strength, () => this._wake());
        } catch (e) {
            console.log(`blobbar: Zorin's taskbar changed: icons stay as they are (${e.message})`);
        }
        const destroyed = box.connect('destroy', () => (box._blobbarGone = true));
        panel.panel.connectObject('destroy', () => {
            bar.gone = true;
            bar.wet.leave();
        }, canvas);
        bar.undo = (live = true) => {
            bar.wet.leave();
            if (!box._blobbarGone)
                box.disconnect(destroyed);
            delete panel._setPanelBoxStyle;
            delete menu._updateClip;
            delete menu._animateOpenOrClose;
            bar.crew?.destroy();
            bar.crew = null;
            const alive = live && panel.panelBox && !panel.panelBox._blobbarGone && panel.panelBox.get_stage();
            for (const step of [() => alive && panel._resetGeometry(), () => alive && menu._updateClip(),
                () => alive && menu.menu?.set_opacity(255), () => !canvas._gone && canvas.destroy()]) {
                try {
                    step();
                } catch (e) {
                    console.log(`blobbar: ${e.message}`);
                }
            }
            this._bars?.delete(panel);
        };
        canvas.connect('destroy', () => {
            canvas._gone = true;
            bar.wet.leave();
            this._bars?.delete(panel);
        });
        const soon = () => (this._soon = 3);
        panel.panel.connectObject('queue-relayout', soon, 'notify::allocation', soon, canvas);
        panel.panelBox.connectObject('notify::visible', soon, 'notify::allocation', soon, canvas);
        this._bars.set(panel, bar);
        this._wear(bar);
        return bar;
    }

    // the look of the wallpaper (dress-bar.js, icons.js); until it is known, as in Original
    _wear(bar) {
        try {
            bar.crew?.icons.wear(this._dress);
        } catch (e) {
            console.log(`blobbar: ${e.message}`);
        }
        this._soon = 3;
        this._wake();
    }

    _colours(scale) {
        const {_dress: dress, _paint: had} = this;
        return had?.dress === dress && had.scale === scale ? had.colours : (this._paint = {dress, scale, colours: shaped(dress, scale, isLight())}).colours;
    }

    // the piece of Smoke's glass behind the canvas; there is one for the main screen only
    _glaze({canvas, panel: {monitor}, origin}) {
        const file = monitor.index === Main.layoutManager.primaryIndex ? this._dress?.glass : null, px = v => `${Math.round(v / this._scale)}px`;
        const style = file ? `background-image: url("file://${file}"); background-size: ${px(monitor.width)} ${px(monitor.height)}; background-position: ${px(monitor.x - origin[0])} ${px(monitor.y - origin[1])};` : BLACK;
        if (canvas.style !== style)
            canvas.style = style;
        return !!file;
    }

    _flush(box) {
        const node = box.get_theme_node();
        const [top, right, bottom, left] = [St.Side.TOP, St.Side.RIGHT, St.Side.BOTTOM, St.Side.LEFT]
            .map(side => node.get_padding(side));
        if (!right && !bottom && !left)
            return;
        box.set_style(`padding: ${(top + bottom) / this._scale}px 0 0 0;`);
    }

    _wake() {
        if (this._clock && !this._clock.is_playing()) {
            this._last = GLib.get_monotonic_time();
            this._clock.start();
        }
    }

    // Zorin restacks its bar when it rebuilds it (a layout switch): the black goo must not end up over the icons.
    _underneath(bar) {
        const group = Main.layoutManager.uiGroup, clip = bar.panel.clipContainer;
        const order = group.get_children();
        if (clip.get_parent() !== group || order.indexOf(bar.canvas) < order.indexOf(clip))
            return;
        group.set_child_below_sibling(bar.canvas, clip);
        bar.wet.restack();
        if (bar.crew?.layer?.get_parent() === group)
            group.set_child_above_sibling(bar.crew.layer, bar.canvas);
    }

    // whether the mouse is at a bar, or its previews are open
    _near() {
        const [, py] = global.get_pointer();
        return [...this._bars.values()].some(bar => py > bar.top - 40 * this._scale || bar.menu.opened);
    }

    // look between frames: start drawing when something changed or the mouse is near the bar
    _poll() {
        const panels = global.zorinTaskbar?.panels ?? [];
        // panels the taskbar has thrown away
        for (const bar of [...this._bars.values()]) {
            if (bar.gone || !panels.includes(bar.panel) || bar.panel.panelBox?._blobbarGone) {
                bar.undo(false);
                // the panel that took its place lays the shared container out afresh
                for (const panel of panels) {
                    try {
                        if (panel.panelBox?.get_stage())
                            panel._resetGeometry();
                    } catch (e) {
                        console.log(`blobbar: ${e.message}`);
                    }
                }
            }
        }
        for (const panel of panels) {
            if (panel.panel?.mapped && !this._bars.has(panel) && !this._refused?.has(panel) && this._fits(panel))
                this._build(panel);
        }
        for (const bar of this._bars.values()) {
            this._underneath(bar);
            const before = JSON.stringify(bar.goal);
            measure(bar, this._scale);
            bar.crew?.icons.look(bar.end, this._scale);
            const [, py] = global.get_pointer();
            if (JSON.stringify(bar.goal) !== before || py > bar.top - 40 * this._scale || bar.menu.opened)
                this._wake();
        }
    }

    _frame() {
        if (!this._bars)
            return;
        const now = GLib.get_monotonic_time();
        const dt = Math.max(0, (now - this._last) / 1e6);
        this._last = now;
        this._time += dt;
        const quick = dt * this._strength.hurry;
        let busy = false;
        for (const bar of this._bars.values()) {
            if (bar.gone)       // the taskbar threw it away: the next look clears it up
                continue;
            measure(bar, this._scale);
            if (bar.canvas.visible && bar.goal)
                busy = this._step(bar, quick) || busy;
        }
        if (!busy)
            this._clock.stop();
    }

    // advances one bar; returns whether it still needs frames
    _step(bar, dt) {
        const scale = this._scale;
        const {goal, menu} = bar;
        const springs = [];
        const aim = (list, rect) => list.forEach((spring, i) => {
            spring.target = rect[i];
            springs.push(spring);
        });

        // pills: grown out of nothing at first, then following their groups
        goal.pills.forEach((rect, i) => {
            const list = bar.pills[i];
            if (!rect) {
                const [x1, , x2] = list.map(spring => spring.target);
                const mid = (x1 + x2) / 2;
                aim(list, [mid, list[1].target, mid, list[3].target]);
                return;
            }
            if (bar.fresh || list[2].value - list[0].value < 1) {
                const mid = (rect[0] + rect[2]) / 2, y = (rect[1] + rect[3]) / 2;
                list.forEach((spring, k) => spring.reset([mid, y, mid, y][k]));
            }
            aim(list, rect);
        });
        bar.fresh = false;

        // the swell: slides along under the mouse, sinks when it leaves
        const {bump} = bar;
        if (goal.hover) {
            if (bump.lift.value < 0.5)
                [bump.x1, bump.x2].forEach((spring, i) => spring.reset(goal.hover[i]));
            bump.x1.target = goal.hover[0];
            bump.x2.target = goal.hover[1];
        }
        bump.lift.target = goal.hover ? LIFT * scale : 0;
        springs.push(bump.x1, bump.x2, bump.lift);

        // the previews: out of the icon on tendrils, back into it when they close
        const shown = isOpen(bar);
        const icon = rectOf(menu.currentAppIcon);
        if (icon)
            bar.anchor = icon;
        const target = shown ? around(bar, scale) : null;
        // the tendrils go on underneath, unseen, should Venom give the previews back
        bar.wet.follow(shown);
        if (target && bar.anchor) {
            if (!bar.shown) {
                const [ax1, ay1, ax2] = bar.anchor;
                const mid = (ax1 + ax2) / 2;
                bar.prev.forEach((spring, i) => spring.reset([mid - 10 * scale, ay1, mid + 10 * scale, ay1 + 8 * scale][i]));
                bar.life.reset(1);
            }
            aim(bar.prev, target);
            bar.life.target = 0.45;   // they never quite go: the shape stays alive while open
        } else if (bar.shown && bar.anchor) {
            const [ax1, ay1, ax2] = bar.anchor;
            const mid = (ax1 + ax2) / 2;
            aim(bar.prev, [mid - 6 * scale, ay1 + 6 * scale, mid + 6 * scale, ay1 + 10 * scale]);
            bar.life.target = 0;
        }
        springs.push(bar.life);
        for (const spring of bar.prev) {
            if (!springs.includes(spring))
                springs.push(spring);
        }
        bar.shown = Boolean(target && bar.anchor);

        let moving = false;
        for (const spring of springs)
            moving = !spring.step(dt) || moving;

        // the window pictures fade in once the shape has nearly arrived
        const prevSize = bar.prev[2].value - bar.prev[0].value;
        if (bar.shown && target && !bar.wet.on) {
            // how far the shape still is from where the pictures are, against the shape's own size
            const off = Math.max(...bar.prev.map((spring, i) => Math.abs(spring.value - target[i])));
            const reached = 1 - off / Math.max(1, (target[3] - target[1]) * 0.5);
            menu.menu.opacity = Math.round(255 * Math.max(0, Math.min(1, (reached - 0.8) / 0.2)));
        }
        const closedAway = bar.wet.on || !bar.shown && (prevSize < 14 * scale || !bar.anchor);

        const [ox, oy] = bar.origin;
        const local = r => [r[0] - ox, r[1] - oy, r[2] - ox, r[3] - oy];
        const none = [0, 0, 0, 0];
        const pills = bar.pills.map(list => list.map(spring => spring.value));
        const [p0, p1] = pills.map((r, i) => goal.pills[i] || r[2] - r[0] > 1 ? local(r) : none);
        const pillTop = (goal.pills[0] ?? goal.pills[1] ?? [0, bar.top])[1] - oy;
        const speed = bar.prev.reduce((sum, spring) => sum + Math.abs(spring.speed), 0);
        // gooey only while the pills reach for each other; once they overlap the join is drawn flat
        const gap = p1[0] - p0[2];
        const drops = {};
        moving = bar.crew?.step(dt, drops, bar.origin) || moving;
        const {canvas} = bar;
        bar.effect.setUniforms({
            ...drops,
            ...this._colours(scale),
            glass: this._glaze(bar) ? pillTop : 0,
            frame: canvas.get_size(),
            melt: 14 * scale * Math.max(0, Math.min(1, gap / (30 * scale))),
            p0, p1,
            bump: bump.lift.value > 0.3 ? [bump.x1.value - ox, bump.x2.value - ox, bump.lift.value, pillTop] : none,
            prev: closedAway ? none : local(bar.prev.map(spring => spring.value)),
            anchor: bar.anchor ? local(bar.anchor) : none,
            goo: [Math.min(46, 16 + speed * 0.012) * scale, bar.life.value, this._time, scale],
        });
        canvas.queue_redraw();
        // while previews are open the tendrils keep breathing
        return moving || bar.shown && !bar.wet.on;
    }
});
