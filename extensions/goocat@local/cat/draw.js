// SPDX-License-Identifier: GPL-3.0-or-later
// Turns a pose into a list of flat shapes. The body is round pieces in space, seen a little from above and poured into
// one outline (a smooth union, the way real goo joins). No GNOME and no browser in here; paint-*.js does the painting.
const {sin, cos, sqrt, max, min, hypot, floor, ceil, PI} = Math;
const TAU = PI * 2;
const TILT = 0.36, ST = sin(TILT), CT = cos(TILT);

// Two cats of our own on the same bones. Ink is the dark theme's, Snow the light one's.
const SHAPE = {rimWidth: 1.5, head: 10.4, wide: 1.05, torso: 7, leg: 2.7, ear: 1.4, tail: 1.9, tip: 1, eyeSize: 3.3};
export const LOOKS = {
    ink: {...SHAPE, label: 'Ink', body: '#101014', rim: '#f4f4f6', line: '#4a4a55', eye: '#f7f7f2'},
    snow: {...SHAPE, label: 'Snow', body: '#f7f7f5', rim: '#17171b', line: '#b4b4c0', eye: '#17171b'},
};

const mul = (a, b) => [0, 1, 2].flatMap(r => [0, 1, 2].map(c => a[r * 3] * b[c] + a[r * 3 + 1] * b[c + 3] + a[r * 3 + 2] * b[c + 6]));
const rx = a => [1, 0, 0, 0, cos(a), -sin(a), 0, sin(a), cos(a)];
const ry = a => [cos(a), 0, sin(a), 0, 1, 0, -sin(a), 0, cos(a)];
const rz = a => [cos(a), -sin(a), 0, sin(a), cos(a), 0, 0, 0, 1];
const turn = (m, [x, y, z]) => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];

