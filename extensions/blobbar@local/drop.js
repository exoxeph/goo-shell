// SPDX-License-Identifier: GPL-3.0-or-later
// A drop of the taskbar's goo that carries an app's picture: how it moves (Drop) and how the shader draws it.
import {GENTLE, ISLAND, Spring} from './spring.js';

export const SLOTS = 6;     // drops the shader draws at once; one more app just appears
export const FINE = {...GENTLE, eps: 0.004};
const UP = 1300;            // CSS px/s at full strength: throws a new drop clear of the bar
const HOP = 330;            // the small lift before an icon is pulled under
const PULSE = 520;

export const cut = v => Math.max(0, Math.min(1, v));
export const ease = t => (t = cut(t), t * t * (3 - 2 * t));

/** GLSL for `SLOTS` drops, and where to put it in the taskbar's shader. */
export const dropUniforms = {zone: 4, ...Object.fromEntries([...Array(SLOTS).keys()].map(i => [`drop${i}`, 4]))};
export const dropCode = `
    // nothing of this is worked out away from the drops
    if (p.x > zone.x && p.x < zone.z && p.y > zone.y && p.y < zone.w) {
        ${[...Array(SLOTS).keys()].map(i => `if (drop${i}.z > 0.0) d = bud(d, p, drop${i}, p0.y, s);`).join('\n        ')}
    }
`;
export const dropFunctions = `
    // a drop (centre, radius) on a neck q.w wide from the bar's upper edge; the neck thins to nothing and it is free
    float bud(float d, vec2 p, vec4 q, float top, float s) {
        if (abs(p.x - q.x) > q.z + 30.0 * s) return d;
        float b = length(p - q.xy) - q.z;
        float foot = top + 8.0 * s;
        if (q.w > 0.01 && q.y < foot) {
            float grown = smoothstep(0.0, 16.0 * s, foot - q.y);
            float t = clamp((foot - p.y) / (foot - q.y), 0.0, 1.0);
            float w = q.w * grown * (0.35 + 0.65 * pow(abs(2.0 * t - 1.0), 1.6));
            float c = length(p - vec2(q.x, mix(foot, q.y, t))) - w;
            b = smin(b, c, 9.0 * s * min(1.0, q.w / (3.0 * s)) * grown);
        }
        return smin(d, b, 12.0 * s * min(1.0, q.z / (12.0 * s)));
    }
`;

export class Drop {
    /** `kind`: open, close or pulse. `at`: where it is; `slot`: where it belongs (both centres on screen). */
    constructor(kind, at, slot, power, s) {
        const go = 0.55 + 0.45 * power;
        Object.assign(this, {kind, slot, s, t: 0, neck: kind === 'open' ? 1 : 0, under: 0});
        this.x = new Spring(at[0], ISLAND);
        this.y = new Spring(at[1], ISLAND);
        this.x.target = slot[0];
        this.y.target = slot[1];
        this.y.speed = -{open: UP, close: HOP, pulse: PULSE}[kind] * go * s;
        this.r = new Spring((kind === 'open' ? 9 : 16) * s, kind === 'open' ? ISLAND : GENTLE);
        this.r.target = (kind === 'open' ? 18 : 16) * s;
        this.size = new Spring(kind === 'open' ? 0.3 : 1, FINE);
        this.size.target = kind === 'open' ? 0.82 : 1;
    }

    get up() {
        return this.slot[1] - this.y.value;
    }

    step(dt) {
        const {s} = this;
        this.t += dt;
        for (const spring of [this.x, this.y, this.r, this.size])
            spring.step(dt);
        if (this.kind === 'close') {
            this.under = ease((this.t - 0.07) / 0.17);
            if (this.t > 0.07) {
                this.y.target = this.slot[1] + 9 * s;
                this.size.target = 0.45;
            }
            if (this.t > 0.1)
                this.r.target = 0;
            this.done = this.under >= 1 && this.r.value < 7 * s;   // by now wholly inside the bar
            return;
        }
        this.neck = Math.min(this.neck, 1 - cut((this.up / s - 16) / 27));
        // home again: the drop melts into the bar and leaves the icon standing
        if (this.y.speed > 0 && this.up < 10 * s) {
            this.landed = true;
            this.r.target = 0;
            this.r.config = GENTLE;
            this.size.target = 1;
        }
        this.done = this.landed && this.r.value < 4 * s && this.size.settled && this.y.settled && this.x.settled;
    }
}
