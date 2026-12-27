// Venom's GitHub panel in numbers: a root that grows out of the button and forks like a commit graph, and the flesh that
// fills in between its branches. In logical pixels from the panel's top left corner. No GNOME in here.
import {clamp, ease, mix} from './strand.js';
import {NORMAL} from './web.js';

const between = (a, b) => mix(a, b, Math.random());
const far = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** How many branches the root has at most; and which of them are near: a grid over the panel, up to NEAR for each cell. */
export const BRANCHES = 48, GRID = {width: 22, height: 13}, NEAR = 9;
const EACH = 64;            // three branches to a number
/** A cell's fourth number: when the flesh gets to its first point and to its last, in steps, the last one times EARLIEST. */
export const STEP = 100, EARLIEST = 1024;
const SLACK = 0.18, PROBES = 5;     // what the shader's noise adds, and what lies between the points looked at

// In seconds: when the flesh sets off, how long it needs to get everywhere, when all is dry, and what counts while closing.
export const START = 0.10, SPREAD = 0.33, END = 0.86, HEALED = 0.62;
const SHUT = 0.52, BACK = 1.7;
/** How far the flesh is behind, for a branch's whole length and for DISTANCE away from it; and how long one spot takes. */
export const ALONG = 0.62, ASIDE = 0.34, DISTANCE = 95, SPOT = 0.34, LAST = 1.35;
/** The size it was drawn at. */
const DRAWN = {width: 1412, height: 826};
/** The longest way along the root there. */
export const LENGTH = 1500;

/** How far the root has grown, as a share of its whole length: a lunge, a moment of feeling its way, then the rest. */
export const grown = f => 1.1 * (f < 0.06 ? f / 0.06 * 0.16 : f < 0.12 ? 0.16 + (f - 0.06) / 0.06 * 0.2 : 0.36 + ease(0.12, 0.26, f) * 0.64);

/** How late the flesh is at a point so far along the root and so far from it, for a root of `size`. */
export function lateness(run, away, size) {
    const late = run / LENGTH / size * ALONG + away / DISTANCE / size * ASIDE;
    return late < 1 ? late : Math.min(1 + (late - 1) * 0.5, LAST);
}

/** How far a point is from the line between a and b. */
export function apart([x, y], a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const u = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1));
    const ex = x - a[0] - dx * u, ey = y - a[1] - dy * u;
    return Math.sqrt(ex * ex + ey * ey);
}

export class Graft {
    /** The panel's size, and where the root comes out of its button. */
    constructor(box) {
        this.front = 0;
        this.swell = 0;
        this._speed = 0;
        this.opening = false;
        this._grow(box);
    }

    // grown afresh every time
    _grow({width, height, root}) {
        this.seed = between(1, 60);
        const size = this.size = Math.sqrt(width * height / (DRAWN.width * DRAWN.height));
        const [X, Y] = root, j = n => between(-n, n) * size;
        // -1 is the panel's left edge, 0 the button, 1 the right edge; down from 0 to 1
        const at = (side, down) => [side < 0 ? X * (1 + side) : X + (width - X) * side, height * down];
        const near = (x, down) => [X + x * size, height * down];
        const main = [[X, Y], near(-14 + j(8), 0.069), near(10 + j(10), 0.207), near(-8 + j(12), 0.377), near(12 + j(10), 0.558),
            near(-6 + j(10), 0.752), near(j(10), 0.967)];
        const wild = ([x, y], n) => [x + j(n), y];
        const branches = this.branches = [];
        const lane = (points, run, thick) => points.slice(1).forEach((b, i) => {
            const a = points[i], thin = 3.5;
            branches.push({a, b, run, lane: true, thick: [mix(thick, thin, i / points.length), mix(thick, thin, (i + 1) / points.length)]});
            run += far(a, b);
        });
        const until = n => main.slice(1, n + 1).reduce((sum, point, i) => sum + far(main[i], point), 0);
        lane(main, 0, 15);
        lane([main[1], wild(at(-0.32, 0.122), 20), wild(at(-0.54, 0.238), 16), wild(at(-0.58, 0.461), 16), wild(at(-0.52, 0.679), 16),
            wild(at(-0.25, 0.849), 20), main[6]], until(1), 9);
        lane([main[2], wild(at(0.21, 0.255), 20), wild(at(0.43, 0.352), 20), wild(at(0.48, 0.534), 16), wild(at(0.44, 0.728), 16),
            wild(at(0.25, 0.885), 20)], until(2), 9);
        lane([main[1], wild(at(0.20, 0.054), 30), wild(at(0.48, 0.098), 20), wild(at(0.72, 0.207), 20), wild(at(0.80, 0.42), 16),
            wild(at(0.79, 0.66), 16), wild(at(0.70, 0.88), 20)], until(1), 7);
        lane([main[1], wild(at(-0.42, 0.075), 20), wild(at(-0.80, 0.18), 16), wild(at(-0.84, 0.50), 12), wild(at(-0.78, 0.86), 16)], until(1), 7);
        // the side branches, the longest gaps first
        const spots = branches.flatMap(line => {
            const n = far(line.a, line.b);
            return n < 60 * size ? [] : [-1, 1].flatMap(side => (n > 190 * size ? [between(0.1, 0.4), between(0.6, 0.9)]
                : [between(0.25, 0.75)]).map(u => ({line, n, side, u})));
        }).sort((a, b) => b.n - a.n);
        for (const {line: {a, b, run}, n, side, u} of spots.slice(0, BRANCHES - branches.length)) {
            const from = [mix(a[0], b[0], u), mix(a[1], b[1], u)], reach = between(90, 215) * size;
            const way = Math.atan2(b[1] - a[1], b[0] - a[0]) + side * between(0.65, 1.15), edge = 14;
            branches.push({a: from, run: run + u * n, lane: false, thick: [4.6, 1.1],
                b: [clamp(from[0] + Math.cos(way) * reach * 1.35, edge, width - edge), clamp(from[1] + Math.sin(way) * reach * 0.75, edge, height - edge)]});
        }
        this.lines = Array.from({length: BRANCHES}, (_, i) => branches[i] ? [...branches[i].a, ...branches[i].b] : [0, 0, 0, 0]).flat();
        this.kinds = Array.from({length: BRANCHES}, (_, i) => {
            const {run, lane: main_, thick} = branches[i] ?? {run: 0, lane: false, thick: [0, 0]};
            return [run, ...thick, main_ ? 1 : 0];
        }).flat();
        this.near = this._near(width, height);
    }

