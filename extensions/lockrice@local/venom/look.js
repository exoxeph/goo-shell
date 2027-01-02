// How Venom's goo is drawn, in two steps on a sheet half as large as what it covers: a height picture tells how high it is,
// how dry and how much it covers, at half detail, then Look lights that at full detail. Goo is the height picture of the
// island's web, and Cut shows Isle's panel where it has dried; graft-look.js has those of the GitHub panel.
import {shaderEffect} from '../shader.js';
import {BAND, DRY, FULL} from './web.js';

export const never = () => false;      // the light theme leaves these alone: numbers, not colours, and Look, which has its own white
export const f = v => v.toFixed(4);

/** The wallpaper as the goo mirrors it. */
export const SKY = {width: 8, height: 5};
const TALL = '48.0';            // the highest goo there is: heights are kept as a share of it, in two bytes

/** GLSL for where the pixel drawn is, in logical pixels from `place`: for the island the middle of its top edge. An effect's
 * texture has two pixels before what it covers and one after. */
const DOTS = '(place.w / place.z)';
export const POINT = `((cogl_tex_coord_in[0].xy * (frame * ${DOTS} + 3.0) - 2.0) / ${DOTS} - place.xy) / place.z`;

export const NOISE = `
    float h1(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    vec2 h2(vec2 p) { float n = h1(p); return vec2(n, h1(p + n + 7.1)); }
    float vn(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h1(i), h1(i + vec2(1.0, 0.0)), f.x), mix(h1(i + vec2(0.0, 1.0)), h1(i + vec2(1.0, 1.0)), f.x), f.y);
    }
    float fbm(vec2 p) { return vn(p) * 0.55 + vn(p * 2.1 + 3.7) * 0.28 + vn(p * 4.3 + 9.2) * 0.17; }
`;

/** GLSL for what every height picture needs. holes: a skin at q, in cells, that is `closed` from 0 to 1: above 0 is skin.
 * thread: one d away from its middle and w thick: height, cover. picture: height, cover, how dry, how much silk. */
export const SKIN = `${NOISE}
    float smax(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return max(a, b) + h * h * k * 0.25; }
    float holes(vec2 q, float closed) {
        q += (vec2(vn(q * 1.3 + 4.0), vn(q * 1.3 + 11.0)) - 0.5) * 0.55;
        vec2 g = floor(q), r = fract(q);
        float f1 = 9.0, f2 = 9.0;
        for (int y = -1; y <= 1; y++) {
            for (int x = -1; x <= 1; x++) {
                vec2 b = vec2(float(x), float(y)), w = b + 0.12 + 0.76 * h2(g + b) - r;
                float d = length(w);
                if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
            }
        }
        return smax(closed * 0.16 + closed * closed * 0.75 - (f2 - f1) * 0.5, f1 - (1.0 - closed * closed) * 1.15, 0.16);
    }
    vec2 thread(float d, float w) {
        float x = min(d / max(w, 0.001), 1.0);
        float cover = clamp((w - d) * place.w + 0.5, 0.0, 1.0) * clamp(w * place.w * 1.4, 0.0, 1.0);
        return vec2(sqrt(1.0 - x * x) * pow(max(w, 0.001), 0.8) * 2.2 * cover, cover);
    }
    vec4 picture(float height, float cover, float dry, float silk) {
        height = clamp(height / ${TALL}, 0.0, 0.9999) * 255.0;
        return vec4(floor(height) / 255.0, fract(height), 0.5 + 0.5 * (dry - silk), cover);
    }
`;

