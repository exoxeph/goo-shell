// How the dashboard's web is drawn (fan.js has the numbers): as the island's, only larger, over several boxes at once.
import {shaderEffect} from '../shader.js';
import {FLESH, LAID, strands} from './flesh.js';
import {LINES, PANELS, SOLID, STRANDS} from './fan.js';
import {BAND} from './web.js';
import {NOISE, POINT, arrivalOf, f, never, webOf} from './look.js';

// place: where the web is shot from; body: half as wide as it gets, how deep, whether a neck of goo joins it to that; angles,
// time, ends, state: as for the island.
const SHARED = {frame: 2, place: 4, body: 4, time: 4, angles: [1, LINES]};
const THICK = 2.1;          // than the island's lines

export const Web = shaderEffect('VenomFanGoo', {...SHARED, ends: [4, LINES], state: [4, LINES], panels: [4, PANELS], solid: [4, SOLID]}, `
    vec2 c = ${POINT};
    float edge = 10000.0, kept = 10000.0;
    for (int i = 0; i < ${PANELS}; i++) {
        if (panels[i].z > 0.0)
            edge = min(edge, box(c, panels[i], 30.0));
    }
    for (int i = 0; i < ${SOLID}; i++) {
        if (solid[i].z > 0.0)
            kept = min(kept, box(c, solid[i], 28.0));
    }
    // what joins it to the island, and lets go again
    if (body.z > 0.0)
        edge = min(edge, max(abs(c.x) - 90.0 - 3.4 * max(c.y, 0.0), c.y - body.z));
    vec4 goo = mesh(c, edge, smoothstep(-1.0, 5.0, kept));
    vec2 thread = threads(c);
    cogl_color_out = picture(max(goo.x, thread.x), max(goo.y, thread.y), goo.z, thread.y);
`, `${FLESH}${arrivalOf(LINES)}${webOf(LINES, THICK, 8)}`, never);

/** What shows of the dashboard: where the goo has dried. away: 1 for a picture of what was there, which goes as the goo gets to it. */
export const Show = shaderEffect('VenomFanShow', {...SHARED, away: 1}, `
    if (cogl_color_out.a > 0.0) {
        vec2 c = ${POINT};
        // the goo gets here between those two: most of the screen is well before or after, and needs no more than that
        float rho = round_(c), since = time.x - ${f(BAND)}, dried = since > rho * 0.98 + 0.05 + ${f(BAND * 0.06)} ? 1.0 : 0.0;
        if (dried < 1.0 && since > max(0.0, rho * 0.62 - 0.05))
            dried = smoothstep(1.0, 1.06, (time.x - arrival(rho, turn_(c))) / ${f(BAND)});
        cogl_color_out *= abs(away - dried);
    }
`, `${NOISE}${arrivalOf(LINES)}`, never);

/** The strands of a card that is torn out. */
export const Torn = shaderEffect('VenomTorn', {frame: 2, place: 4, count: 1, ends: [4, STRANDS], ways: [4, STRANDS]}, `
    vec3 goo = vec3(0.0);
    vec2 thread = threads(${POINT}, count);${LAID}`, `${FLESH}${strands(STRANDS)}`, never);