/** Where everything is: pieces [x1, y1, r1, x2, y2, r2] on screen by group, and the head's frame. */
export function bones(p, look) {
    const root = ry(p.yaw);
    const flat = 1 - p.melt * 0.9, spread = 1 + p.melt * 0.45, wide = 1 / sqrt(p.squash);
    const place = v => {
        const [x, y, z] = turn(root, v);
        return [x * spread * wide, (y + p.up) * p.squash * flat, z * spread * wide];
    };
    const screen = ([x, y, z]) => [x, -y * CT + z * ST, z * CT + y * ST];     // right, down, towards you
    const thin = r => r * (1 - p.melt * 0.62);
    const groups = {body: [], head: [], tail: [], fl: [], fr: [], bead: []}, depth = {};
    // `dome`: the head keeps its shape while the rest melts
    const add = (group, a, ra, b = a, rb = ra) => {
        const [x1, y1] = screen(a), [x2, y2] = screen(b), size = group === 'head' ? r => r + (thin(r) - r) * (1 - p.dome) : thin;
        groups[group].push([x1, y1, size(ra), x2, y2, size(rb)]);
    };

    const T = look.torso, L = look.leg;
    const pelvis = place([p.px, p.py, p.pz]), chest = place([p.cx, p.cy, p.cz]), head = place([p.hx, p.hy, p.hz]);
    add('body', pelvis, T, chest, T * 0.94);
    add('body', chest, T * 0.86, head, look.head * 0.55);
    for (const [leg, x, y, z, from] of [['bl', 4.6, 0, 0, 'p'], ['br', -4.6, 0, 0, 'p'], ['fl', 4, -1, 1, 'c'], ['fr', -4, -1, 1, 'c']]) {
        const hip = [p[from + 'x'] + x, p[from + 'y'] + y - 2, p[from + 'z'] + z];
        const paw = [p[leg + 'x'], p[leg + 'y'] + L - 3, p[leg + 'z']];
        const knee = [(hip[0] + paw[0]) / 2 + x * 0.18, (hip[1] + paw[1]) / 2, (hip[2] + paw[2]) / 2 + (from === 'p' ? 1.6 : -0.6)];
        const [h, k, f] = [hip, knee, paw].map(place), toe = place([paw[0], paw[1] - 0.2, paw[2] + 1.9]);
        const group = from === 'c' && p[leg + 'y'] > 7 ? leg : 'body';
        add(group, h, from === 'p' ? T * 0.62 : T * 0.5, k, L * 1.06);
        add(group, k, L * 1.06, f, L * 0.95);
        add(group, f, L, toe, L * 0.92);
        depth[leg] = screen(f)[2];
    }

    let at = [p.px, p.py + T * 0.3, p.pz - T * 0.72], before = place(at), last = before;
    const N = 7;
    for (let i = 0; i < N; i++) {
        const up = p.tl + p.tc * i, side = p.ts + p.tsc * i + sin(p.tp - i * 0.65) * p.tw * (0.4 + i * 0.22);
        at = [at[0] + sin(side) * cos(up) * 4.1, at[1] + sin(up) * 4.1, at[2] - cos(side) * cos(up) * 4.1];
        const next = place(at);
        next[1] = max(next[1], look.tail * flat);
        const r = k => look.tail * (1.35 - 0.75 * k / N);
        add('tail', last, r(i), next, r(i + 1));
        last = next;
    }
    add('tail', last, look.tip);
    depth.tail = (screen(last)[2] + screen(before)[2]) / 2;

    if (p.bead > 0.1) {
        const at = place([p.beadx, p.beady, p.beadz]);
        add('bead', at, p.bead);
        depth.bead = screen(at)[2];
    }

    const frame = mul(root, mul(mul(ry(p.hyaw), rx(p.hpitch)), rz(p.hroll)));
    const skull = v => {
        const o = turn(frame, v);
        return [head[0] + o[0], max(head[1] + p.melt * (5 + p.dome * 5) + o[1] * (flat * 0.75 + 0.25 + p.dome * (0.75 - flat * 0.75)), 1.5), head[2] + o[2]];
    };
    const H = look.head, W = look.wide;
    add('head', skull([-H * (W - 0.86), 0, 0]), H * 0.88, skull([H * (W - 0.86), 0, 0]), H * 0.88);
    add('head', skull([-H * 0.36 * W, -H * 0.3, H * 0.24]), H * 0.6, skull([H * 0.36 * W, -H * 0.3, H * 0.24]), H * 0.6);
    add('head', skull([0, -H * 0.3, H * 0.66]), H * 0.4);       // muzzle
    for (const [side, back] of [[1, p.earL], [-1, p.earR]]) {
        const long = H * 0.92 * look.ear * (1 - back * 0.28);
        const root0 = [side * H * 0.56 * W, H * 0.56, 0];
        const tip = [root0[0] + side * long * (0.3 + back * 0.55), root0[1] + long * (0.95 - back * 0.45), -long * back * 0.6];
        add('head', skull(root0), H * 0.36, skull(tip), H * 0.07);
    }
    if (p.melt > 0.01) {
        // it spreads out in uneven lobes
        for (let i = 0; i < 9; i++) {
            const a = i / 9 * TAU + 0.3, far = 1 + 0.16 * sin(i * 2.4), r = (3 + sin(i * 1.7) * 0.8) * p.melt;
            const at = screen([cos(a) * 23 * far * p.melt, 0.6, sin(a) * 23 * far * p.melt]), half = [at[0] * 0.35, at[1] * 0.35];
            groups.body.push([at[0], at[1], r, half[0], half[1], r * 1.7]);
        }
    }
    const mid = [0, 1, 2].map(i => (pelvis[i] + chest[i]) / 2);
    depth.body = screen(mid)[2]; depth.head = screen(head)[2];
    return {groups, depth, head, skull, frame, screen, pelvis, chest, tip: last};
}

const JOIN = 3;             // how far two pieces reach for each other
const FAR = 1e3, CELL = 1.5;
const join = (a, b) => {
    const h = JOIN - Math.abs(a - b);
    return min(a, b) - (h > 0 ? h * h / (4 * JOIN) : 0);
};

