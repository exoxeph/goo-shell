// SPDX-License-Identifier: GPL-3.0-or-later
// What Venom's goo is made of in each look of the wallpaper: wet black (look.js), glass that bends what is behind it, or letters. Only
// the last step differs, the one that lights a height picture. For what follows the look (dressed.js); all else stays wet black.
import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';

import {shaderEffect} from '../shader.js';
import {BLACK, Look, lookOf, never} from './look.js';

// through: the wallpaper as it is seen through the goo; more of it where the goo lies flat
const GLASS = `
        vec3 through = behind((screen.xy + c - n.xy * 70.0) / screen.zw);
        vec3 shine = (back * (rim * 0.9 + kick * 1.5) + vec3(0.72, 0.84, 1.0) * (key * 0.30 + glint * 0.85)) * smear * smoothstep(0.0, 0.55, wet);
        if (light > 0.5) {
            float lit = dot(normalize(vec3(-(fine * 0.28 + broad * 1.1), 1.0)), normalize(vec3(-0.35, -0.55, 0.76))) * 0.5 + 0.5;
            body = mix(through, vec3(0.985, 0.988, 0.995), 0.84) * mix(1.0, 0.80 + 0.24 * smoothstep(0.42, 0.90, lit), wet);
            body = min(body + vec3(0.06) * key + vec3(0.34) * glint * smear, 1.0);
        } else {
            body = (mix(through * 0.62 + vec3(0.018, 0.020, 0.026), vec3(0.055, 0.058, 0.07), 0.42) + shine * 0.85) * (1.0 - shown);
        }
`;

/** Glass without a picture of the wallpaper: only the few colours that all goo mirrors. */
const Mist = lookOf('VenomMist', GLASS, 'vec3 behind(vec2 p) { return mirrored(p); }');

const Clear = lookOf('VenomClear', GLASS, 'vec3 behind(vec2 p) { return texture2D(cogl_sampler1, clamp(p, 0.0, 1.0)).rgb; }');

const Glass = GObject.registerClass({GTypeName: 'GooVenomGlass'}, class extends Clear {
    vfunc_paint_target(...args) {
        this.get_pipeline()?.set_layer_texture(1, this.picture);
        super.vfunc_paint_target(...args);
    }
});

// Lies over goo that is lit already: each cell of 8 by 16 of the screen becomes a letter, by how bright it is, or for a thread by which way
// it runs. Drawn as strokes, so they are sharp at any size. at: where the picture begins on the screen, and how large a dot of it is; dots:
// how many the screen has to that.
const Drawn = shaderEffect('VenomLetters', {frame: 2, at: 3, dots: 1, accent: 3, paper: 3, bright: 3}, `
    vec2 size = frame + 3.0, p = (cogl_tex_coord_in[0].xy * size - 2.0) * at.z + at.xy, unit = vec2(8.0, 16.0);
    vec2 cell = floor(p / unit), q = p - (cell + 0.5) * unit, unit_ = 1.0 / (at.z * size), mid = ((cell + 0.5) * unit - at.xy) * unit_ + 2.0 / size;
    vec2 one = goo(mid), up = goo(mid - vec2(0.0, 4.5) * unit_), down = goo(mid + vec2(0.0, 4.5) * unit_);
    float a = max(one.y, max(up.y, down.y) * 0.6);
    cogl_color_out = vec4(0.0);
    if (a > 0.05) {
        float l = max(one.x, max(up.x, down.x)), v = clamp(0.10 + pow(l, 0.55) * 1.05, 0.0, 0.999), ground = min(1.0, a * 1.2), d = 9.0;
        // a thread is thin and bright, and the letter follows it
        bool thread = false;
        if (l > 0.34) {
            vec2 s = vec2(5.0, 6.0) * unit_;
            float e = goo(mid + vec2(s.x, 0.0)).x + goo(mid - vec2(s.x, 0.0)).x, w = goo(mid + s).x + goo(mid - s).x;
            float n = goo(mid + vec2(0.0, s.y)).x + goo(mid - vec2(0.0, s.y)).x, o = goo(mid + vec2(s.x, -s.y)).x + goo(mid + vec2(-s.x, s.y)).x;
            float top = max(max(e, w), max(n, o));
            thread = min(min(e, w), min(n, o)) < 0.28 * top;
            if (thread)
                d = top == e ? line(q, vec2(3.4, 0.0)) : top == n ? line(q, vec2(0.0, 6.4)) : top == w ? line(q, vec2(3.0, 5.6)) : line(q, vec2(3.0, -5.6));
        }
        if (!thread) {      // . : ; + i x X #
            float i = floor(v * 9.0);
            vec2 r = abs(q);
            if (i < 2.0) d = length(q) - 0.4;
            else if (i < 3.0) d = length(vec2(q.x, r.y - 2.6)) - 0.4;
            else if (i < 4.0) d = min(length(q + vec2(0.0, 2.6)) - 0.4, line(q - vec2(0.0, 3.0), vec2(0.6, -1.0)));
            else if (i < 5.0) d = min(line(q, vec2(2.7, 0.0)), line(q, vec2(0.0, 2.7)));
            else if (i < 6.0) d = min(length(q + vec2(0.0, 4.6)) - 0.4, line(q - vec2(0.0, 1.4), vec2(0.0, 2.8)));
            else if (i < 7.0) d = line(r, vec2(2.4, 2.8));
            else if (i < 8.0) d = line(r, vec2(2.8, 4.6));
            else d = min(line(r - vec2(1.3, 0.0), vec2(0.0, 4.4)), line(r - vec2(0.0, 1.7), vec2(3.0, 0.0)));
        }
        float mark = clamp((0.75 - d) * dots + 0.5, 0.0, 1.0) * min(a * 1.4, 1.0);
        vec3 hue = thread ? mix(accent, bright, 0.45) : mix(paper, accent, 0.42 + 0.58 * v);
        cogl_color_out = vec4(mix(paper * ground, hue, mark), max(ground, mark));
    }`, `
    // how bright the goo is there, and how much there is; its shadow is none
    vec2 goo(vec2 p) { vec4 g = texture2D(cogl_sampler0, p); return vec2(dot(g.rgb, vec3(0.333)), clamp((g.a - 0.45) / 0.15, 0.0, 1.0)); }
    float line(vec2 p, vec2 e) { return length(p - e * clamp(dot(p, e) / dot(e, e), -1.0, 1.0)); }
`, never);

const Letters = GObject.registerClass({GTypeName: 'GooVenomDrawn'}, class extends Drawn {
    vfunc_paint_target(...args) {
        this.get_pipeline()?.set_layer_filters(0, Cogl.PipelineFilter.LINEAR, Cogl.PipelineFilter.LINEAR);
        super.vfunc_paint_target(...args);
    }
});

const wet = {make: () => new Look()};

// Stealth's cards are nearly white in the light theme: folds as dark as a dark wallpaper would be stripes on them
const Silk = lookOf('VenomSilk', `${BLACK}
        if (light > 0.5)
            body = 1.0 - (1.0 - body) * 0.5;
`);

/** {make(): what lights the goo; Over: what lies over that, `fine`: with how many logical pixels to a dot below it, dark: whether it is lit as in
 * the dark theme whatever that is}. `picture`: the wallpaper as a texture (wall.js), if there is one. */
export function finishOf(skin, picture = null) {
    if (skin === 'smoke')
        return {make: () => (picture ? Object.assign(new Glass(), {picture}) : new Mist())};
    if (skin === 'terminal')
        return {...wet, Over: Letters, fine: 1, dark: true};
    return skin === 'stealth' ? {make: () => new Silk()} : wet;
}