// When the goo gets to a point c: it runs down the lines, and hangs between them.
// body: half the panel's width, its height, its corners, how much smaller than Isle Home it is.
// n: how many lines there are.
export const arrivalOf = n => `
    float round_(vec2 c) {
        vec2 n = vec2(c.x / body.x, c.y / body.y);
        return pow(pow(max(abs(n.x) - 0.16, 0.0) / 0.84, 2.6) + pow(max(n.y - 0.02, 0.0), 2.6), 1.0 / 2.6);
    }
    float turn_(vec2 c) { return atan(c.x / body.x, c.y / body.y + 0.06) / 1.5708; }
    float arrival(float rho, float ang) {
        float near = 9.0;
        for (int i = 0; i < ${n}; i++)
            near = min(near, abs(ang - angles[i]));
        return max(0.0, rho * (0.62 + 0.36 * smoothstep(0.0, 0.26, near)) +
            (vn(vec2(ang * 9.0 + time.y, rho * 2.0)) - 0.5) * 0.10 * smoothstep(0.1, 0.5, rho));
    }
`;
const ARRIVAL = arrivalOf(5);

/** GLSL for the web and the goo that runs down it: n lines, how much thicker than the island's, how many rungs between two of them.
 * mesh: edge is how far outside its outline c is; where gap is 1 it tears open again instead of drying. */
