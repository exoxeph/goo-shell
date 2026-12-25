// The symbiote: one black shape drawn by a shader. A notch hangs from the top edge, curving into it; below it a body
// can hang on writhing tendrils, its edge never quite still. Springs move it all as Isle moves its island.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';

import {shaderEffect, effectPoint} from './shader.js';

export const ISLAND = {stiffness: 155, damping: 18};   // Isle's size spring
const SLOW = {stiffness: 60, damping: 11};             // the tendrils lag behind
export const NOTCH = {width: 128, height: 28};          // Isle's closed island (CSS px)

export class Spring {
    constructor(value = 0, config = ISLAND) {
        this.value = this.target = value;
        this.speed = 0;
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

const Goo = shaderEffect('Goo', {frame: 2, origin: 2, notch: 4, body: 4, goo: 4, look: 4}, `
    vec2 p = ${effectPoint('frame')} + origin;
    float s = goo.w;
    // the notch, reaching up past the screen so only its round bottom shows, melting into the top edge
    float d = box(p, vec4(notch.x, notch.y - 90.0 * s, notch.z, notch.w), look.y);
    d = smin(d, p.y - notch.y + 2.0, 8.0 * s);
    if (body.z > body.x) {
        float db = box(p, body, look.z);
        // a living edge: it ripples slowly, never quite still
        db += (sin(p.x * 0.021 / s + goo.z * 1.3) * sin(p.y * 0.017 / s - goo.z * 0.9) +
            0.6 * sin((p.x + p.y) * 0.011 / s + goo.z * 0.7)) * look.x * s;
        vec2 a = vec2((notch.x + notch.z) * 0.5, notch.w - 6.0 * s);
        vec2 b = vec2(clamp(a.x, body.x + 50.0 * s, body.z - 50.0 * s), body.y + 10.0 * s);
        if (goo.y > 0.01 && b.y > a.y + 1.0) {
            float spread = min(70.0 * s, (body.z - body.x) * 0.3);
            for (int i = 0; i < 5; i++) {
                float f = float(i) - 2.0;
                float thick = (11.0 - abs(f) * 2.8) * s * (0.4 + 0.6 * goo.y);
                db = smin(db, strand(p, a + vec2(f * 10.0 * s, 0.0), b + vec2(f * spread * 0.5, 0.0),
                    thick, f * 1.9, s, goo.y), 11.0 * s);
            }
        }
        d = smin(d, db, goo.x);
    }
    float fill = clamp(0.5 - d, 0.0, 1.0);
    // Isle's hairline, and a faint ice-blue sheen just inside the edge
    float rim = fill - clamp(0.5 - (d + 1.2 * s), 0.0, 1.0);
    float sheen = (1.0 - smoothstep(0.0, 26.0 * s, -d)) * fill * look.w;
    cogl_color_out = vec4(vec3(0.08) * rim + vec3(0.56, 0.85, 0.95) * sheen, fill);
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
    // a strand hanging from a down to b: thick at both ends, pinched and writhing in the middle
    float strand(vec2 p, vec2 a, vec2 b, float r, float phase, float s, float life) {
        float t = clamp((p.y - a.y) / (b.y - a.y), 0.0, 1.0);
        float ease = t * t * (3.0 - 2.0 * t);
        float wobble = (sin(t * 6.0 + phase * 2.6 + goo.z * 2.0) + 0.5 * sin(t * 13.0 - goo.z * 3.1 + phase)) *
            sin(t * 3.14159) * (7.0 + 14.0 * life) * s;
        float x = mix(a.x, b.x, ease) + wobble;
        float radius = r * (0.28 + 0.72 * pow(abs(2.0 * t - 1.0), 1.5));
        return max(abs(p.x - x) - radius, max(a.y - p.y, p.y - b.y));
    }
`);

/** The shape on `monitor`. Put `canvas` where it should draw; follow its parts with `onFrame`. */
export class Scene {
    constructor(monitor, scale) {
        this.monitor = monitor;
        this.scale = scale;
        this.canvas = new St.Widget({reactive: false, style: 'background-color: black;'});
        this._effect = new Goo();
        this.canvas.add_effect(this._effect);
        this._notch = [new Spring(NOTCH.width * scale), new Spring(NOTCH.height * scale)];
        this._radius = new Spring(14 * scale);
        this._body = [0, 1, 2, 3].map(() => new Spring());
        this._life = new Spring(0, SLOW);
        this._hasBody = false;
        this._time = 0;
        this._calmFor = 0;
        this._frames = [];
        this.destroyed = false;
        // driven by the stage's own clock: an actor not yet placed gets no frames, and would never be placed
        this._timeline = new Clutter.Timeline({actor: global.stage, duration: 1000, repeat_count: -1});
        this._timeline.connect('new-frame', () => this._frame());
        this.canvas.connect('destroy', () => {
            this.destroyed = true;
            this._timeline.stop();
        });
        // a timeline only runs on an actor that is on the stage: start once it is shown
        const start = () => {
            if (this.canvas.mapped && !this._timeline.is_playing()) {
                this._last = GLib.get_monotonic_time();
                this._timeline.start();
            }
        };
        this.canvas.set_position(0, 0);
        this.canvas.set_size(1, 1);
        this.canvas.connect('notify::mapped', start);
        GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
            if (!this.destroyed)
                start();
            return GLib.SOURCE_REMOVE;
        });
    }

