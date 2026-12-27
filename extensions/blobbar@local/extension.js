// The bottom taskbar drawn and moving like Isle: black pills behind its two groups, a swell rising under the
// mouse, and window previews that grow out of the bar on living, wobbling tendrils.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {effectPoint, shaderEffect, shapes} from './shader.js';
import {GENTLE, ISLAND, LIFE, Spring} from './spring.js';
import {Drains, Life, dropCode, dropFunctions, dropUniforms, rectOf} from './life.js';
import {Strength} from './strength.js';
import {toned} from './tone.js';
import {Wet, around, isOpen} from './wet.js';

const GAP = 2, PAD = 10, LIFT = 7, RAISE = 34;  // CSS px: pill inset, pill padding, hover swell, preview lift

const Goo = shaderEffect('Goo', {frame: 2, melt: 1, p0: 4, p1: 4, bump: 4, prev: 4, anchor: 4, goo: 4, ...dropUniforms}, `
    vec2 p = ${effectPoint('frame')};
    float s = goo.w;
    float d = 1e5;
    if (p0.z > p0.x) d = min(d, box(p, p0, (p0.w - p0.y) * 0.5));
    if (p1.z > p1.x) d = smin(d, box(p, p1, (p1.w - p1.y) * 0.5), melt);
    // the swell under the mouse, melted into its pill
    if (bump.z > 0.3) {
        float bw = (bump.y - bump.x) * 0.5;
        d = smin(d, box(p, vec4(bump.x, bump.w - bump.z, bump.y, bump.w + bw), bw), 9.0 * s);
    }
    if (prev.z > prev.x) {
        float dp = box(p, prev, 20.0 * s);
        vec2 a = vec2((anchor.x + anchor.z) * 0.5, anchor.y + 8.0 * s);
        vec2 b = vec2(clamp(a.x, prev.x + 40.0 * s, prev.z - 40.0 * s), prev.w - 6.0 * s);
        if (goo.y > 0.01 && a.y > b.y + 1.0) {
            for (int i = 0; i < 3; i++) {
                float f = float(i) - 1.0;
                dp = smin(dp, strand(p, a + vec2(f * 9.0 * s, 0.0), b + vec2(f * 44.0 * s, 0.0),
                    (9.0 - abs(f) * 3.0) * s * (0.4 + 0.6 * goo.y), f * 2.3, s, goo.y), 10.0 * s);
            }
        }
        d = smin(d, dp, goo.x);
    }
    ${dropCode}
    float fill = clamp(0.5 - d, 0.0, 1.0);
    // Isle's hairline: a pill stands apart from what is behind it
    float rim = fill - clamp(0.5 - (d + 1.2 * s), 0.0, 1.0);
    cogl_color_out = vec4(vec3(0.08 * rim), fill);
`, `
    ${shapes}
    // a strand from a (below) up to b: thick at both ends, pinched and wobbling in the middle
    float strand(vec2 p, vec2 a, vec2 b, float r, float phase, float s, float life) {
        float t = clamp((a.y - p.y) / (a.y - b.y), 0.0, 1.0);
        float ease = t * t * (3.0 - 2.0 * t);
        float wobble = (sin(t * 6.0 + phase * 2.6 + goo.z * 2.4) + 0.5 * sin(t * 13.0 - goo.z * 3.7 + phase)) * sin(t * 3.14159) * (6.0 + 12.0 * life) * s;
        float x = mix(a.x, b.x, ease) + wobble;
        float radius = r * (0.3 + 0.7 * pow(abs(2.0 * t - 1.0), 1.5));
        float dx = abs(p.x - x) - radius;
        float dy = max(p.y - a.y, b.y - p.y);
        return max(dx, dy);
    }
    ${dropFunctions}
`);