export const webOf = (n, size = 1, rungs = 6) => `
    // strands along the flow, whose holes close as the front moves on: height, cover, how dry
    vec4 mesh(vec2 c, float edge, float gap) {
        float rho = round_(c), ang = turn_(c), seed = time.y, texel = place.w, a = arrival(rho, ang);
        float f = (time.x - a) / ${f(BAND)}, F = clamp(f, 0.0, 1.0) * (1.0 - gap * smoothstep(1.0, 1.55, f));
        if (f <= 0.0)
            return vec4(0.0);
        if (f >= ${f(1 + DRY / BAND)})
            return vec4(0.0, clamp((time.z - edge) * texel + 0.5, 0.0, 1.0) * (1.0 - gap), 1.0, 0.0);
        float bend = (vn(vec2(ang * 1.2 + seed, rho * 2.4 + seed)) - 0.5) * 0.46 + (vn(vec2(ang * 4.0 - seed, rho * 7.0)) - 0.5) * 0.05;
        float s = (ang + bend * smoothstep(0.05, 0.6, rho) * 0.6) * 6.0 * body.w;
        vec2 q = vec2(s * 1.3, a * 5.2 * body.w) + seed * 17.0;
        float m = holes(q, F);
        // it takes hold of the edge in places before it fills it
        float ragged = (1.0 - smoothstep(0.55, 1.15, f)) * (6.0 + 34.0 * vn(vec2(s * 2.2, seed))) * body.w;
        float d = min(m / max(length(vec2(dFdx(m), dFdy(m))), 0.0001), (time.z - edge - ragged) * texel);
        float cover = clamp(d + 0.5, 0.0, 1.0), wet = 1.0 - smoothstep(1.0, ${f(1 + DRY / BAND)}, f);
        float cord = fbm(vec2(s * 6.5 + 0.6 * vn(vec2(a * 9.0, s)), a * 3.6 + seed)), fine = vn(vec2(s * 24.0, a * 6.0));
        float h = ((1.0 - exp(-max(d, 0.0) / texel / 6.0)) * 10.0 + cord * 30.0 + fine * 3.0) * (0.10 + 0.90 * wet);
        return vec4(h * cover, cover, clamp((f - 1.0) / ${f(DRY / BAND)}, 0.0, 1.0), 0.0);
    }

    // the web. ends: where each line starts and sticks; state: how far it is out, since when, its wave, its turns
    vec2 threads(vec2 c) {
        float left = 1.0 - time.w, eaten = clamp((time.x - 0.20) / 0.70, 0.0, 1.0);
        vec2 all = vec2(0.0);
        if (left <= 0.0 || ${Array.from({length: n}, (_, i) => `state[${i}].x`).join(' + ')} <= 0.0)
            return all;
        float ats[${n}], offs[${n}], longs[${n}];
        for (int i = 0; i < ${n}; i++) {
            vec2 along = ends[i].zw - ends[i].xy, q = c - ends[i].xy;
            float n = length(along);
            along /= n;
            float t = dot(q, along) / n, off = dot(q, vec2(-along.y, along.x)), out_ = state[i].x, hit = state[i].y;
            ats[i] = t; offs[i] = off; longs[i] = n;
            if (t > eaten * 0.96 && t < out_) {
                float taut = mix(0.2, 1.0, 1.0 - exp(-hit * 38.0));
                off -= sin(t * 6.2832 * state[i].w - hit * 60.0) * state[i].z * sin(3.1416 * t) * (1.0 - taut);
                float tip = out_ < 1.0 && t > 0.92 ? 2.0 : 1.0;
                for (int k = 0; k < 3; k++)
                    all = max(all, thread(abs(off - sin(t * 40.0 + float(k) * 2.1) * ${f(1.7 * size)}), (k == 0 ? 1.45 : 0.8) * ${f(size)} * tip * left));
            }
            // where it sticks: a splat of forked threads
            q = c - ends[i].zw;
            float far = length(q), grown = (1.0 - exp(-hit * 70.0)) * left;
            if (hit > 0.0 && far < ${f(60 * size)}) {
                float sector = floor(atan(q.y, q.x) / 0.5712 + 0.5);
                for (int k = -1; k <= 1; k++) {
                    float id = mod(sector + float(k) + 11.0, 11.0) + float(i) * 13.0 + time.y;
                    vec2 one = h2(vec2(id, 3.7)), two = h2(vec2(id, 9.1));
                    float angle = (sector + float(k)) * 0.5712 + (one.x - 0.5) * 0.5, length_ = (10.0 + 24.0 * one.y) * ${f(size)} * (two.x < 0.3 ? 1.6 : 1.0) * grown;
                    vec2 way = vec2(cos(angle), sin(angle));
                    float at = dot(q, way) / max(length_, 0.01), thick = (0.6 + two.y) * ${f(size)} * grown;
                    if (at > 0.0 && at < 1.0)
                        all = max(all, thread(abs(dot(q, vec2(-way.y, way.x))), thick * (1.9 - 1.6 * at)));
                    float fork = angle + (two.x - 0.5) * 1.6;
                    vec2 b = q - way * length_ * 0.5, aside = vec2(cos(fork), sin(fork));
                    at = dot(b, aside) / max(length_ * 0.45, 0.01);
                    if (at > 0.0 && at < 1.0)
                        all = max(all, thread(abs(dot(b, vec2(-aside.y, aside.x))), thick * (1.0 - 0.7 * at)));
                }
            }
        }
        // rungs between two lines, sagging towards the island
        for (int i = 0; i < ${n - 1}; i++) {
            if (offs[i] > 0.0 || offs[i + 1] < 0.0)
                continue;
            float u = -offs[i] / max(offs[i + 1] - offs[i], 0.001), r = mix(ats[i], ats[i + 1], u), n = mix(longs[i], longs[i + 1], u);
            float since = min(state[i].y, state[i + 1].y);
            for (int k = 0; k < ${rungs}; k++) {
                vec2 one = h2(vec2(float(i) * 7.0 + float(k), time.y)), two = h2(vec2(float(k) + 21.0, time.y + float(i)));
                float at = 0.24 + 0.73 * (float(k) + one.x) / ${f(rungs)};
                if (at < eaten + 0.1 || u > clamp((since - at * 0.02) / 0.012, 0.0, 1.0))
                    continue;
                float line = at * (1.0 - (0.06 + 0.12 * one.y) * 4.0 * u * (1.0 - u)) + (two.x - 0.5) * 0.10 * u, side = abs(u - 0.5) * 2.0;
                all = max(all, thread(abs(r - line) * n, (0.6 + 0.45 * two.y) * ${f(size)} * (0.7 + 1.3 * side * side * side) * left) * vec2(1.0, 0.9));
            }
        }
        return all;
    }
`;

