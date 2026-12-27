// How the goo of Venom's top bar is drawn (bar.js tells where it is): the height picture that Look lights.
import {shaderEffect} from '../shader.js';
import {ARMS, DRIPS, MOST} from './bar.js';
import {FLESH, LAID, strands} from './flesh.js';
import {POINT, never} from './look.js';

// state: how many bodies, how many strands, the seed, how high the bar is. size: the monitor's.
// bodies: the pills; moods: corners, how wet, how much of a root to the edge, how far it melts into the ones before.
// sinews: from, to, how much of them, how high the pills start.
// skins: what tears between island and halves: from, to, how closed, how thin in the middle. drips: where, how long, how thick.
// slab: half its width, how low it hangs, how dry, how much it creeps. rind: how far its veins and its mass have come from the
// middle of the top, how dry, how much larger than the monitor it was made for. finger: where, how far, a push. wave: a push that runs.
export const Rind = shaderEffect('VenomRind', {frame: 2, place: 4, state: 4, size: 2, bodies: [4, MOST], moods: [4, MOST], skins: [4, 2], sinews: [4, MOST],
    drips: [4, DRIPS], slab: 4, rind: 4, finger: 3, wave: 3, ends: [4, ARMS], ways: [4, ARMS]}, `
    vec2 p = ${POINT};
    vec3 goo = bar(p);
    vec2 thread = max(threads(p, state.y), dripping(p));${LAID}`, `${FLESH}${strands(ARMS)}
    vec2 dripping(vec2 p) {
        vec2 all = vec2(0.0);
        for (int i = 0; i < ${DRIPS}; i++) {
            vec4 d = drips[i];
            float v = p.y - d.y, end = d.z + d.w - v, off = abs(p.x - d.x);
            if (d.w <= 0.0 || v < 0.0 || end < 0.0 || off > d.w * 3.0)
                continue;
            float up = v - d.z + d.w * 0.35, bead = v > d.z - d.w * 1.6 ? sqrt(max(0.0, d.w * d.w * 1.2 - up * up)) : 0.0;
            all = max(all, thread(off, min(end * 2.0, max(bead, end > d.w ? d.w * (0.4 + 2.0 * exp(-v / 6.0)) : 0.0))));
        }
        return all;
    }
    // near its edge it never dries, and is smooth there
    vec3 rimmed(vec2 along, float closed, float wet, float inside, vec2 cell) {
        float edge = max(inside, 0.0);
        vec3 g = skin(along, closed, wet, inside, cell, state.z);
        return vec3(g.x + 11.0 * (1.0 - exp(-edge / 6.0)) * g.y, g.y, max(g.z, 0.92 * exp(-edge / 2.6) * g.y));
    }
    float bump(float x, float wide) {
        return exp(-x * x / (wide * wide));
    }
    vec3 bar(vec2 p) {
        float inside = -1000.0, wet = 0.0, seed = state.z, x = p.x - size.x * 0.5;
        int n = int(state.x + 0.5);
        if (p.y < state.w + 30.0) {
            for (int i = 0; i < ${MOST}; i++) {
                if (i >= n)
                    break;
                vec4 b = bodies[i], m = moods[i];
                if (p.x < b.x - 40.0 || p.x > b.x + b.z + 40.0)
                    continue;
                float e = -box(p, b, m.x);
                if (m.z > 0.0)
                    e = smax(e, -box(p, vec4(b.x + b.z * (0.5 - 0.26 * m.z), -9.0, b.z * 0.52 * m.z, 15.0), min(5.0, b.z * 0.26 * m.z)), 13.0);
                e += (0.8 + 3.4 * m.y) * (vn(p / 19.0 + seed + float(i) * 3.0) - 0.45);
                wet = mix(wet, m.y, smoothstep(-8.0, 8.0, e - inside));
                inside = smax(inside, e, max(m.w, 0.01));
            }
        }
        if (sinews[0].z > 0.0 && p.y < state.w + 12.0) {
            for (int i = 0; i < ${MOST}; i++) {
                vec4 s = sinews[i];
                if (s.z <= 0.0)
                    break;
                if (p.x < s.x || p.x > s.y)
                    continue;
                float held = min(p.x - s.x, s.y - p.x), wide = 0.42 + 0.58 * exp(-held / 4.0);
                float e = max(3.4 * wide - abs(p.y - s.w - 9.0), 2.5 * wide - abs(p.y - s.w - 18.5)) - 2.0 * (1.0 - s.z);
                wet = mix(wet, 0.0, smoothstep(-5.0, 5.0, e - inside));
                inside = smax(inside, e, 6.0);
            }
        }
        bool flat_ = slab.x > 1.0;
        if (flat_) {
            float creep = 46.0 * (vn(vec2(p.y / 12.0, seed + sign(x) * 5.0)) - 0.6) * slab.w * smoothstep(40.0, 120.0, slab.x), u = clamp(abs(x) / slab.x, 0.0, 1.0);
            float hang = state.w + slab.y * (0.55 + 0.75 * vn(vec2(p.x / 74.0, seed + 2.0))) * (1.0 - pow(u, 4.0) * 0.7)
                + 2.4 * (vn(vec2(p.x / 43.0, seed + 9.0)) - 0.5) + (finger.y + finger.z) * 9.0 * bump(p.x - finger.x, 36.0);
            float e = -box(p, vec4(size.x * 0.5 - slab.x - creep, -40.0, 2.0 * (slab.x + creep), 40.0 + hang), 17.0);
            float dry = smoothstep(-0.12, 0.12, slab.z - u + 0.22 * (vn(p / vec2(38.0, 16.0) + seed) - 0.5));
            wet = mix(wet, 1.0 - dry, smoothstep(-5.0, 5.0, e - inside));
            inside = smax(inside, e, 7.0);
        }
        vec3 g = rimmed(flat_ ? vec2(p.x * 0.55 + p.y * 0.35, p.y * 2.2) : vec2(p.y * 1.3 + 40.0, p.x), 1.0, wet, inside, vec2(48.0, 150.0));
        for (int i = 0; i < 2; i++) {
            vec4 s = skins[i];
            float l = s.y - s.x;
            if (s.z <= 0.0 || l <= 4.0 || p.x < s.x - 8.0 || p.x > s.y + 8.0)
                continue;
            float u = clamp((p.x - s.x) / l, 0.0, 1.0), sag = 4.0 * u * (1.0 - u);
            float top = -4.0 + sag * s.w * 6.0, low = 30.0 - sag * s.w * 19.0 + 7.0 * (vn(vec2(p.x / 46.0, seed)) - 0.5);
            g = max(g, skin(vec2(p.y * 1.25, p.x + 9.0 * vn(p / 30.0)), s.z * (0.75 + 0.5 * vn(vec2(p.x / 70.0, seed + 4.0))), 1.0,
                min(min(p.y - top, low - p.y), min(p.x - s.x + 6.0, s.y - p.x + 6.0)), vec2(15.0, 74.0), seed));
        }
        if (rind.x > 0.0) {
            float side = min(p.x, size.x - p.x), along = p.y < side ? abs(x) : size.x * 0.5 + p.y, near = min(side, p.y);
            float fat = smoothstep(0.0, 1.0, (rind.y - along) / 260.0), thin = mix(3.0, 5.0, fat) + 3.0 * (vn(vec2(p.y / 60.0, seed)) - 0.3);
            float down = state.w * mix(0.5, 1.0, fat) + (finger.y * 7.0 + finger.z * 6.0) * bump(p.x - finger.x, 34.0)
                + wave.y * bump(abs(p.x - wave.x) - wave.z, 30.0) + 2.2 * (vn(vec2(p.x / 52.0, seed + 5.0)) - 0.5) - p.y;
            float e = smax(down, thin - side, 34.0), ahead = (rind.x - along) / 300.0;
            float closed = ahead * 0.62 + 0.25 * (vn(vec2(along / 44.0, near / 9.0) + seed) - 0.5) + fat * 1.2;
            float dry = smoothstep(-0.1, 0.1, rind.z - 0.1 - along / 2100.0 / rind.w + 0.08 * (vn(p / 26.0) - 0.5));
            vec3 r = rimmed(vec2(near * 1.1, along), clamp(closed, 0.0, 1.0), 1.0 - dry, e, vec2(17.0, 96.0));
            g = dry > 0.5 && r.y > 0.99 ? r : max(g, r);
        }
        return g;
    }
`, never);
