// The goo every part draws with: Isle's springs, and one shader for a body growing out of what opened it, joined to
// it by wobbling strands. Same shapes and hairline as blobbar, so the two read as one creature.
import {shaderEffect, effectPoint} from './shader.js';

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