/** Each group's field on one grid just big enough for the cat, and all of them joined. */
function sample(groups, room) {
    let [x0, y0, x1, y1] = [1e9, 1e9, -1e9, -1e9];
    for (const [a, b, r, c, d, s] of Object.values(groups).flat()) {
        x0 = min(x0, a - r, c - s); x1 = max(x1, a + r, c + s); y0 = min(y0, b - r, d - s); y1 = max(y1, b + r, d + s);
    }
    room += CELL * 2;
    x0 -= room; y0 -= room;
    const w = ceil((x1 + room - x0) / CELL) + 1, h = ceil((y1 + room - y0) / CELL) + 1;
    const all = {x0, y0, w, h, v: new Float32Array(w * h).fill(FAR)}, reach = room + JOIN, fields = {};
    for (const name in groups) {
        if (!groups[name].length)
            continue;
        const v = new Float32Array(w * h).fill(FAR);
        for (const piece of groups[name]) {         // only near the piece: further out it changes nothing we draw
            const [a, b, r, c, d, s] = piece, big = max(r, s) + reach, dx = c - a, dy = d - b, l = dx * dx + dy * dy;
            const i0 = max(0, floor((min(a, c) - big - x0) / CELL)), i1 = min(w - 1, ceil((max(a, c) + big - x0) / CELL));
            const j0 = max(0, floor((min(b, d) - big - y0) / CELL)), j1 = min(h - 1, ceil((max(b, d) + big - y0) / CELL));
            for (let j = j0; j <= j1; j++) {
                const y = y0 + j * CELL;
                for (let i = i0; i <= i1; i++) {
                    const x = x0 + i * CELL, t = l < 1e-6 ? 0 : max(0, min(1, ((x - a) * dx + (y - b) * dy) / l));
                    v[j * w + i] = join(v[j * w + i], hypot(x - a - dx * t, y - b - dy * t) - r - (s - r) * t);
                }
            }
        }
        fields[name] = {x0, y0, w, h, v};
        for (let i = 0; i < v.length; i++)
            all.v[i] = join(all.v[i], v[i]);
    }
    return {all, fields};
}

function valueAt({x0, y0, w, v}, x, y) {
    const u = (x - x0) / CELL, t = (y - y0) / CELL, i = floor(u), j = floor(t), a = u - i, b = t - j, k = j * w + i;
    return (v[k] * (1 - a) + v[k + 1] * a) * (1 - b) + (v[k + w] * (1 - a) + v[k + w + 1] * a) * b;
}

/** Closed outlines where the field equals `level` (marching squares). */
export function outline({x0, y0, w, h, v}, level) {
    const next = new Map(), where = new Map();
    const cut = (i, j, down) => {           // the crossing on a cell side, named by the side
        const key = (j * w + i) * 2 + down;
        if (!where.has(key)) {
            const a = v[j * w + i] - level, b = (down ? v[(j + 1) * w + i] : v[j * w + i + 1]) - level, t = a / (a - b);
            where.set(key, [x0 + (i + (down ? 0 : t)) * CELL, y0 + (j + (down ? t : 0)) * CELL]);
        }
        return key;
    };
    for (let j = 0; j < h - 1; j++) {
        for (let i = 0; i < w - 1; i++) {
            const a = v[j * w + i] < level, b = v[j * w + i + 1] < level, c = v[(j + 1) * w + i + 1] < level, d = v[(j + 1) * w + i] < level;
            if (a === b && b === c && c === d)
                continue;
            // inside is always on the same hand, so every side is left once and entered once
            const out = [], into = [];
            if (a !== b) (a ? out : into).push(cut(i, j, 0));
            if (b !== c) (b ? out : into).push(cut(i + 1, j, 1));
            if (c !== d) (c ? out : into).push(cut(i, j + 1, 0));
            if (d !== a) (d ? out : into).push(cut(i, j, 1));
            if (out.length === 2 && a)      // a saddle: cut the two inside corners apart
                into.reverse();
            for (let k = 0; k < out.length; k++)
                next.set(into[k], out[k]);
        }
    }
    const loops = [];
    while (next.size) {
        const loop = [], start = next.keys().next().value;
        for (let key = start; next.has(key);) {
            loop.push(where.get(key));
            const to = next.get(key);
            next.delete(key);
            key = to;
        }
        if (loop.length > 5)
            loops.push(loop);
    }
    return loops;
}

const ring = (cx, cy, a, b, n = 18) => Array.from({length: n}, (_, i) => [cx + cos(i / n * TAU) * a, cy + sin(i / n * TAU) * b]);

/**
 * Everything to paint for `pose`, back to front, with (0, 0) on the floor under the cat and y down:
 * {paths, fill, stroke, width, alpha, closed}.
 */
