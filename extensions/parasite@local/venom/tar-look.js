// How the drop of Venom's dialogs is drawn (tar.js tells where it is): the height picture that Look lights, and what shows of
// the box, which is where it has dried.
import {shaderEffect} from '../shader.js';
import {BOX, FLESH, LAID, strands} from './flesh.js';
import {NOISE, POINT, never} from './look.js';
import {MOST} from './tar.js';

// body: its corner and size; more: its corners, how wet, how ragged, the seed
const SHARED = {frame: 2, place: 4, body: 4, more: 4};
// It does not dry everywhere at once.
const DRIES = `
    float wetAt(vec2 p) { return clamp(more.y * 1.5 - 0.5 * vn(p / 60.0 + more.w), 0.0, 1.0); }
`;

/** Its folds fan out from where it hangs, and it is thick in the middle. */
export const Drop = shaderEffect('VenomDrop', {...SHARED, count: 1, ends: [4, MOST], ways: [4, MOST]}, `
    vec2 p = ${POINT};
    vec3 goo = drop(p);
    vec2 thread = threads(p, count);${LAID}`, `${FLESH}${strands(MOST)}${DRIES}
    vec3 drop(vec2 p) {
        float e = -box(p, body, more.x) + more.z * (vn(p / 19.0 + more.w) - 0.45);
        if (e < -2.0 || body.z < 1.0)
            return vec3(0.0);
        float edge = max(e, 0.0), wet = max(wetAt(p), 0.92 * exp(-edge / 2.6) * smoothstep(0.0, 0.25, more.y));
        vec2 q = p - body.xy - vec2(body.z * 0.5, 0.0);
        vec2 along = vec2(atan(q.x, q.y + 46.0 + body.w * 0.2) * (84.0 + body.z * 0.17) + 20.0 * vn(p / 90.0 + more.w), length(q + vec2(0.0, 60.0)));
        vec3 g = skin(along, 1.0, wet, e, vec2(48.0, 150.0), more.w);
        g.x = g.x * 0.72 + (3.0 * (1.0 - exp(-edge / 7.0)) + 15.0 * wet * (1.0 - exp(-edge / 24.0))) * g.y;
        return g;
    }
`, never);

export const Shown = shaderEffect('VenomDropShown', SHARED, `
    vec2 p = ${POINT};
    cogl_color_out *= clamp(-box(p, body, more.x) * place.w + 0.5, 0.0, 1.0) * (1.0 - smoothstep(0.8, 1.0, wetAt(p)));
`, `${NOISE}${BOX}${DRIES}`, never);