    onFrame(callback) {
        this._frames.push(callback);
    }

    /** The notch's size in CSS px; `instant` jumps there. */
    setNotch(width, height, instant = false) {
        const s = this.scale;
        for (const [spring, value] of [[this._notch[0], width * s], [this._notch[1], height * s]]) {
            if (instant)
                spring.reset(value);
            else
                spring.target = value;
        }
        this._radius.target = Math.min(height / 2, height > 60 ? 34 : 14) * s;
    }

    /** Hangs a body over `rect` ([x1, y1, x2, y2] on the stage), poured from the notch, or from `from` if given;
     * null swallows it back into the notch. */
    setBody(rect, from = null) {
        if (rect) {
            if (!this._hasBody || from) {
                const start = from ?? this._underNotch(0.3);
                this._body.forEach((spring, i) => spring.reset(start[i]));
                this._life.reset(1);
            }
            this._body.forEach((spring, i) => (spring.target = rect[i]));
            this._life.target = 0.5;   // never quite still while it holds something
            this._hasBody = true;
            this._closing = false;
        } else if (this._hasBody && !this._closing) {
            const end = this._underNotch(0.2);
            this._body.forEach((spring, i) => (spring.target = end[i]));
            this._life.target = 0;
            this._closing = true;
        }
    }

    /** Flinches: a sudden pull up and in, and the springs bring it back. `power` 0 to 1. */
    recoil(power) {
        const s = this.scale * power;
        [420, -520, -420, -760].forEach((speed, i) => (this._body[i].speed += speed * s));
        this._notch[0].speed -= 620 * s;
        this._notch[1].speed -= 380 * s;
        this._life.speed += 3 * power;
    }

    get bodyRect() {
        return this._hasBody ? this._body.map(spring => spring.target) : null;
    }

    notchRect() {
        const [w, h] = this._notch.map(spring => spring.value);
        const mid = this.monitor.x + this.monitor.width / 2;
        return [mid - w / 2, this.monitor.y, mid + w / 2, this.monitor.y + h];
    }

    _underNotch(share) {
        const [x1, , x2, bottom] = this.notchRect();
        const mid = (x1 + x2) / 2, half = (x2 - x1) * share;
        return [mid - half, bottom - 14 * this.scale, mid + half, bottom - 2 * this.scale];
    }

    _frame() {
        if (this.destroyed)
            return;
        const now = GLib.get_monotonic_time();
        const dt = Math.max(0, (now - this._last) / 1e6);
        this._last = now;
        let moving = false;
        for (const spring of [...this._notch, this._radius, ...this._body, this._life])
            moving = !spring.step(dt * (this.hurry ?? 1)) || moving;
        // at rest it only breathes: fewer frames, slower still after a while
        this._calmFor = moving ? 0 : this._calmFor + dt;
        this._time += dt;
        const every = moving ? 0 : this._calmFor > 30 ? 0.12 : 0.05;
        if ((now - (this._drawn ?? 0)) / 1e6 < every)
            return;
        this._drawn = now;
        if (this._closing) {
            const [x1, y1, x2, y2] = this._body.map(spring => spring.value);
            if (y2 - y1 < 16 * this.scale || x2 - x1 < 16 * this.scale) {
                this._hasBody = false;
                this._closing = false;
            }
        }
        this._draw();
        for (const callback of this._frames)
            callback(this);
    }

    _draw() {
        const s = this.scale, m = this.monitor;
        const notch = this.notchRect();
        const body = this._hasBody ? this._body.map(spring => spring.value) : null;
        const pad = 60 * s;
        const x1 = Math.max(m.x, Math.floor(Math.min(notch[0], body?.[0] ?? Infinity) - pad));
        const x2 = Math.min(m.x + m.width, Math.ceil(Math.max(notch[2], body?.[2] ?? -Infinity) + pad));
        const y2 = Math.min(m.y + m.height, Math.ceil(Math.max(notch[3], body?.[3] ?? -Infinity) + pad));
        // the canvas sits in whatever parent it was given: place it there in stage terms
        const parent = this.canvas.get_parent();
        const [px, py] = parent ? parent.get_transformed_position() : [0, 0];
        this.canvas.set_position(x1 - (px || 0), m.y - (py || 0));
        this.canvas.set_size(Math.max(1, x2 - x1), Math.max(1, y2 - m.y));
        const speed = this._body.reduce((sum, spring) => sum + Math.abs(spring.speed), 0);
        this._effect.setUniforms({
            frame: [Math.max(1, x2 - x1), Math.max(1, y2 - m.y)],
            origin: [x1, m.y],
            notch,
            body: body ?? [0, 0, 0, 0],
            goo: [Math.min(60, 22 + speed * 0.012) * s, this._life.value, this._time, s],
            look: [3.2, this._radius.value, 40 * s, 0.07],
        });
        this.canvas.queue_redraw();
    }

    destroy() {
        if (!this.destroyed)
            this.canvas.destroy();
    }
}