export function shapes(p, look) {
    const list = [], b = bones(p, look), {groups, depth, screen} = b;
    const fill = (paths, color, alpha = 1) => list.push({paths, fill: color, alpha, closed: true});
    const line = (path, color, width, alpha = 1) => list.push({paths: [path], stroke: color, width, alpha, closed: false});

    // shadow
    const a = screen([b.pelvis[0], 0, b.pelvis[2]]), c = screen([b.chest[0], 0, b.chest[2]]);
    const high = max(0, 1 - p.up * 0.05), long = hypot(c[0] - a[0], c[1] - a[1]) / 2;
    for (const [grow, alpha] of [[5, 0.07], [2.5, 0.09], [0, 0.12]])
        fill([ring((a[0] + c[0]) / 2, (a[1] + c[1]) / 2 + 1, (long + look.torso + 1.5 + grow + p.melt * 8) * high, (look.torso * 0.55 + grow * 0.6 + Math.abs(c[1] - a[1]) / 2) * high, 24)],
            '#000000', alpha);

    const {all, fields} = sample(groups, look.rimWidth);
    const solid = loops => loops.filter(l => l.length > (p.bead ? 8 : 14));     // no pinholes where the tail nearly touches
    fill(solid(outline(all, look.rimWidth)), look.rim);
    fill(solid(outline(all, 0)), look.body);

    // where one part passes in front of another, a soft line keeps it readable
    if (p.melt < 0.5) {
        const order = Object.keys(fields).sort((m, n) => depth[m] - depth[n]);
        for (let i = 1; i < order.length; i++) {
            const front = order.slice(i + 1), back = order.slice(0, i);
            for (const loop of outline(fields[order[i]], 0)) {
                let run = [];
                const hidden = loop.map(([x, y]) => valueAt(all, x, y) > -1.6 ||
                    back.every(g => valueAt(fields[g], x, y) > -0.5) || front.some(g => valueAt(fields[g], x, y) < 0.3));
                const from = max(0, hidden.indexOf(true));
                for (let k = 0; k <= loop.length; k++) {
                    const n = (from + k) % loop.length;
                    if (k < loop.length && !hidden[n]) {
                        run.push(loop[n]);
                    } else if (run.length) {
                        if (run.length > 4)
                            line(run, look.line, 0.8, 0.9 * (1 - p.melt * 2));
                        run = [];
                    }
                }
            }
        }
    }

    face(p, look, b, fill, line, list);
    effects(p, look, b, fill, line);
    return list;
}

function face(p, look, {skull, frame, screen}, fill, line, strokes) {
    const H = look.head, W = look.wide;
    // a drawing on the skin at `at` (head space): flat shapes laid on the surface, so they foreshorten as the head turns
    const patch = at => {
        const n = turn(frame, at), l = hypot(...at), towards = (n[1] * ST + n[2] * CT) / l;
        const side = [at[2], 0, -at[0]], sl = hypot(...side) || 1, u = side.map(k => k / sl);
        const v = [at[1] * u[2] - at[2] * u[1], at[2] * u[0] - at[0] * u[2], at[0] * u[1] - at[1] * u[0]].map(k => k / l);
        return {seen: towards > 0.12, to: (x, y) => {
            const [sx, sy] = screen(skull([0, 1, 2].map(i => at[i] + u[i] * x + v[i] * y)));
            return [sx, sy];
        }};
    };
    const oval = (s, x, y, a, b, n) => ring(x, y, a, b, n).map(q => s.to(...q));
    const S = look.eyeSize;
    for (const side of [1, -1]) {
        const s = patch([side * H * 0.46 * W, -H * 0.02, H * 0.84]);
        if (!s.seen)
            continue;
        const open = p.open * (1 - p.smile);
        if (p.wince > 0.5) {                // squeezed shut
            line([[0.8, 0.75], [-0.6, 0], [0.8, -0.75]].map(([x, y]) => s.to(x * S * side, y * S)), look.eye, 1.25);
            strokes.at(-1).sharp = true;
        } else if (open < 0.16) {           // shut: a contented curve up, or a sleepy one down
            const bend = p.smile > 0.5 ? 1 : -1;
            line(Array.from({length: 9}, (_, i) => {
                const k = i / 4 - 1;
                return s.to(k * S * 0.92, bend * S * 0.5 * (1 - k * k) - bend * S * 0.2);
            }), look.eye, 1.15);
        } else {
            const h = S * 0.78 * min(1, open), dx = p.lookx * S * 0.3, dy = p.looky * S * 0.3;
            fill([ring(0, 0, 1, 1, 24).map(([x, y]) => s.to(dx + x * S * 1.08, dy + y * h * (1 - 0.28 * x * x) + x * side * S * 0.22))], look.eye);
        }
    }
    const m = patch([0, -H * 0.36, H * 0.9]);
    if (m.seen) {
        if (p.mouth > 0.08) {
            fill([oval(m, 0, -H * 0.1 * p.mouth, H * 0.2, H * 0.25 * p.mouth, 20)], '#e06a86');
            fill([oval(m, 0, -H * 0.2 * p.mouth, H * 0.12, H * 0.1 * p.mouth, 12)], '#f7a3b4');
        }
        fill([[[-1, 0.5], [0, 0.72], [1, 0.5], [0, -0.55]].map(([x, y]) => m.to(x * H * 0.085, y * H * 0.085 + H * 0.12))], look.line);
    }
}