export default toned(class BlobBar extends Extension {
    enable() {
        if (this._on)           // GNOME can tell it twice to start, or to stop, when its rounds of restarts overlap
            return;
        this._on = true;
        this._strength = new Strength(this.dir, 'taskbar', () => {
            for (const bar of this._bars?.values() ?? [])
                bar.crew?.refresh();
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
        this._drains = new Drains(() => this._bars?.values() ?? [], this._strength);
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
        const canvas = new St.Widget({reactive: false, style: 'background-color: black;'});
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
        return bar;
    }

    _flush(box) {
        const node = box.get_theme_node();
        const [top, right, bottom, left] = [St.Side.TOP, St.Side.RIGHT, St.Side.BOTTOM, St.Side.LEFT]
            .map(side => node.get_padding(side));
        if (!right && !bottom && !left)
            return;
        box.set_style(`padding: ${(top + bottom) / this._scale}px 0 0 0;`);
    }

    // left and right ends, on screen, of what is really drawn inside an actor
    _ends(actor, ends) {
        if (!actor?.visible || !actor.mapped)
            return;
        const children = actor.get_children();
        const leaf = !children.length || actor instanceof St.Button || actor.has_style_class_name?.('panel-button') ||
            actor.has_style_class_name?.('dash-item-container');
        if (!leaf) {
            children.forEach(child => this._ends(child, ends));
            return;
        }
        const [x] = actor.get_transformed_position();
        const [width] = actor.get_transformed_size();
        if (width > 1 && Number.isFinite(x)) {
            ends[0] = Math.min(ends[0], x);
            ends[1] = Math.max(ends[1], x + width);
        }
    }

    _windowAtBar(monitor, top) {
        const workspace = global.workspace_manager.get_active_workspace();
        const margin = 12 * this._scale;
        return global.get_window_actors().some(actor => {
            const w = actor.meta_window;
            if (!w || w.minimized || !w.showing_on_its_workspace() || w.get_workspace() !== workspace ||
                w.get_window_type() !== Meta.WindowType.NORMAL || w.is_hidden?.())
                return false;
            const r = w.get_frame_rect();
            const maximized = w.is_maximized?.() ?? w.get_maximized() === Meta.MaximizeFlags.BOTH;
            return r.x < monitor.x + monitor.width && r.x + r.width > monitor.x &&
                (maximized || w.is_fullscreen() || r.y + r.height >= top - margin);
        });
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
            this._measure(bar);
            const [, py] = global.get_pointer();
            if (JSON.stringify(bar.goal) !== before || py > bar.top - 40 * this._scale || bar.menu.opened)
                this._wake();
        }
    }

    _measure(bar) {
        const {panel, canvas} = bar;
        const scale = this._scale;
        const monitor = panel.monitor;
        const row = rectOf(panel.panel);
        canvas.visible = Boolean(row) && panel.panelBox.visible && !Main.overview.visible;
        if (!canvas.visible || !monitor)
            return;
        // the canvas: the bar plus the room the previews may take above it
        // only as tall as the bar plus the previews' own room, so each frame stays cheap
        const room = Math.min(monitor.height, Math.round(monitor.y + monitor.height - bar.menu.y + 24 * scale));
        canvas.set_position(monitor.x, monitor.y + monitor.height - room);
        canvas.set_size(monitor.width, room);
        bar.origin = [monitor.x, monitor.y + monitor.height - room];
        bar.top = row[1];

        const left = [Infinity, -Infinity], right = [Infinity, -Infinity];
        this._ends(panel._leftBox, left);
        this._ends(panel.taskbar?._box, left);
        this._ends(panel._centerBox, right);
        this._ends(panel._rightBox, right);
        this._ends(panel._showDesktopButton, right);
        this._ends(panel.statusArea?.activities?.container, right);
        const gap = GAP * scale, pad = PAD * scale;
        const y1 = row[1] + gap, y2 = row[3] - gap;
        bar.scale = scale;
        // what is sinking keeps its goo until it is under
        left[1] = Math.max(left[1], Math.min(bar.crew?.reach ?? -Infinity, monitor.x + monitor.width) - pad);
        const pill = ([a, b], low, high) => b > a
            ? [Math.max(low, a - pad), y1, Math.min(high, b + pad), y2] : null;
        const edgeL = monitor.x + gap, edgeR = monitor.x + monitor.width - gap;
        bar.goal = {
            pills: [pill(left, edgeL, edgeR), pill(right, edgeL, edgeR)],
            hover: null,
        };
        // a window down at the bar: the two pills reach for each other and melt into one bar, so no strip of
        // wallpaper shows between them; on a clear desktop they part again
        if (this._windowAtBar(monitor, row[1]) && bar.goal.pills.every(Boolean)) {
            const mid = monitor.x + monitor.width / 2;
            bar.goal.pills = [[edgeL, y1, mid + 60 * scale, y2], [mid - 60 * scale, y1, edgeR, y2]];
        }

        const [px, py] = global.get_pointer();
        if (py >= row[1] && py <= row[3]) {
            for (const icon of panel.taskbar?._box?.get_children() ?? []) {
                const r = rectOf(icon);
                if (r && px >= r[0] && px <= r[2]) {
                    bar.goal.hover = [r[0] + 3 * scale, r[2] - 3 * scale];
                    break;
                }
            }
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
            this._measure(bar);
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
        bar.effect.setUniforms({
            ...drops,
            frame: bar.canvas.get_size(),
            melt: 14 * scale * Math.max(0, Math.min(1, gap / (30 * scale))),
            p0, p1,
            bump: bump.lift.value > 0.3 ? [bump.x1.value - ox, bump.x2.value - ox, bump.lift.value, pillTop] : none,
            prev: closedAway ? none : local(bar.prev.map(spring => spring.value)),
            anchor: bar.anchor ? local(bar.anchor) : none,
            goo: [Math.min(46, 16 + speed * 0.012) * scale, bar.life.value, this._time, scale],
        });
        bar.canvas.queue_redraw();
        // while previews are open the tendrils keep breathing
        return moving || bar.shown && !bar.wet.on;
    }
});
