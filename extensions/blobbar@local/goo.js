// SPDX-License-Identifier: GPL-3.0-or-later
// The taskbar's goo: both groups' bodies, the swell under the mouse, the previews on their tendrils, and the drops (drop.js).
import {dropCode, dropFunctions, dropUniforms} from './drop.js';
import {effectPoint, shaderEffect, shapes} from './shader.js';

export const Goo = shaderEffect('Goo', {frame: 2, melt: 1, p0: 4, p1: 4, bump: 4, prev: 4, anchor: 4, goo: 4, ink: 4, line: 4, round: 2, glass: 1, ...dropUniforms}, `
    vec2 p = ${effectPoint('frame')};
    float s = goo.w;
    float d = 1e5;
    if (p0.z > p0.x) d = min(d, box(p, p0, round.x));
    if (p1.z > p1.x) d = smin(d, box(p, p1, round.x), melt);
    // the swell under the mouse, melted into its pill
    if (bump.z > 0.3) {
        float bw = (bump.y - bump.x) * 0.5;
        d = smin(d, box(p, vec4(bump.x, bump.w - bump.z, bump.y, min(bump.w + bw, p0.w)), min(bw, round.x)), 9.0 * s);
    }
    if (prev.z > prev.x) {
        float dp = box(p, prev, round.y);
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
    vec4 body = ink;
    // the canvas shows the wallpaper's glass: the bar is made of that, but not what rises over windows
    if (glass > 0.0) body = mix(ink, vec4(cogl_color_out.rgb, 1.0), smoothstep(glass - 18.0 * s, glass - 8.0 * s, p.y));
    cogl_color_out = body * fill + (line + body * (1.0 - line.a) - body) * rim;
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