// place: where the island's middle is on the sheet, how many of its units make a logical pixel, and how many texels.
// time: the front, the seed, the swell, how far the threads are gone.
const SHARED = {frame: 2, place: 4, body: 4, time: 4, angles: [1, 5]};

export const Goo = shaderEffect('VenomGoo', {...SHARED, ends: [4, 5], state: [4, 5]}, `
    vec2 c = ${POINT};
    vec2 e = abs(vec2(c.x, c.y - body.y * 0.5 + 20.0)) - vec2(body.x, body.y * 0.5 + 20.0) + body.z;
    float edge = length(max(e, 0.0)) + min(max(e.x, e.y), 0.0) - body.z;
    vec4 goo = mesh(c, edge, 0.0);
    vec2 thread = threads(c);
    cogl_color_out = picture(max(goo.x, thread.x), max(goo.y, thread.y), goo.z, thread.y);
`, `${SKIN}${ARRIVAL}${webOf(5)}`, never);

/** What wet black is, and white silk. */
export const BLACK = `        body = vec3(0.004, 0.005, 0.008) + (back * (rim * 0.9 + kick * 1.5) + vec3(0.72, 0.84, 1.0) * (key * 0.30 + glint * 0.85)) * smear;
        body *= smoothstep(0.0, 0.55, wet);
        if (light > 0.5) {
            // white goo has nothing to shine against: its folds are shaded instead, in the wallpaper's colours
            vec3 soft = normalize(vec3(-(fine * 0.28 + broad * 1.1), 1.0));
            float lit = dot(soft, normalize(vec3(-0.35, -0.55, 0.76))) * 0.5 + 0.5;
            vec3 pearl = mix(mix(vec3(0.58, 0.61, 0.70), back, 0.35), vec3(0.94, 0.95, 0.97), smoothstep(0.42, 0.90, lit));
            pearl = mix(pearl, back, (1.0 - soft.z) * 0.35 * smear) + vec3(0.06) * key + vec3(0.30) * glint * smear;
            body = mix(vec3(1.0), min(pearl, 1.0), smoothstep(0.0, 0.55, wet));
        }
`;

