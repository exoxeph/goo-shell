// How the root of Venom's GitHub panel is drawn (graft.js has where it runs): its branches and twigs, the flesh between
// them, and the panel where that has dried. Everything is in logical pixels from the panel's top left corner.
import {shaderEffect, shapes} from '../shader.js';
import {ALONG, ASIDE, BRANCHES, DISTANCE, EARLIEST, GRID, LAST, LENGTH, NEAR, SPOT, SPREAD, START, STEP} from './graft.js';
import {NOISE, POINT, SKIN, f, never} from './look.js';

// panel: its size, its corners, how much larger than drawn it is; fit: what a point is multiplied by when the panel has
// another size by now than the root was grown for; time: the clock, the seed, the swell, how far the root has got.
// lines: from where to where each branch goes; kinds: how far along the root it starts, how thick it is at both ends, and
// whether it is a lane; cells: which branches are near, and when the
// flesh gets there: most of the panel is dry already or not reached yet, and needs no more than that.
const SHARED = {frame: 2, place: 4, panel: 4, fit: 2, time: 4, lines: [4, BRANCHES], kinds: [4, BRANCHES],
    cells: [NEAR / 3 + 1, GRID.width * GRID.height]};

// Finds the nearest branch: how far it is, how far along the root that is, and that point in the branch's own directions.
// `each` runs for every branch near enough.
const root = (each = '') => `
    float best, run;
    vec2 flow;
    vec2 strands = vec2(0.0);
    vec4 all;
    float ripened(float late) { return ((time.x - ${f(START)}) / ${f(SPREAD)} - late) / ${f(SPOT)}; }
    // how far this cell's first point is, and its last
    vec2 look(vec2 p) {
        vec2 cell = clamp(floor(p / (panel.xy * fit) * vec2(${f(GRID.width)}, ${f(GRID.height)})), vec2(0.0), vec2(${f(GRID.width - 1)}, ${f(GRID.height - 1)}));
        all = cells[int(cell.y) * ${GRID.width} + int(cell.x)];
        return vec2(ripened(mod(all.w, ${f(EARLIEST)}) / ${f(STEP)}), ripened(floor(all.w / ${f(EARLIEST)}) / ${f(STEP)}));
    }
    void root(vec2 p) {
        best = 10000.0;
        for (int i = 0; i < ${NEAR}; i++) {
            float n = mod(floor(all[i / 3] / (i - i / 3 * 3 == 0 ? 1.0 : i - i / 3 * 3 == 1 ? 64.0 : 4096.0)), 64.0);
            if (n < 0.5)
                break;
            vec4 line = lines[int(n) - 1], kind = kinds[int(n) - 1];
            vec2 way = line.zw - line.xy, q = p - line.xy;
            float size = length(way);
            way /= size;
            float along = dot(q, way), across = way.x * q.y - way.y * q.x, u = clamp(along / size, 0.0, 1.0);
            float away = length(q - way * size * u);
            if (away < best - 0.05) {
                best = away;
                run = kind.x + u * size;
                flow = vec2(across, kind.x + along);
            }
            ${each}
        }
    }
    // how far the goo at this point is on its way from nothing (0) over closed (1) to dry (1.75)
    float ripe() {
        float late = run / ${f(LENGTH)} / panel.w * ${f(ALONG)} + best / ${f(DISTANCE)} / panel.w * ${f(ASIDE)} +
            (vn(vec2(run / 60.0, sign(flow.x) * 3.0 + time.y)) - 0.5) * 0.22 * smoothstep(4.0, 60.0, best);
        // the last corners do not keep the rest waiting
        return ripened(late < 1.0 ? late : min(1.0 + (late - 1.0) * 0.5, ${f(LAST)}));
    }
`;

