// The goo every part draws with: Isle's springs, and one shader for a body growing out of what opened it, joined to
// it by wobbling strands. Same shapes and hairline as blobbar, so the two read as one creature.
import {shaderEffect, effectPoint} from './shader.js';

export const ISLAND = {stiffness: 155, damping: 18};   // Isle's size spring: a little overshoot
export const GENTLE = {stiffness: 155, damping: 25};   // Isle's radius spring: none
export const SLOW = {stiffness: 60, damping: 11};      // the strands: lazier, so they lag and stretch
export const LIFE = {...SLOW, eps: 0.01};              // the strands' life, 0 to 1: settles when they are thinner than a hair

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

    // close enough to stop: a quarter pixel for sizes; springs on a 0-1 scale say how fine they need to be
    get settled() {
        const eps = this.config.eps ?? 0.25;
        return Math.abs(this.value - this.target) < eps && Math.abs(this.speed) < eps * 8;
    }

    step(dt) {
        for (let left = Math.min(dt, 0.1); left > 0 && !this.settled; left -= 1 / 240) {
            const h = Math.min(left, 1 / 240);
            const {stiffness, damping} = this.config;
            this.speed += (-stiffness * (this.value - this.target) - damping * this.speed) * h;
            this.value += this.speed * h;
        }
        if (this.settled) {
            this.value = this.target;
            this.speed = 0;
        }
        return this.settled;
    }
}

// body: the menu's box; bud: what opened it; neck: the waist joining the two; root: the button's flat edge;
// edge: the button's edge, which the goo never crosses; look.w: ripple (0 = still); quiet: where other goo already is (no hairline drawn there, so the
// two shapes join without a seam); look: corner radius, strand count side (+1 down, -1 up, 0 none), melt, unused;
// goo: melt radius, strand life, time, scale
export const Goo = shaderEffect('Goo', {frame: 2, body: 4, bud: 4, neck: 4, root: 4, edge: 2, quiet: 4, look: 4, goo: 4}, `
    vec2 p = ${effectPoint('frame')};
    float s = goo.w;
    float d = 1e5;
    if (body.z > body.x) d = box(p, body, look.x);
    if (bud.z > bud.x) d = smin(d, box(p, bud, (bud.w - bud.y) * 0.5), look.z);
    // the waist that keeps the body hanging from what opened it
    if (neck.z > neck.x) d = smin(d, column(p, neck), look.z);
    // the flat underside of the button the goo leaves from: melting into it gives Isle's curved shoulders
    if (root.z > root.x) d = smin(d, box(p, root, (root.w - root.y) * 0.5), look.z);
    if (look.y != 0.0 && goo.y > 0.001 && body.z > body.x && neck.z > neck.x) {
        vec2 a = vec2((neck.x + neck.z) * 0.5, look.y > 0.0 ? neck.y : neck.w);
        vec2 b = vec2(clamp(a.x, body.x + 30.0 * s, body.z - 30.0 * s), look.y > 0.0 ? body.y + 6.0 * s : body.w - 6.0 * s);
        if ((b.y - a.y) * look.y > 1.0) {
            for (int i = 0; i < 3; i++) {
                float f = float(i) - 1.0;
                d = smin(d, strand(p, a + vec2(f * 8.0 * s, 0.0), b + vec2(f * 34.0 * s, 0.0),
                    (11.0 - abs(f) * 3.0) * s * min(1.0, goo.y * 1.6), f * 2.3, s, goo.y), goo.x);
            }
        }
    }
    // while it moves the skin ripples a little; settled, it is still
    d += (sin(p.x * 0.045 / s + goo.z * 3.1) + sin(p.y * 0.05 / s - goo.z * 2.3)) * 1.6 * s * look.w;
    float fill = clamp(0.5 - d, 0.0, 1.0);
    // Isle's hairline, except where this body joins goo that is already there
    float rim = fill - clamp(0.5 - (d + 1.2 * s), 0.0, 1.0);
    // never over the button it comes out of: cut along the button's edge (edge.y: +1 keep below, -1 keep above)
    if (edge.y != 0.0) {
        float keep = clamp((p.y - edge.x) * edge.y + 0.5, 0.0, 1.0);
        fill *= keep;
        rim *= keep;
    }
    if (quiet.z > quiet.x && box(p, quiet, (quiet.w - quiet.y) * 0.5) < 0.0) rim = 0.0;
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
    // the neck: full width where it joins at either end, pinched in the middle, so a long hang reads as stretched goo
    // rather than a pole (a short neck is mostly ends, and hardly changes)
    float column(vec2 p, vec4 r) {
        float len = max(r.w - r.y, 1.0);
        float t = clamp((p.y - r.y) / len, 0.0, 1.0);
        float hw = (r.z - r.x) * 0.5 * (0.32 + 0.68 * pow(abs(2.0 * t - 1.0), 1.6));
        float dx = abs(p.x - (r.x + r.z) * 0.5) - hw;
        float dy = max(r.y - p.y, p.y - r.w);
        return max(dx, dy);
    }
    // a strand from a to b (either way up): thick at both ends, pinched and wobbling in the middle
    float strand(vec2 p, vec2 a, vec2 b, float r, float phase, float s, float life) {
        float t = clamp((p.y - a.y) / (b.y - a.y), 0.0, 1.0);
        float ease = t * t * (3.0 - 2.0 * t);
        float wobble = (sin(t * 6.0 + phase * 2.6 + goo.z * 2.4) + 0.5 * sin(t * 13.0 - goo.z * 3.7 + phase)) * sin(t * 3.14159) * (5.0 + 10.0 * life) * s;
        float x = mix(a.x, b.x, ease) + wobble;
        float radius = r * (0.3 + 0.7 * pow(abs(2.0 * t - 1.0), 1.5));
        float dx = abs(p.x - x) - radius;
        float dy = max(min(a.y, b.y) - p.y, p.y - max(a.y, b.y));
        return max(dx, dy);
    }
`);