// Lit almost only by what it mirrors: the wallpaper and two long lights. Wet in streaks, never evenly.
// screen: where the island's middle is on its monitor, and that monitor's size; room: half the width, the height and the
// corners of the panel there is to show so far; light: 1 in the light theme, which it is lit for instead of turned over.
/** An effect that lights a height picture. `paint`: GLSL for the goo's colour, `body`, as BLACK is. */
export const lookOf = (name, paint, functions = '') => shaderEffect(name, {frame: 2, place: 4, time: 4, screen: 4, room: 3, light: 1, sky: [3, SKY.width * SKY.height]}, `
    vec2 c = ${POINT}, at = cogl_tex_coord_in[0].xy, size = frame * ${DOTS} + 3.0;
    vec4 g = between(at * size, size);
    float cover = smoothstep(0.15, 0.85, g.a), dry = max(g.b * 2.0 - 1.0, 0.0), silk = max(1.0 - g.b * 2.0, 0.0);
    float shade = 0.0;
    if (cover < 1.0 && dry < 0.2 && time.x < ${f(FULL)}) {       // elsewhere there is no shadow left
        for (int i = 0; i < 6; i++)
            shade += texture2D(cogl_sampler0, at + vec2(float(i - i / 3 * 3 - 1) * 7.0, -5.0 - float(i / 3) * 12.0) * place.w / size).a / 6.0;
    }
    vec3 body = vec3(light);        // dry goo
    vec2 q = vec2(abs(c.x) - room.x, c.y - room.y) + room.z;
    float inside = room.z - length(max(q, 0.0)) - min(max(q.x, q.y), 0.0);
    float shown = smoothstep(0.12, 0.62, dry) * (1.0 - silk) * smoothstep(0.0, 1.0, inside);
    if (cover > 0.0 && dry < 0.99) {
        vec2 grid = at * size - 0.5, cell = floor(grid + 0.5), t = grid - cell;
        float h00 = tall(cell + vec2(-1.0, -1.0), size), h10 = tall(cell + vec2(0.0, -1.0), size), h20 = tall(cell + vec2(1.0, -1.0), size);
        float h01 = tall(cell + vec2(-1.0, 0.0), size), h11 = tall(cell, size), h21 = tall(cell + vec2(1.0, 0.0), size);
        float h02 = tall(cell + vec2(-1.0, 1.0), size), h12 = tall(cell + vec2(0.0, 1.0), size), h22 = tall(cell + vec2(1.0, 1.0), size);
        vec3 wx = vec3(0.5 * (0.5 - t.x) * (0.5 - t.x), 0.75 - t.x * t.x, 0.5 * (0.5 + t.x) * (0.5 + t.x));
        vec3 wy = vec3(0.5 * (0.5 - t.y) * (0.5 - t.y), 0.75 - t.y * t.y, 0.5 * (0.5 + t.y) * (0.5 + t.y));
        vec3 sx = vec3(t.x - 0.5, -2.0 * t.x, t.x + 0.5), sy = vec3(t.y - 0.5, -2.0 * t.y, t.y + 0.5);
        vec3 r0 = vec3(h00, h10, h20), r1 = vec3(h01, h11, h21), r2 = vec3(h02, h12, h22);
        vec2 fine = vec2(dot(wy, vec3(dot(sx, r0), dot(sx, r1), dot(sx, r2))), dot(sy, vec3(dot(wx, r0), dot(wx, r1), dot(wx, r2)))) * place.w;
        vec2 broad = vec2(tall(cell + vec2(6.0, 1.0), size) + tall(cell + vec2(5.0, -2.0), size) - tall(cell + vec2(-6.0, -1.0), size) - tall(cell + vec2(-5.0, 2.0), size),
            tall(cell + vec2(-1.0, 6.0), size) + tall(cell + vec2(2.0, 5.0), size) - tall(cell + vec2(1.0, -6.0), size) - tall(cell + vec2(-2.0, -5.0), size)) * place.w / 22.0;
        vec3 n = normalize(vec3(-(fine * 0.5 + broad * 1.25), 1.0));
        float wet = 1.0 - dry, rim = pow(1.0 - n.z, 1.6);
        float smear = smoothstep(0.30, 0.64, fbm(c * vec2(0.021, 0.017) + time.y)) * 0.88 + 0.12;
        vec3 back = mirrored((screen.xy + c + n.xy * 420.0 - vec2(0.0, 60.0)) / screen.zw);
        float key = pow(max(dot(n, normalize(vec3(-0.42, -0.62, 0.66))), 0.0), 16.0), kick = pow(max(dot(n, normalize(vec3(0.74, 0.30, 0.60))), 0.0), 14.0);
        float glint = pow(max(dot(n, normalize(vec3(-0.30, -0.50, 0.81))), 0.0), 70.0);
        float facing = max(dot(n, normalize(vec3(-0.4, -0.6, 0.7))), 0.0);
${paint}        body = mix(body, min(vec3(0.90, 0.93, 0.98) * (0.62 + 0.45 * facing) + key * 0.3, 1.0), silk);
    }
    float over = cover * (1.0 - shown);
    cogl_color_out = vec4(body * mix(cover, over, light), over + (1.0 - cover) * 0.42 * shade * (1.0 - smoothstep(0.0, 0.2, dry)) * (1.0 - smoothstep(1.2, ${f(FULL)}, time.x)));
`, `${NOISE}
    float tall(vec2 cell, vec2 size) {
        vec4 g = texture2D(cogl_sampler0, (cell + 0.5) / size);
        return (g.r + g.g / 255.0) * ${TALL};
    }
    // the height picture is coarser than this: without this its dots would show along every edge
    vec4 between(vec2 p, vec2 size) {
        vec2 grid = p - 0.5, i = floor(grid), t = grid - i;
        vec2 a = (i + 0.5) / size, b = (i + 1.5) / size;
        return mix(mix(texture2D(cogl_sampler0, a), texture2D(cogl_sampler0, vec2(b.x, a.y)), t.x),
            mix(texture2D(cogl_sampler0, vec2(a.x, b.y)), texture2D(cogl_sampler0, b), t.x), t.y);
    }
    vec3 tile(vec2 p) {
        p = clamp(p, vec2(0.0), vec2(${f(SKY.width - 1)}, ${f(SKY.height - 1)}));
        return sky[int(p.y) * ${SKY.width} + int(p.x)];
    }
    vec3 mirrored(vec2 p) {
        p = clamp(p, 0.0, 1.0) * vec2(${f(SKY.width)}, ${f(SKY.height)}) - 0.5;
        vec2 i = floor(p), f = fract(p);
        return mix(mix(tile(i), tile(i + vec2(1.0, 0.0)), f.x), mix(tile(i + vec2(0.0, 1.0)), tile(i + vec2(1.0, 1.0)), f.x), f.y);
    }
${functions}`, never);

