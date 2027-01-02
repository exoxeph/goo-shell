// SPDX-License-Identifier: GPL-3.0-or-later
// How previews that are pulled out whole are drawn (pulled.js tells how far they are): the height picture that is lit.
import {shaderEffect} from '../shader.js';
import {FLESH, LAID, strands} from './flesh.js';
import {POINT, never} from './look.js';
import {TIES} from './pulled.js';

export const MOST = 2 * TIES;

// panel: where it is; root: where the app's middle is below it, how torn it is towards the far side, how far that is; state: how far it is
// dry, the seed, where the taskbar begins, on which it lies nowhere; round: its corners. The strands in it fan out from the app
export const Haul = shaderEffect('VenomHaul', {frame: 2, place: 4, panel: 4, root: 3, state: 3, round: 1, count: 1, ends: [4, MOST], ways: [4, MOST]}, `
    vec2 p = ${POINT}, thread = threads(p, count);
    vec3 goo = haul(p);
    float free = clamp((state.z - p.y) * place.w + 0.5, 0.0, 1.0);
    goo *= free;
    thread *= free;${LAID}`, `${FLESH}${strands(MOST)}
    vec3 haul(vec2 p) {
        float inside = -box(p, panel, min(round, min(panel.z, panel.w) * 0.5));
        if (inside < -2.0)
            return vec3(0.0);
        float seed = state.y, up = panel.w - p.y, x = p.x - root.x, angle = atan(x * 1.25, up + 40.0), far = length(vec2(x, up + 40.0));
        float across = angle * 8.0 + 1.1 * vn(vec2(angle * 3.0 + seed, far / 70.0));
        float wet = 1.0 - smoothstep(0.0, 0.26, state.x * 1.4 - far / root.z * 0.62 - vn(p / 40.0 + seed) * 0.34 - 0.10 * vn(vec2(across * 2.0, far / 30.0)));
        inside -= root.y * (0.35 + 1.1 * vn(vec2(across * 1.7 + seed, seed))) * smoothstep(0.25, 0.9, up / panel.w);
        float cover = clamp(inside * place.w + 0.5, 0.0, 1.0), cord = fbm(vec2(across * 2.1, far / 110.0 + seed)), fine = vn(vec2(across * 8.0, far / 45.0));
        return vec3(((1.0 - exp(-max(inside, 0.0) / 6.0)) * 10.0 + cord * 30.0 + fine * 3.0) * (0.1 + 0.9 * wet), 1.0, wet) * cover;
    }
`, never);
