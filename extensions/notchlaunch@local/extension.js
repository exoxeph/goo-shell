// The Windows key opens Vicinae out of Isle's island: a black body oozes down from the island, hangs on living
// tendrils, and the launcher fades in once the body has arrived. Closing swallows it back up.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {shaderEffect, effectPoint} from './shader.js';
import {Strength} from './strength.js';

const ISLAND = {stiffness: 155, damping: 18};   // Isle's own size spring
const SLOW = {stiffness: 60, damping: 11};      // the tendrils lag behind
const RADIUS = 24;      // the same as launcher_window.rounding in Vicinae's settings
const DROP = 40;        // CSS px between the island and the launcher, where the tendrils hang
const PILL = {width: 128, height: 28};          // the notch, when Isle is not there to measure

const isLauncher = w => /vicinae/i.test(w?.get_wm_class() ?? '') && !/settings|welcome/i.test(w.get_title() ?? '');

class Spring {
    constructor(config = ISLAND) {
        this.value = this.target = this.speed = 0;
        this.config = config;
    }

    reset(value) {
        this.value = this.target = value;
        this.speed = 0;
    }

    get settled() {
        return Math.abs(this.value - this.target) < 0.25 && Math.abs(this.speed) < 2;
    }

    step(dt) {
        for (let left = Math.min(dt, 0.1); left > 0 && !this.settled; left -= 1 / 240) {
            const h = Math.min(left, 1 / 240);
            this.speed += (-this.config.stiffness * (this.value - this.target) - this.config.damping * this.speed) * h;
            this.value += this.speed * h;
        }
        if (this.settled) {
            this.value = this.target;
            this.speed = 0;
        }
        return this.settled;
    }
}

const Goo = shaderEffect('Goo', {frame: 2, isl: 4, body: 4, goo: 4}, `
    vec2 p = ${effectPoint('frame')};
    float s = goo.w;
    // the island, reaching up past the screen's edge so only its bottom shows
    float d = box(p, vec4(isl.x, isl.y - 60.0 * s, isl.z, isl.w), min(14.0 * s, (isl.w - isl.y) * 0.5));
    if (body.z > body.x) {
        float db = box(p, body, ${RADIUS}.0 * s);
        vec2 a = vec2((isl.x + isl.z) * 0.5, isl.w - 6.0 * s);
        vec2 b = vec2(a.x, body.y + 8.0 * s);
        if (goo.y > 0.01 && b.y > a.y + 1.0) {
            for (int i = 0; i < 3; i++) {
                float f = float(i) - 1.0;
                db = smin(db, strand(p, a + vec2(f * 14.0 * s, 0.0), b + vec2(f * 60.0 * s, 0.0),
                    (10.0 - abs(f) * 3.0) * s * (0.4 + 0.6 * goo.y), f * 2.3, s, goo.y), 10.0 * s);
            }
        }
        d = smin(d, db, goo.x);
    }
    float fill = clamp(0.5 - d, 0.0, 1.0);
    float rim = fill - clamp(0.5 - (d + 1.2 * s), 0.0, 1.0);
    cogl_color_out = vec4(vec3(0.08 * rim), fill);
`, `
    float box(vec2 p, vec4 r, float rad) {
        vec2 c = (r.xy + r.zw) * 0.5;
        vec2 h = (r.zw - r.xy) * 0.5;
        rad = min(rad, min(h.x, h.y));
        vec2 q = abs(p - c) - h + rad;
        return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - rad;
    }
    float smin(float a, float b, float k) {
        float h = clamp(0.5 + 0.5 * (b - a) / max(k, 0.001), 0.0, 1.0);
        return mix(b, a, h) - k * h * (1.0 - h);
    }
    // a strand hanging from a (above) down to b: thick at both ends, pinched and writhing in the middle
    float strand(vec2 p, vec2 a, vec2 b, float r, float phase, float s, float life) {
        float t = clamp((p.y - a.y) / (b.y - a.y), 0.0, 1.0);
        float ease = t * t * (3.0 - 2.0 * t);
        float wobble = (sin(t * 6.0 + phase * 2.6 + goo.z * 2.4) + 0.5 * sin(t * 13.0 - goo.z * 3.7 + phase)) *
            sin(t * 3.14159) * (6.0 + 12.0 * life) * s;
        float x = mix(a.x, b.x, ease) + wobble;
        float radius = r * (0.3 + 0.7 * pow(abs(2.0 * t - 1.0), 1.5));
        return max(abs(p.x - x) - radius, max(a.y - p.y, p.y - b.y));
    }
`);