function effects(p, look, {head, screen, skull, tip}, fill, line) {
    const frac = v => v - floor(v);
    if (p.ripple > 0.02) {                  // the floor gives a little, as if it were goo too
        const [x, y] = screen([0, 0, 2]);
        for (const lag of [0, 0.45]) {
            const k = frac(p.fx - lag), far = 15 + k * 13;
            if (p.fx >= lag)
                line([...ring(x, y, far, far * 0.42, 30), [x + far, y]], look.rim, 1.1, sin(k * PI) * 0.75 * p.ripple);
        }
    }
    if (p.bubble > 0.02) {                  // at the mouth, then on its own way up
        const [x, y] = screen(skull([0, -look.head * 0.45, look.head * 1.05])), r = 6.4 * p.bubble;
        const cx = x + (x < screen(head)[0] - 1 ? -1 : 1) * (r * 1.1 + p.rise * 7) + sin(p.rise * 7) * 2, cy = y - r * 0.3 - p.rise * 21;
        fill([ring(cx, cy, r, r, 24)], look.rim, 0.16);
        line([...ring(cx, cy, r, r, 24), [cx + r, cy]], look.rim, 1);
        line(Array.from({length: 5}, (_, i) => [cx + cos(3.5 + i * 0.2) * r * 0.62, cy + sin(3.5 + i * 0.2) * r * 0.62]), look.rim, 1, 0.8);
    }
    if (p.pop > 0.02) {
        const [x, y] = screen(skull([0, -look.head * 0.45, look.head * 1.05])), cx = x + (x < screen(head)[0] - 1 ? -14 : 14) + 1.3, cy = y - 23;
        for (let i = 0; i < 7; i++) {
            const a = i / 7 * TAU + 0.2, far = 6 + p.fx * 5;
            fill([ring(cx + cos(a) * far, cy + sin(a) * far, 1, 1, 8)], look.rim, p.pop);
        }
    }
    if (p.seek > 0.02) {                    // its tail is an aerial, and finds nothing
        const [x, y] = screen(tip);
        for (const side of [1, -1]) {
            for (const [far, alpha] of [[6, 0.9], [10, 0.5]])
                line(Array.from({length: 7}, (_, i) => [x + side * cos((i / 6 - 0.5) * 1.5) * far, y + sin((i / 6 - 0.5) * 1.5) * far]), look.rim, 1.1, alpha * p.seek);
        }
    }
}

/** The toy: a ball of yarn at (0, 0), turned by `angle`. */
export function yarn(angle, color = '#8fd8f2', dark = '#3b7d95') {
    const R = 7, list = [
        {paths: [ring(0, 0.5, 8, 2.6)], fill: '#000000', alpha: 0.18, closed: true},
        {paths: [ring(0, -R, R, R, 24)], fill: color, alpha: 1, closed: true},
    ];
    for (const [tilt, offs] of [[0, [-3.6, 0, 3.6]], [1.15, [-2, 2]]]) {
        for (const o of offs) {
            const half = sqrt(R * R - o * o) * 0.93, a = angle + tilt;
            const path = Array.from({length: 9}, (_, i) => {
                const u = i / 4 - 1, x = u * half, y = o + (1 - u * u) * 1.6;
                return [x * cos(a) - y * sin(a), -R + x * sin(a) + y * cos(a)];
            });
            list.push({paths: [path], stroke: dark, width: 0.8, alpha: 0.8, closed: false});
        }
    }
    return list;
}
