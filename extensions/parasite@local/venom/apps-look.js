// How the goo of Venom's app windows is drawn (apps.js tells how far it is): the height picture that Look lights, and what
// shows of the window, which is where it has dried.
import {shaderEffect} from '../shader.js';
import {FLESH, LAID, BOX, strands} from './flesh.js';
import {NOISE, POINT, f, never} from './look.js';
import {SWAY, THREADS, WET} from './apps.js';

export const ROUND = 12;        // a window's corners

// pane: the window's width and height; run: how far the front is, where it starts, how far it is to the far side, how many
// threads; shape: its corners, the seed, how
// wide the wet band is. way: how far along its way each place of the window is: 0 there the goo arrives, 1 closed, 2 dry.
const SHARED = {frame: 2, place: 4, pane: 2, run: 4, shape: 3};
// Whoever asks says from when on it is all the same to it.
const WAY = `
    vec3 way(vec2 p, float soon) {
        vec2 q = vec2((p.x - run.y) / run.z, (pane.y - p.y) / pane.y);
        float rho = length(q), plain = (run.x - rho * 0.8) / shape.z, most = ${f(SWAY)} / shape.z;
        if (plain < -most || plain > soon + most)       // nothing yet, or long dry: no need to know it exactly
            return vec3(plain, 0.0, rho);
        float ang = atan(q.x, q.y + 0.06);
        float a = rho * 0.8 + ((vn(vec2(ang * 1.6 + shape.y, shape.y)) - 0.5) * 0.24 + (vn(vec2(ang * 5.0 + shape.y, rho)) - 0.5) * 0.05) * smoothstep(0.0, 0.5, rho);
        return vec3((run.x - a) / shape.z, ang, rho);
    }
    float inside(vec2 p) { return -box(p, vec4(-pane.x * 0.5, 0.0, pane), shape.x); }
`;

export const Climb = shaderEffect('VenomClimb', {...SHARED, ends: [4, THREADS], ways: [4, THREADS]}, `
    vec2 p = ${POINT};
    vec3 goo = climb(p);
    vec2 thread = threads(p, run.w);${LAID}`, `${FLESH}${strands(THREADS)}${WAY}
    vec3 climb(vec2 p) {
        float e = inside(p);
        if (e < -2.0)
            return vec3(0.0);
        vec3 at = way(p, ${f(WET)});
        float f = at.x, ragged = (1.0 - smoothstep(0.5, 1.1, f)) * (2.0 + 5.0 * vn(p / 40.0 + shape.y));
        float wet = 1.0 - smoothstep(1.0, 2.0, f), rim = 0.92 * exp(-max(e, 0.0) / 2.6) * (1.0 - smoothstep(1.6, ${f(WET)}, f));
        return skin(vec2(at.y * 190.0 + 20.0 * vn(p / 60.0), at.z * pane.y), clamp(f, 0.0, 1.0), max(wet, rim), e - ragged, vec2(40.0, 46.0), shape.y);
    }
`, never);

/** calm: how much of what is around the window shows, its shadow. */
export const Dry = shaderEffect('VenomDry', {...SHARED, calm: 1}, `
    vec2 p = ${POINT};
    cogl_color_out *= mix(calm, smoothstep(1.0, 1.06, way(p, 1.06).x), clamp(inside(p) * place.w + 0.5, 0.0, 1.0));
`, `${NOISE}${BOX}${WAY}`, never);