export default class NotchLaunch {
    enable() {
        if (this._clock)        // GNOME can tell it twice to start, or to stop, when its rounds of restarts overlap
            return;
        this._blocked = [];
        this._time = 0;
        this._strength = new Strength(Gio.File.new_for_uri(import.meta.url).get_parent());
        this._body = [0, 1, 2, 3].map(() => new Spring());
        this._life = new Spring(SLOW);
        this._open = false;
        // after Zorin's menu has claimed the key, so that ours is the one left
        this._claim = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1500, () => {
            if (Main.layoutManager._startingUp)
                return GLib.SOURCE_CONTINUE;
            this._claim = 0;
            // no launcher installed: the Windows key stays with Zorin's menu
            if (this.launcher)
                this._takeKey();
            else
                console.log('notchlaunch: no Vicinae, leaving the Windows key to Zorin');
            return GLib.SOURCE_REMOVE;
        });
        this._map = global.window_manager.connect('map', (wm, actor) => this._opened(actor));
        this._destroy = global.window_manager.connect('destroy', (wm, actor) => {
            if (actor === this._actor)
                this._closed();
        });
        // GNOME re-sorts the windows when one is raised or focused, which can lift the body over the launcher
        this._restack = global.display.connect('restacked', () => this._under());
        this._clock = new Clutter.Timeline({actor: global.stage, duration: 1000, repeat_count: -1});
        this._clock.connect('new-frame', () => this._frame());
    }

    disable() {
        if (!this._clock)
            return;
        this._strength?.destroy();
        this._strength = null;
        if (this._claim)
            GLib.source_remove(this._claim);
        this._claim = 0;
        if (this._key)
            global.display.disconnect(this._key);
        this._key = 0;
        for (const id of this._blocked) {
            if (GObject.signal_handler_is_connected(global.display, id))
                GObject.signal_handler_unblock(global.display, id);
        }
        this._blocked = [];
        global.window_manager.disconnect(this._map);
        global.window_manager.disconnect(this._destroy);
        global.display.disconnect(this._restack);
        this._clock.stop();
        this._clock = null;
        if (this._actor) {
            this._actor.opacity = 255;
            this._actor.set_scale(1, 1);
            this._actor.set_pivot_point(...this._pivot);
            const window = this._actor.meta_window;
            if (window && !this._above)
                window.unmake_above();
            const frame = window?.get_frame_rect();
            if (frame && frame.x === this._target[0] && frame.y === this._target[1])
                window.move_frame(true, this._origin.x, this._origin.y);
        }
        this._actor = null;
        this._canvas?.destroy();
        this._canvas = this._effect = null;
    }

    _takeKey() {
        const [, signal, detail] = GObject.signal_parse_name('overlay-key', global.display, true);
        const match = GObject.SignalMatchType.ID | GObject.SignalMatchType.UNBLOCKED;
        for (;;) {
            const id = GObject.signal_handler_find(global.display, match, signal, detail, null, null, null);
            if (!id)
                break;
            GObject.signal_handler_block(global.display, id);
            this._blocked.push(id);
        }
        this._key = global.display.connect('overlay-key', () => this._toggle());
        Main.wm.allowKeybinding('overlay-key', Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW);
    }

    /** Where Vicinae is, or null. */
    get launcher() {
        const own = `${GLib.get_home_dir()}/.local/bin/vicinae`;
        return GLib.file_test(own, GLib.FileTest.IS_EXECUTABLE) ? own : GLib.find_program_in_path('vicinae');
    }

    _toggle() {
        if (Main.overview.visible)
            Main.overview.hide();
        try {
            GLib.spawn_async(null, [this.launcher, 'toggle'], null, GLib.SpawnFlags.DEFAULT, null);
        } catch (e) {
            // no launcher: fall back to the overview rather than a dead key
            logError(e, 'notchlaunch');
            Main.overview.show();
        }
    }

    get _scale() {
        return St.ThemeContext.get_for_stage(global.stage).scale_factor;
    }

    // the island's body on screen, without its shoulders; a notch-sized stand-in when Isle is off
    _island(monitor) {
        const scale = this._scale;
        const island = Main.layoutManager.uiGroup.get_children().find(a => a.name === 'isleIsland');
        if (island?.visible && island.mapped && island.width > 0) {
            const [x, y] = island.get_transformed_position();
            const [w, h] = island.get_transformed_size();
            const shoulder = Math.max(0, island._shoulder?.value ?? 0);
            if (Number.isFinite(x) && h > 2)
                return [x + shoulder, y, x + w - shoulder, y + h];
        }
        const mid = monitor.x + monitor.width / 2;
        return [mid - PILL.width * scale / 2, monitor.y, mid + PILL.width * scale / 2, monitor.y + PILL.height * scale];
    }

    _opened(actor) {
        const window = actor.meta_window;
        if (!isLauncher(window))
            return;
        const scale = this._scale;
        const monitor = Main.layoutManager.monitors[window.get_monitor()];
        const buffer = window.get_buffer_rect();
        if (!monitor || !buffer.width || !buffer.height || actor.get_parent() !== global.window_group)
            return;
        actor.remove_all_transitions();   // GNOME's own pop-up animation
        const island = this._island(monitor);
        const frame = window.get_frame_rect();
        this._origin = frame;
        this._above = window.is_above();
        this._pivot = actor.get_pivot_point();
        const x = monitor.x + Math.round((monitor.width - frame.width) / 2);
        const y = Math.round(Math.max(island[3], Main.panel.height) + DROP * scale);
        window.move_frame(true, x, y);
        window.make_above();

        this._actor = actor;
        this._monitor = monitor;
        this._target = [x, y, x + frame.width, y + frame.height];
        // the body starts as the island's own bottom and pours down from there
        const mid = (island[0] + island[2]) / 2, width = (island[2] - island[0]) * 0.6;
        [mid - width / 2, island[3] - 10 * scale, mid + width / 2, island[3]].forEach((v, i) => this._body[i].reset(v));
        this._body.forEach((spring, i) => (spring.target = this._target[i]));
        this._life.reset(1);
        this._life.target = 0.45;   // they never quite go: the shape stays alive while open
        this._open = true;

        actor.set_pivot_point((frame.x - buffer.x + frame.width / 2) / buffer.width, (frame.y - buffer.y) / buffer.height);
        actor.opacity = 0;

        if (!this._canvas) {
            this._canvas = new St.Widget({reactive: false, style: 'background-color: black;'});
            this._effect = new Goo();
            this._canvas.add_effect(this._effect);
        }
        // just under the launcher, over every other window; the island itself stays on top of it
        this._canvas.get_parent()?.remove_child(this._canvas);
        global.window_group.insert_child_below(this._canvas, actor);
        this._canvas.show();
        this._last = GLib.get_monotonic_time();
        this._clock.start();
    }

    // keeps the body just under the launcher, never over it
    _under() {
        const canvas = this._canvas, actor = this._actor;
        if (!canvas || !actor || canvas.get_parent() !== global.window_group || actor.get_parent() !== global.window_group)
            return;
        const children = global.window_group.get_children();
        if (children.indexOf(canvas) !== children.indexOf(actor) - 1)
            global.window_group.set_child_below_sibling(canvas, actor);
    }

    _closed() {
        this._actor = null;
        this._open = false;
        const island = this._island(this._monitor);
        const mid = (island[0] + island[2]) / 2, width = (island[2] - island[0]) * 0.5;
        [mid - width / 2, island[3] - 12 * this._scale, mid + width / 2, island[3] - 2 * this._scale]
            .forEach((v, i) => (this._body[i].target = v));
        this._life.target = 0;
        // the canvas sat under the launcher, which is gone: keep it over the windows for the trip back
        if (this._canvas && this._canvas.get_parent() === global.window_group)
            global.window_group.set_child_above_sibling(this._canvas, null);
    }

    _frame() {
        const now = GLib.get_monotonic_time();
        const dt = Math.max(0, (now - this._last) / 1e6);
        this._last = now;
        this._time += dt;
        const scale = this._scale, monitor = this._monitor;
        if (!this._canvas || !monitor) {
            this._clock.stop();
            return;
        }
        let moving = false;
        for (const spring of [...this._body, this._life])
            moving = !spring.step(dt * this._strength.hurry) || moving;
        const body = this._body.map(spring => spring.value);

        this._under();
        // the launcher shows once the body is nearly where it will be
        if (this._actor && this._open) {
            const off = Math.max(...body.map((v, i) => Math.abs(v - this._target[i])));
            const reached = Math.max(0, Math.min(1, (1 - off / ((this._target[3] - this._target[1]) * 0.5) - 0.8) / 0.2));
            this._actor.opacity = Math.round(255 * reached);
            const grow = 0.96 + 0.04 * reached;
            this._actor.set_scale(grow, grow);
        }

        const island = this._island(monitor);
        const room = Math.max(body[3], island[3]) + 30 * scale - monitor.y;
        this._canvas.set_position(monitor.x, monitor.y);
        this._canvas.set_size(monitor.width, Math.max(1, Math.ceil(room)));
        const local = r => [r[0] - monitor.x, r[1] - monitor.y, r[2] - monitor.x, r[3] - monitor.y];
        const gone = !this._open && body[3] - body[1] < 14 * scale;
        const speed = this._body.reduce((sum, spring) => sum + Math.abs(spring.speed), 0);
        this._effect.setUniforms({
            frame: this._canvas.get_size(),
            isl: local(island),
            body: gone ? [0, 0, 0, 0] : local(body),
            goo: [Math.min(50, 18 + speed * 0.012) * scale, this._life.value, this._time, scale],
        });
        this._canvas.queue_redraw();
        if (gone && !moving) {
            this._canvas.hide();
            this._clock.stop();
        }
    }
}