/** Wet black, or white silk in the light theme. */
export const Look = lookOf('VenomLook', BLACK);

// The barbs, as Goo gives its strands. tips: where each is rooted, how far it reaches from there, and how it bends.
export const Spikes = shaderEffect('VenomSpikes', {frame: 2, place: 4, tips: [4, 6]}, `
    vec2 c = ${POINT} - vec2(0.0, 3.0), best = vec2(0.0);
    for (int i = 0; i < 6; i++) {
        float far = length(tips[i].yz), t = c.y / max(tips[i].z, 0.01);
        if (far < 1.5 || t > 1.0)
            continue;
        t = max(t, 0.0);
        float w = ((5.2 + mod(float(i), 3.0) * 1.6) * pow(1.0 - t, 0.9) + 9.0 * exp(-t * 9.0)) * clamp(far / 14.0, 0.0, 1.0) + 0.25;
        float d = abs(c.x - tips[i].x - tips[i].y * (t * 0.6 + 0.4 * t * t) - tips[i].w * 4.0 * t * (1.0 - t)) * tips[i].z / far;
        float x = min(d / w, 1.0);
        best = max(best, vec2((sqrt(1.0 - x * x) * pow(w, 0.8) * 2.2 + vn(vec2(d * 0.9 + float(i) * 7.0, c.y * 0.05)) * min(w, 5.0)),
            clamp((w - d) * place.w + 0.5, 0.0, 1.0)));
    }
    best.y *= clamp(c.y - 3.0, 0.0, 1.0);       // under the island, not beside it
    cogl_color_out = picture(best.x * best.y, best.y, 0.0, 0.0);
`, SKIN, never);

// What shows of Isle: where the goo has dried, and the closed island, which stays while the goo comes down.
// pill: half its width, its height, its corners (0: none); hang: the shoulders it hangs by, and where they start.
export const Cut = shaderEffect('VenomCut', {...SHARED, pill: 3, hang: 2}, `
    vec2 c = ${POINT};
    float dried = time.x > ${f(BAND)} ? smoothstep(1.0, 1.06, (time.x - arrival(round_(c), turn_(c))) / ${f(BAND)}) : 0.0;
    float up = clamp(hang.y + hang.x - c.y, 0.0, hang.x);
    vec2 q = vec2(abs(c.x) - pill.x - hang.x + sqrt(max(hang.x * hang.x - up * up, 0.0)), c.y - pill.y) + pill.z * step(hang.y + hang.x, c.y);
    float skin = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - pill.z * step(hang.y + hang.x, c.y);
    cogl_color_out *= max(dried, pill.x > 0.0 ? clamp(0.5 - skin * place.w, 0.0, 1.0) : 0.0);
`, `${NOISE}${ARRIVAL}`, never);