    // for each cell the branches that can be the nearest somewhere in it, always in the same order: where two meet, both are
    // as near, and the first one has it
    _near(width, height) {
        const cell = [width / GRID.width, height / GRID.height], half = Math.hypot(...cell) / 2, all = [];
        for (let y = 0; y < GRID.height; y++) {
            for (let x = 0; x < GRID.width; x++) {
                const middle = [(x + 0.5) * cell[0], (y + 0.5) * cell[1]];
                const away = this.branches.map(({a, b}) => apart(middle, a, b)), reach = Math.min(...away) + 2 * half;
                let some = away.flatMap((d, i) => d <= reach ? [i + 1] : []);
                const points = Array.from({length: PROBES ** 2}, (_, i) => [(x + i % PROBES / (PROBES - 1)) * cell[0], (y + Math.floor(i / PROBES) / (PROBES - 1)) * cell[1]]);
                if (some.length > NEAR) {       // a crowd: first those that are the nearest to one of the points
                    const wins = new Map(some.map(i => [i, 0]));
                    for (const point of points) {
                        const [first] = some.map(i => [apart(point, this.branches[i - 1].a, this.branches[i - 1].b), i]).sort((a, b) => a[0] - b[0]);
                        wins.set(first[1], wins.get(first[1]) + 1);
                    }
                    some = some.sort((a, b) => wins.get(b) - wins.get(a) || away[a - 1] - away[b - 1]).slice(0, NEAR).sort((a, b) => a - b);
                }
                for (let i = 0; i < NEAR; i += 3)
                    all.push((some[i] ?? 0) + (some[i + 1] ?? 0) * EACH + (some[i + 2] ?? 0) * EACH * EACH);
                const times = points.map(point => this._late(point, some));
                all.push(Math.max(0, Math.floor((Math.min(...times) - SLACK) * STEP)) + Math.ceil((Math.max(...times) + SLACK) * STEP) * EARLIEST);
            }
        }
        return all;
    }

    // how late the flesh is at a point with these branches near
    _late(point, some) {
        let best = Infinity, run = 0;
        for (const i of some) {
            const {a, b, run: from} = this.branches[i - 1], d = apart(point, a, b);
            if (d < best - 0.05) {
                best = d;
                run = from + Math.sqrt(Math.max(0, far(a, point) ** 2 - d * d));
            }
        }
        return lateness(run, best, this.size);
    }

    /** `box` as for the constructor: a root from rest is a new one. */
    open(box) {
        if (this.opening)
            return;
        if (this.front === 0 && this._used)
            this._grow(box);
        this.opening = this._used = true;
    }

    close() {
        this.opening = false;
        this.front = Math.min(this.front, HEALED);
    }

    /** Whether any of the panel shows yet. */
    get bare() {
        return this.front < START + SPREAD * SPOT;
    }

    get rests() {
        return this.front === (this.opening ? END : 0) && Math.abs(this.swell) < 0.05 && Math.abs(this._speed) < 5;
    }

    /** `dt` seconds of goo time; whether it still moves. */
    step(dt) {
        if (this.rests)
            return false;
        for (let left = dt / NORMAL; left > 1e-9; left -= 0.002)
            this._step(Math.min(left, 0.002));
        return !this.rests;
    }

    _step(dt) {
        const was = this.front;
        this.front = this.opening ? Math.min(END, was + dt) : Math.max(0, was - dt * BACK);
        if (was < SHUT && this.front >= SHUT)
            this._speed += 240;         // it closes up
        this._speed += (-this.swell * 5200 - this._speed * 105) * dt;
        this.swell += this._speed * dt;
    }
}
