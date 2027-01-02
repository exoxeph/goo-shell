// How the goo of Venom's desktop pods is drawn (pods.js tells how far it is): the height picture that Look lights, what shows of
// the pod, which is where it has dried, and threads by themselves.
import {shaderEffect} from '../shader.js';
import {BOX, FLESH, LAID, strands} from './flesh.js';
import {NOISE, POINT, f, never} from './look.js';
import {OUT, Run} from './pods.js';
import {FULL} from './web.js';

export const MOST = 14;         // threads at once
const BAND = 0.26;

// pane: the pod's width and height, its corners, the seed; run: how far the front is, where it starts, how far it is to the
// farthest corner. All from the middle of the pod's upper edge.
const SHARED = {frame: 2, place: 4, pane: 4, run: 4};
// way: 0 there the goo arrives, 1 closed, 2 dry; how far out it is, and which way
const WAY = `
    vec3 way(vec2 p) {
        vec2 q = (p - run.yz) / run.w;
        float rho = length(q), d = rho * run.w;
        vec2 to = q / max(rho, 0.001);
        float a = rho * 0.86 + ((vn(to * 1.5 + pane.w) - 0.5) * 0.26 + (vn(to * 4.0 + pane.w + rho) - 0.5) * 0.06) * smoothstep(0.0, 0.5, rho);
        float near = 1.0 - smoothstep(16.0, 46.0, d + 8.0 * (vn(to * 2.0 + pane.w) - 0.5));
        return vec3((run.x - a) / ${f(BAND)} + 1.1 * near * smoothstep(0.0, 0.1, run.x), d, atan(q.y, q.x + 0.0001));
    }
    float inside(vec2 p) { return -box(p, vec4(-pane.x * 0.5, 0.0, pane.xy), pane.z); }
`;
const DRY = (OUT - 0.86 - 0.16) / BAND;     // everywhere by the end

const Flow = shaderEffect('VenomFlow', SHARED, `
    vec2 p = ${POINT}, thread = vec2(0.0);
    vec3 goo = flow(p);${LAID}`, `${FLESH}${WAY}
    vec3 flow(vec2 p) {
        float e = inside(p);
        if (e < -2.0)
            return vec3(0.0);
        vec3 at = way(p);
        float ragged = (1.0 - smoothstep(0.5, 1.1, at.x)) * (1.5 + 3.0 * vn(p / 30.0 + pane.w));
        float wet = 1.0 - smoothstep(1.0, 1.9, at.x), rim = 0.92 * exp(-max(e, 0.0) / 2.6) * (1.0 - smoothstep(1.5, ${f(DRY)}, at.x));
        return skin(vec2(at.z * max(at.y, 30.0) + 12.0 * vn(p / 40.0), at.y), clamp(at.x, 0.0, 1.0), max(wet, rim), e - ragged, vec2(38.0), pane.w);
    }
`, never);

const Bare = shaderEffect('VenomBare', SHARED, `
    vec2 p = ${POINT};
    cogl_color_out *= smoothstep(1.0, 1.06, way(p).x) * clamp(inside(p) * place.w + 0.5, 0.0, 1.0);
`, `${NOISE}${BOX}${WAY}`, never);

/** How a pod's goo is drawn: the height picture, what shows of the pod, what those need, and how it runs. */
export const FLOWS = {Run, Height: Flow, Shown: Bare, uniforms: ({box: [x, y, w, h], from: [fx, fy], front, far, seed, calm}, round) => ({
    both: {pane: [w, h, round, seed], run: [front, fx - x - w / 2, fy - y, far]}, goo: {}, shown: {}, time: [1.2 + (FULL - 1.2) * calm, seed, 0, 0]})};

// count: how many threads there are; room: the box they must not leave; spots: where they hold, the pod is wet: where, how far
// around, how much
export const Threads = shaderEffect('VenomThreads', {frame: 2, place: 4, count: 1, seed: 1, room: 4, spots: [4, 2], ends: [4, MOST], ways: [4, MOST]}, `
    vec2 p = ${POINT}, thread = threads(p, count);
    float e = -box(p, room, 14.0);
    thread.y *= clamp((e + 3.0) * place.w, 0.0, 1.0);
    vec3 goo = vec3(0.0);
    if (spots[0].w > 0.0 || spots[1].w > 0.0) {
        // dry everywhere else, which is nothing at all: an outline of its own would show
        float wet = max(spot(p, spots[0]), spot(p, spots[1])) * smoothstep(0.0, 9.0, e);
        goo = skin(p.yx + 14.0 * vn(p / 30.0 + seed), 1.0, wet, 999.0, vec2(38.0), seed);
    }${LAID}`, `${FLESH}${strands(MOST)}
    float spot(vec2 p, vec4 s) { return s.w * (1.0 - smoothstep(0.25, 1.0, length(p - s.xy) / s.z + 0.35 * (vn(p / 13.0 + seed) - 0.5))); }
`, never);
