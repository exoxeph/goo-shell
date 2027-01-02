// SPDX-License-Identifier: GPL-3.0-or-later
// A minimised window drains into its icon.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {painted} from './paint.js';
import {effectPoint, shaderEffect} from './shader.js';
import {ISLAND, Spring} from './spring.js';

// Its last goo: a body shrinking into its icon on a tapering tail.
const Drain = shaderEffect('Drain', {frame: 2, body: 4, icon: 3, look: 3, ink: 4, line: 4}, `
    vec2 p = ${effectPoint('frame')};
    float s = look.y;
    vec2 h = (body.zw - body.xy) * 0.5;
    vec2 c = body.xy + h;
    float r = min(min(h.x, h.y), 26.0 * s);
    vec2 q = abs(p - c) - h + r;
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
    d += (sin(p.x * 0.05 / s + look.x * 9.0) + sin(p.y * 0.043 / s - look.x * 7.0)) * 1.8 * s * min(1.0, min(h.x, h.y) / (20.0 * s));
    float t = clamp((p.y - c.y) / max(icon.y - c.y, 1.0), 0.0, 1.0);
    float x = mix(c.x, icon.x, t * t * (3.0 - 2.0 * t)) + sin(t * 7.0 + look.x * 8.0) * 5.0 * s * t * (1.0 - t) * 4.0;
    float w = mix(min(h.x * 0.6, 26.0 * s), icon.z, pow(t, 0.55)) * (0.45 + 0.55 * abs(2.0 * t - 1.0));
    float tail = max(abs(p.x - x) - w, max(c.y - p.y, p.y - icon.y)) * 0.8;
    float k = 20.0 * s * look.z;
    float m = max(k - abs(d - tail), 0.0) / max(k, 0.001);
    d = min(d, tail) - m * m * k * 0.25;
    float fill = clamp(0.5 - d, 0.0, 1.0);
    float rim = fill - clamp(0.5 - (d + 1.2 * s), 0.0, 1.0);
    cogl_color_out = ${painted('fill', 'rim')} * look.z;
`);

/** Minimised windows drain into their icons. One for all bars: GNOME says which window, and where its icon is. */
export class Drains {
    /** `paint()` says what the goo is painted with (paint.js). */
    constructor(bars, strength, paint) {
        this.paint = paint;
        this.bars = bars;
        this.strength = strength;
        this.list = new Set();
        this.id = global.window_manager.connect('minimize', (_, actor) => {
            try {
                this._start(actor);
            } catch (e) {
                console.log(`blobbar: ${e.message}`);
            }
        });
    }

    _start(actor) {
        const power = this.strength.power;
        const win = actor.meta_window;
        if (!(power > 0) || !St.Settings.get().enable_animations || !win || Main.overview.visible || this.list.size >= 4 ||
            actor.get_parent() !== global.window_group || win.is_fullscreen() ||
            Main.extensionManager.lookup('parasite@local')?.stateObj?.sinks?.(actor))
            return;
        const [ok, geom] = win.get_icon_geometry();
        const f = win.get_frame_rect();
        // only into an icon that is on one of our bars
        if (!ok || geom.width < 2 || ![...this.bars()].some(bar => bar.canvas.visible && geom.y >= bar.top - 20 &&
            bar.panel.monitor?.index === win.get_monitor()))
            return;
        const s = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const mid = [geom.x + geom.width / 2, geom.y + geom.height / 2];
        const canvas = new St.Widget({reactive: false, style: 'background-color: black;', name: 'blobbarDrain'});
        const effect = new Drain();
        effect.setUniforms(this.paint());
        canvas.add_effect(effect);
        // Behind the window as it shrinks away: the goo is what it leaves, never a cover over it.
        global.window_group.insert_child_below(canvas, actor);
        const wide = Math.min(f.width * 0.5, 260 * s) * (0.2 + 0.4 * power), tall = Math.min(f.height * 0.4, (90 + 90 * power) * s);
        const cx = f.x + f.width / 2, low = Math.min(f.y + f.height - 6 * s, mid[1] - 30 * s);
        const body = [cx - wide, low - tall, cx + wide, low].map(v => new Spring(v, ISLAND));
        const end = 6 * s;
        [mid[0] - end, mid[1] - end, mid[0] + end, mid[1] + end].forEach((v, i) => (body[i].target = v));
        // the lower edge goes first and drags the rest after it
        body[3].speed = 900 * s;
        const drain = {canvas, effect, body, mid, s, t: 0};
        drain.clock = new Clutter.Timeline({actor: global.stage, duration: 1000, repeat_count: -1});
        drain.last = GLib.get_monotonic_time();
        drain.clock.connect('new-frame', () => {
            try {
                this._step(drain);
            } catch (e) {
                console.log(`blobbar: ${e.message}`);
                this._end(drain);
            }
        });
        canvas.connect('destroy', () => (drain.gone = true));
        this.list.add(drain);
        this._step(drain);
        drain.clock.start();
    }

    _step(drain) {
        const now = GLib.get_monotonic_time();
        const dt = Math.min(0.05, Math.max(0, (now - drain.last) / 1e6));
        drain.last = now;
        const quick = dt * this.strength.hurry;
        drain.t += quick;
        const {body, mid, s} = drain;
        body.forEach(spring => spring.step(quick));
        const b = body.map(spring => spring.value);
        const size = Math.max(b[2] - b[0], b[3] - b[1]);
        if (drain.t > 1.2 || size < 16 * s || drain.gone)
            return this._end(drain);
        const pad = 30 * s;
        const all = [Math.min(b[0], mid[0]) - pad, Math.min(b[1], mid[1]) - pad, Math.max(b[2], mid[0]) + pad, mid[1] + pad]
            .map(Math.round);
        drain.canvas.set_position(all[0], all[1]);
        drain.canvas.set_size(all[2] - all[0], all[3] - all[1]);
        drain.effect.setUniforms({frame: [all[2] - all[0], all[3] - all[1]],
            body: [b[0] - all[0], b[1] - all[1], b[2] - all[0], b[3] - all[1]],
            icon: [mid[0] - all[0], mid[1] - all[1], 7 * s], look: [drain.t, s, Math.min(1, Math.max(0, (size - 16 * s) / (30 * s)))]});
    }

    _end(drain) {
        drain.clock.stop();
        this.list.delete(drain);
        if (!drain.gone)
            drain.canvas.destroy();
    }

    destroy() {
        global.window_manager.disconnect(this.id);
        for (const drain of [...this.list])
            this._end(drain);
    }
}
