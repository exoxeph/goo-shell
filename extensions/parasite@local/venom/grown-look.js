// SPDX-License-Identifier: GPL-3.0-or-later
// How a panel made by the web is drawn (grown.js tells how far it is): the height picture, and what shows of the panel, which is where it
// has dried. The web and the goo's way down it are the island's (look.js), turned to the side it comes from.
import {shaderEffect} from '../shader.js';
import {BOX, strands} from './flesh.js';
import {Grown, LINES, Room, TIES} from './grown.js';
import {NOISE, POINT, SKIN, arrivalOf, f, never, webOf} from './look.js';
import {pad} from './strand.js';
import {BAND} from './web.js';

// pane: the panel's width, height and corners; root: where the web is rooted, and the way in from there; sides: how far the panel goes to
// either side of the root, and how deep; body: look.js' own measure of it, here always 1, 1; the rest as there
const SHARED = {frame: 2, place: 4, pane: 3, root: 4, sides: 3, body: 4, time: 4, angles: [1, LINES]};
const TURN = `
    // from the root: x along the edge, y into the panel
    vec2 turned_(vec2 p) { p -= root.xy; return vec2(p.x * root.w - p.y * root.z, dot(p, root.zw)); }
    vec2 share(vec2 c) { return c / vec2(c.x < 0.0 ? sides.x : sides.y, sides.z); }
    float outline(vec2 p) { return box(p, vec4(-pane.x * 0.5, 0.0, pane.xy), pane.z); }
`;

// `size`: how thick the lines are
const growOf = (name, size) => shaderEffect(name, {...SHARED, ends: [4, LINES], state: [4, LINES], count: 1, grip: 1, tied: [4, TIES], ways: [4, TIES]}, `
    vec2 p = ${POINT}, c = turned_(p), line = threads(c), cord = cords(c, count);
    float edge = outline(p);
    vec4 goo = mesh(share(c), edge, 0.0);
    cord *= max(grip, smoothstep(-4.0, -1.0, edge));      // they hold it by its edge, and lie on nothing in it; pulling it down, they are in it
    float cover = max(goo.y, max(line.y, cord.y));
    cogl_color_out = picture(max(goo.x, max(line.x, cord.x)), cover, goo.z * (1.0 - cord.y), line.y);
`, `${SKIN}${BOX}${TURN}${arrivalOf(LINES)}${webOf(LINES, size)}${strands(TIES, 'cords', 'tied')}`, never);

const Shown = shaderEffect('VenomShown', {...SHARED, calm: 1}, `
    vec2 p = ${POINT}, u = share(turned_(p));
    float dried = time.x > ${f(BAND)} ? smoothstep(1.0, 1.06, (time.x - arrival(round_(u), turn_(u))) / ${f(BAND)}) : 0.0;
    cogl_color_out *= mix(calm, dried, clamp((time.z - outline(p)) * place.w + 0.5, 0.0, 1.0));
`, `${NOISE}${BOX}${TURN}${arrivalOf(LINES)}`, never);

/** What the effects need of `web`, with corners of `round`: both, the goo, what shows, the light. */
function uniforms(web, round) {
    const {flow, seed, swell, gone, calm, lines, root, sides, deep, size} = web, {width, height, out} = web._box, cords = web.cords();
    const time = [flow, seed, swell, gone];
    return {
        both: {pane: [width, height, round], root: [...root, ...out], sides: [...sides, deep], body: [1, 1, 0, size], time, angles: lines.map(line => line.angle)},
        goo: {ends: lines.flatMap(line => [...line.from, ...line.to]), state: lines.flatMap(line => [line.out, line.hit, line.wave, line.turns]),
            count: cords.length, grip: web.grip, tied: pad(cords.map(each => each[0]), TIES, 4), ways: pad(cords.map(each => each[1]), TIES, 4)},
        shown: {calm},
        time,
    };
}

/** A pod (as FLOWS in pods-look.js), and a window (as CLIMBS in apps-look.js). `BOLD` is how bold the windows are. */
export const SMALL = {Run: Room, Height: growOf('VenomGrowSmall', 0.85), Shown, uniforms};
const BOLD = 1;
const LINE = 1.4;       // they are seen from further away than the island's
export const LARGE = {
    coarse: 2,
    Height: growOf('VenomGrow', LINE * BOLD), Shown, uniforms,
    make(there) {
        const web = new Grown(BOLD);
        if (there)
            web.put();
        return web;
    },
    lay: (web, ...box) => web.lay(...box),
    reach: web => web.reach(30),
};