/** The height picture. pill: the button it comes out of, which it never covers. */
export const Root = shaderEffect('VenomRoot', {...SHARED, pill: 4}, `
    vec2 c = ${POINT}, p = c * fit;
    float out_ = clamp(box(c, pill, 14.0) * place.w + 0.5, 0.0, 1.0);
    if (out_ <= 0.0 || c.x < -20.0 || c.x > panel.x + 20.0 || c.y > panel.y + 20.0) {
        cogl_color_out = vec4(0.0, 0.0, 0.5, 0.0);
    } else if (look(p).y >= 1.75) {
        cogl_color_out = picture(0.0, clamp((time.z - box(c, vec4(0.0, 0.0, panel.xy), panel.z)) * place.w + 0.5, 0.0, 1.0) * out_, 1.0, 0.0);
    } else {
        root(p);
        twigs();
        float ripe_ = ripe(), closed = clamp(ripe_, 0.0, 1.0), wet = 1.0 - smoothstep(1.0, 1.75, ripe_);
        // it takes hold of the edge in places before it fills it
        float inside = time.z - box(c, vec4(0.0, 0.0, panel.xy), panel.z) - (1.0 - smoothstep(0.5, 1.2, ripe_)) * 26.0 * vn(c / 24.0);
        float cover = 0.0, height = 0.0;
        if (ripe_ > 0.0 && inside > -2.0) {
            vec2 on = vec2(flow.x * 1.25 + 9.0 * sin(flow.y / 70.0), flow.y * 0.8);
            float d = inside * place.w;
            if (closed < 1.0) {
                float m = holes(on / vec2(44.0, 105.0) + time.y * 17.0, closed);
                d = min(d, m / clamp(length(vec2(dFdx(m), dFdy(m))), 0.0001, 0.07 / place.w));
            }
            cover = clamp(d + 0.5, 0.0, 1.0);
            if (wet > 0.0) {
                float cord = fbm(vec2(on.x / 23.0 + 0.6 * vn(on / vec2(150.0, 70.0)), on.y / 180.0 + time.y)), fine = vn(on / vec2(6.3, 110.0));
                height = ((1.0 - exp(-max(d, 0.0) / place.w / 6.0)) * 10.0 + cord * 30.0 + fine * 3.0) * (0.10 + 0.90 * wet) * cover;
            }
        }
        cogl_color_out = picture(max(height, strands.x) * out_, max(cover, strands.y) * out_, (1.0 - wet) * (1.0 - strands.y), 0.0);
    }
`, `${shapes}${SKIN}
    // how much of a branch is left: it is gone once the flesh has closed over it
    float left_(float at) {
        return 1.0 - smoothstep(0.8, 1.35, ((time.x - ${f(START)}) / ${f(SPREAD)} - at / ${f(LENGTH)} / panel.w * ${f(ALONG)}) / ${f(SPOT)});
    }
    ${root(`
            float at = kind.x + u * size, ahead = time.w - at;
            if (ahead > 0.0 && away < 34.0) {
                float w = mix(kind.y, kind.z, u) * sqrt(clamp(ahead / 46.0, 0.0, 1.0)) * (1.0 + 0.5 * kind.w * smoothstep(0.1, 0.3, time.x)) * left_(at);
                float wave = (sin(u * size / 23.0 + kind.x) * 2.4 + sin(u * size / 61.0 + line.y) * 4.0) * sin(3.1416 * u);
                float d = u > 0.0 && u < 1.0 ? abs(across - wave) : away;
                if (d < w + 1.0)
                    strands = max(strands, thread(d, w) + vec2(vn(vec2(across / max(w, 0.1) * 2.5, at * 0.04)) * min(w, 5.0) * 0.8, 0.0));
            }`)}
    // twigs along the nearest branch, as slime mould feels its way
    void twigs() {
        if (best > 60.0)
            return;
        float side = sign(flow.x), y = flow.y, x = abs(flow.x);
        for (int i = 0; i < 2; i++) {
            float n = floor(y / 68.0) - float(i);
            vec2 one = h2(vec2(n * 3.1 + side, time.y)), two = h2(vec2(n + 31.0, time.y + side * 5.0));
            float at = (n + one.x) * 68.0, there = clamp((time.w - at) / 150.0, 0.0, 1.0) * left_(at);
            if (there < 0.03 || run < flow.y - 1.0)
                continue;
            float turn = mix(0.4, 1.1, one.y), size = mix(18.0, 58.0, two.x) * there;
            vec2 way = vec2(cos(turn), sin(turn)), q = vec2(y - at, x);
            float t = dot(q, way) / size;
            if (t > 0.0 && t < 1.0)
                strands = max(strands, thread(abs(way.x * q.y - way.y * q.x - (two.y - 0.5) * 20.0 * t * (1.0 - t)), 2.6 * (1.0 - t) + 0.5));
            float fork = turn + (two.y - 0.5) * 1.8;
            q -= way * size * 0.55;
            way = vec2(cos(fork), sin(fork));
            t = dot(q, way) / size / 0.45;
            if (t > 0.0 && t < 1.0)
                strands = max(strands, thread(abs(way.x * q.y - way.y * q.x), 1.5 * (1.0 - t) + 0.4));
        }
    }
`, never);

/** What shows of the panel: where the flesh has dried. */
export const Dried = shaderEffect('VenomDried', SHARED, `
    vec2 c = ${POINT};
    vec2 there = look(c * fit);
    float shown = step(1.06, there.y);
    if (shown < 0.5 && there.x > 1.0) {
        root(c * fit);
        shown = smoothstep(1.0, 1.06, ripe());
    }
    cogl_color_out *= shown * clamp(0.5 - box(c, vec4(0.0, 0.0, panel.xy), panel.z) * place.w, 0.0, 1.0);
`, `${shapes}${NOISE}${root()}`, never);
