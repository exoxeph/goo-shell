// How the goo of Venom's Alt+Tab is drawn (grab.js tells where it is): the height picture that Look lights.
import {shaderEffect} from '../shader.js';
import {FLESH, LAID, strands} from './flesh.js';
import {POINT, never} from './look.js';
import {ARMS, MOST} from './grab.js';

// holds: the windows; grips: how firmly each is held, and how much it is the chosen one. lump: its middle, how far it has
// spread, the seed. state: how many windows, how wet all of it is, how many strands.
export const Grasp = shaderEffect('VenomGrasp', {frame: 2, place: 4, holds: [4, MOST], grips: [2, MOST], lump: 4, state: 3,
    ends: [4, ARMS], ways: [4, ARMS]}, `
    vec2 p = ${POINT};
    vec3 goo = grasp(p);
    vec2 thread = threads(p, state.z);${LAID}`, `${FLESH}${strands(ARMS)}
    vec3 grasp(vec2 p) {
        if (lump.z <= 0.12)
            return vec3(0.0);
        vec2 c = p - lump.xy;
        float body = 58.0 * lump.z - length(c), lip = 10000.0, rim = 0.0;
        int n = int(state.x + 0.5);
        for (int i = 0; i < ${MOST}; i++) {
            if (i >= n)
                break;
            if (grips[i].x <= 0.0)
                continue;
            float e = box(p, holds[i], 9.0);
            body = smax(body, (15.0 + 17.0 * grips[i].y) * grips[i].x - e, 34.0);
            lip = min(lip, e);
            rim = max(rim, grips[i].y * (1.0 - clamp(abs(e) / 60.0, 0.0, 1.0)));
        }
        if (body < -8.0)
            return vec3(0.0);
        body -= (vn(p / 70.0 + lump.w) - 0.5) * 9.0;
        float hole = lip + 2.0 - 3.0 * vn(p / 48.0 + lump.w) * lump.z;      // it laps a little over their edges
        float wet = max(state.y, 0.12 + 0.88 * smoothstep(0.35, 0.8, rim));
        vec3 goo = skin(vec2(atan(c.y, c.x * 0.6) * 260.0, length(c)), 1.0, wet, min(body, hole), vec2(52.0, 100.0), lump.w);
        goo.x += (10.0 * exp(-max(hole, 0.0) / 9.0) + 34.0 * smoothstep(0.35, 0.9, rim) * exp(-abs(hole - 13.0) / 12.0)) * goo.y;
        return goo;
    }
`, never);