// Windows: a sheet with a hole in it. On close the hole seals first, then the
// whole sheet rounds off and sinks. On open the hole grows right through the lip.
export const Rim = shaderEffect('Rim', {frame: 2, bounds: 4, pulse: 4, film: 2}, `
    vec2 p = ${effectPoint('frame')};
    float t = pulse.x;
    bool closing = pulse.y > 0.5;
    float s = pulse.z;
    float sink = smoothstep(0.0, 1.0, film.y);
    float lip = closing ? smoothstep(0.0, 0.16, t) * (1.0 - sink) : pulse.w;
    vec2 h = (bounds.zw - bounds.xy) * 0.5;
    vec2 v = p - (bounds.xy + h);
    v.y -= h.y * 0.72 * sink;
    // The sides give first, leaving a round drop near the bottom.
    vec2 sizeNow = mix(h, vec2(min(h.x, h.y)), sink) * (1.0 - sink);
    vec2 u = v / max(sizeNow, vec2(1.0));
    float r = mix(11.0 * s, min(sizeNow.x, sizeNow.y), sink);
    float wave = sin(v.x / s * 0.055 + t * 11.0) + sin(v.y / s * 0.043 - t * 9.0);
    float x = u.x + 0.035 * sin(t * 12.0);
    float drops = bead(x + 0.62, 0.08) + 0.58 * bead(x + 0.13, 0.14)
        + 0.85 * bead(x - 0.47, 0.065);
    float drip = drops * smoothstep(0.35, 0.95, u.y);
    float outer = closing ? 5.0 + 2.2 * wave + 7.0 * drip : 8.0 + 2.5 * wave + 19.0 * drip;
    float dist = skin(v, sizeNow, r) - outer * s * lip;

    if (film.x > 0.0) {
        float a = film.x;
        float depth = closing ? 0.0 : 16.0 * s * lip;
        vec2 opening = (h - min(h * 0.4, vec2(depth))) * a;
        float roundness = mix(min(opening.x, opening.y), 11.0 * s, a);
        float front = skin(v, opening, roundness);
        float down = drops * smoothstep(0.25, 0.85, -u.y / max(a, 0.01));
        float motion = closing ? 4.0 * a * (1.0 - a) : lip;
        motion = min(motion, 0.4 * min(opening.x, opening.y) / (36.0 * s));
        front += (5.0 * wave + 26.0 * down) * s * motion;
        dist = max(dist, -front);
    }
    float fill = clamp(0.5 - dist, 0.0, 1.0);
    float line = fill - clamp(0.5 - dist - 1.2 * s, 0.0, 1.0);
    float coverage = closing ? smoothstep(0.0, 0.025, t) : 1.0;
    coverage *= 1.0 - smoothstep(0.93, 1.0, t);
    cogl_color_out = vec4(vec3(0.08 * line), fill) * coverage;
`, `
    float skin(vec2 v, vec2 extent, float radius) {
        float r = min(radius, min(extent.x, extent.y));
        vec2 q = abs(v) - extent + r;
        return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
    }
    float bead(float x, float w) {
        return 1.0 / (1.0 + x * x / (w * w));
    }
`);
