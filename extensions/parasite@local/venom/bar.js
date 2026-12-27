// Venom's top bar in numbers, free of GNOME. Three things move, each on its own, and every change of style is some of them:
// the pills (hauled in to the island, or the bar torn in two and pulled to the corners), the slab under the pills round the
// island, and the rind along the edge of the screen. In logical pixels of the monitor, seconds as in the sample.
// bar-look.js draws it, panel.js puts it on the bar.
import {clamp, ease, held, keyed, mix, pad, spring} from './strand.js';

export const MOST = 17;             // pills at once, the island among them
export const ARMS = 40;             // strands drawn at once
export const DRIPS = 5;
export const LONG = 1.5;            // after which every change of style has come to rest
const SNUG = {grouped: true, capsule: true};        // the pills are round the island
const HAUL = [[0, 0], [0.17, 0.4], [0.3, 0.46], [0.5, 1.012], [0.58, 0.994], [0.7, 1]];
const PULL = [[[0.1, 0], [0.26, 0.3], [0.42, 0.42], [0.58, 1.012], [0.68, 0.997], [0.8, 1]],
    [[0.14, 0], [0.32, 0.3], [0.5, 0.44], [0.68, 1.01], [0.78, 0.997], [0.9, 1]]];       // left, right
const CREEP = [[0, 0], [0.12, 0.16], [0.24, 0.3], [0.46, 1.01], [0.56, 1]], SAG = [[0.2, 0], [0.5, 15], [0.62, 11], [0.86, -0.8], [0.98, 0]];
const VEINS = [[0, 0], [0.12, 220], [0.22, 330], [0.55, 1500], [0.9, 2300]], MASS = [[0.14, 0], [0.34, 300], [0.72, 1500], [1.05, 2700]];
const ROUND = 2160;                 // what those two were made for: from the middle of the top to a lower corner
const [RAW, SET] = [-0.2, 1.5];     // how dry, from not at all to its very ends
const LATE = {slab: 0.3, rind: 0.1};        // while the pills are on their way

const toward = (value, target, step) => value < target ? Math.min(target, value + step) : Math.max(target, value - step);
const middle = ({x, w}) => x + w / 2;

export class Strip {
    /** A monitor's; `isle`: the island's left and right, `tall`: how high the bar is. */
    constructor({width, height, tall}, random = Math.random) {
        Object.assign(this, {width, height, tall, random, mode: null, pills: [], isle: [width / 2, width / 2], run: 9});
        this.seed = this._between(1, 60);
        this.stay = this.root = 0;
        this.travel = null;
        this.slab = {on: false, t: LONG, half: 0, from: 0, hang: 0, dry: RAW, was: RAW, wide: spring(0, 260, 30)};
        this.rind = {on: false, t: LONG, veins: 0, mass: 0, from: 0, dry: RAW, was: RAW};
        this.finger = {x: spring(0, 420, 38), out: spring(0, 420, 24, 0.004), push: spring(0, 900, 22, 0.01)};
        this.wave = 0;
        this.drips = [];
        this.ties = [];
    }

    _between(a, b) {
        return a + (b - a) * this.random();
    }

    /** The bar as it is laid out: `pills` as [{id, x, y, w, h}…], the island's edges, half of the slab's width. `jump`: at once. */
    set({mode, pills, isle, half}, jump = this.mode === null) {
        const old = new Map(this.pills.map(pill => [pill.id, pill])), turned = !jump && mode !== this.mode;
        const travel = turned && !!SNUG[mode] !== !!SNUG[this.mode];
        this.isle = isle;
        this.pills = pills.map(({id, x, y, w, h}) => {
            const pill = old.get(id) ?? {id, slip: spring(0, 260, 27), tug: spring(0, 520, 17), hover: spring(0, 420, 24, 0.004), push: spring(0, 900, 22, 0.01),
                wet: old.size && !jump ? 1 : 0, soak: old.size && !jump ? 1 : 0, at: x};
            if (jump)
                pill.slip.reset(0);
            else if (!travel && !this._travels(pill))
                pill.slip.value += pill.at - pill.tug.value - x - pill.slip.value;
            return Object.assign(pill, {x, y, w, h});
        }).sort((a, b) => a.x - b.x);
        if (half) {
            this.slab.wide.target = half;
            if (jump || !this.slab.half)
                this.slab.wide.reset(half);
        }
        if (jump)
            this._settle(mode);
        else if (turned)
            this._turn(mode, travel);
        this.mode = mode;
        this._place();
    }

    _travels({id}) {
        return this.travel?.from.has(id);
    }

    _settle(mode) {
        this.travel = null;
        this.stay = mode === 'grouped' ? 1 : 0;
        this.root = mode === 'spread' ? 1 : 0;
        for (const [name, on] of [['slab', mode === 'capsule'], ['rind', mode === 'bezel']])
            Object.assign(this[name], {on, t: LONG, from: 0, was: RAW});
        for (const pill of this.pills)
            pill.soak = 0;
    }

    _turn(mode, travel) {
        if (travel) {
            for (const pill of this.pills) {
                pill.start = pill.wet;
                pill.slip.reset(0);
                pill.tug.reset(0);
            }
            this.travel = {t: 0, snug: !!SNUG[mode], from: new Map(this.pills.map(({id, at}) => [id, at]))};
            this._tie();
        }
        for (const [name, on] of [['slab', mode === 'capsule'], ['rind', mode === 'bezel']]) {
            const each = this[name];
            if (each.on === on)
                continue;
            const {half, mass, veins, dry} = each;
            Object.assign(each, {on, t: on && travel ? -LATE[name] : 0, from: half ?? mass, ahead: veins, was: dry});
        }
        if (mode === 'capsule') {
            this.drips = Array.from({length: DRIPS}, (_, i) => ({at: (i + 0.5) / DRIPS * 2 - 1 + this._between(-0.09, 0.09), long: this._between(26, 74),
                since: this._between(0.34, 0.5), thick: this._between(2.6, 4.4)}));
        }
    }

    // what the pills are hauled by, or what the two halves tear
    _tie() {
        const few = clamp(Math.floor(ARMS / Math.max(1, this.pills.length)), 1, 3), {snug} = this.travel;
        this.ties = snug ? [] : [0, 1].flatMap(side => Array.from({length: 6}, (_, i) => ({side, at: (i + this._between(0.2, 0.8)) / 6,
            snap: this._between(...side ? [240, 560] : [260, 600]), thick: this._between(2.4, 4.6), sag: this._between(-7, 7), cut: 0})));
        const [left, right] = this._sides();
        for (const [side, group] of [left, right].entries()) {
            group.forEach((pill, i) => {
                pill.rank = Math.min(i, 5);
                pill.side = side;
                pill.late = Math.min(0.17, side * 0.1 + i * 0.03);
                pill.reins = snug ? Array.from({length: few}, () => ({a: this._between(5, 26), b: this._between(5, 25), sag: this._between(-10, 14), thick: this._between(1.8, 3.6)})) : [];
            });
        }
    }

    // the pills left of the island and right of it, the nearest to it first
    _sides() {
        const half = (this.isle[0] + this.isle[1]) / 2;
        return [this.pills.filter(pill => middle(pill) < half).reverse(), this.pills.filter(pill => middle(pill) >= half)];
    }

    /** The pointer on a pill, or its menu open. */
    hover(id, on) {
        const pill = this.pills.find(each => each.id === id);
        if (pill)
            pill.hover.target = on ? 1 : 0;
    }

    press(id) {
        const pill = this.pills.find(each => each.id === id);
        if (!pill)
            return;
        pill.push.speed = this.finger.push.speed = 34;
        this.run = 0;
        this.wave = middle(pill);
        if (this.mode === 'grouped')
            this._near(pill, (each, pull) => (each.tug.speed += pull * 130));
    }

    // the others on its side, and how much they feel it
    _near(pill, tell) {
        const i = this.pills.indexOf(pill);
        this.pills.forEach((each, k) => k !== i && tell(each, Math.sign(i - k) * ([0, 0.7, 0.4][Math.abs(i - k)] ?? 0.2)));
    }

    /** Whether anything still moves. */
    step(dt) {
        const {slab, rind, finger, travel, mode, pills} = this;
        if (travel && (travel.t += dt) > LONG)
            this.travel = null;
        slab.t = Math.min(LONG, slab.t + dt);
        rind.t = Math.min(LONG, rind.t + dt);
        this.run = Math.min(9, this.run + dt);
        const far = this.travel ? this.travel.t : LONG, uncovered = slab.t > 0.3 || slab.on;
        this.stay = toward(this.stay, mode === 'grouped' && far > 0.62 && uncovered ? 1 : 0, dt / (mode === 'grouped' ? 0.33 : 0.1));
        this.root = toward(this.root, mode === 'spread' && far > 0.6 ? 1 : 0, dt / (mode === 'spread' ? 0.3 : 0.1));
        // the push runs along the rind only
        let moving = !!this.travel || slab.t < LONG || rind.t < LONG || this.run < 1.2 && rind.mass > 0 ||
            this.stay !== (mode === 'grouped' ? 1 : 0) || this.root !== (mode === 'spread' ? 1 : 0);
        const hot = pills.reduce((best, pill) => pill.hover.target > (best?.hover.target ?? 0) ? pill : best, null);
        if (hot) {
            finger.x.target = middle(hot);
            if (finger.out.value < 0.02)
                finger.x.reset(middle(hot));
        }
        finger.out.target = hot ? 1 : 0;
        for (const pill of pills)
            pill.tug.target = 0;
        if (hot && mode === 'grouped' && !this.travel)
            this._near(hot, (each, pull) => (each.tug.target = Math.abs(pull) > 0.2 ? pull * 3.4 : 0));
        for (const each of [slab.wide, ...Object.values(finger), ...pills.flatMap(({slip, tug, hover, push}) => [slip, tug, hover, push])])
            moving = !each.step(dt) || moving;
        for (const pill of pills) {
            pill.soak = Math.max(0, pill.soak - dt / 0.45);
            moving = pill.soak > 0 || moving;
        }
        this._place();
        return moving;
    }

    _place() {
        const {slab, rind, width, height, travel, pills, isle} = this;
        // out: from where it is; back: faster, and wet again at once
        const drying = (each, from, to) => each.on ? Math.max(mix(each.was, RAW, ease(0, 0.08, each.t)), mix(RAW, SET, ease(from, to, each.t))) : mix(each.was, RAW, ease(0, 0.08, each.t));
        slab.half = slab.on ? mix(slab.from, slab.wide.value, slab.t < 0 ? 0 : keyed(CREEP, slab.t)) : mix(slab.from, 0, ease(0, 0.36, slab.t));
        slab.hang = slab.on ? keyed(SAG, slab.t) : 9 * ease(0, 0.1, slab.t) * (1 - ease(0.18, 0.36, slab.t)) * (slab.from ? 1 : 0);
        slab.dry = drying(slab, 0.55, 1);
        const round = (width / 2 + height) / ROUND, all = (ROUND + 260) * round;
        const back = Math.min(rind.from, all) * (1 - ease(0, 0.5, rind.t));
        rind.mass = rind.on ? Math.max(rind.from, keyed(MASS, rind.t) * round) : back;
        rind.veins = rind.on ? Math.max(rind.ahead ?? 0, keyed(VEINS, rind.t) * round, rind.from) : back && back + 200 * ease(0, 0.1, rind.t);
        rind.dry = drying(rind, 0.72, 1.3);
        const [left, right] = travel && !travel.snug ? this._sides() : [];
        for (const pill of pills) {
            const {id, x, w} = pill, from = travel?.from.get(id);
            Object.assign(pill, {at: x + pill.slip.value + pill.tug.value, wide: w, fat: 0, melt: 5, speed: 0, wet: pill.soak});
            if (from !== undefined && travel.snug) {
                const v = travel.t - 0.13 - pill.late, there = keyed(HAUL, v);
                pill.at = mix(from, x, there) + pill.tug.value;
                pill.speed = Math.min(1.5, Math.abs(keyed(HAUL, v + 0.02) - there) * 50) * clamp(Math.abs(x - from) / 300);
                pill.wet = ease(-0.15, -0.03, v) * (1 - ease(0.62, 0.86, v));
            } else if (from !== undefined) {
                const {t} = travel, far = keyed(PULL[pill.side], t), i = pill.rank, group = pill.side ? right : left;
                // first all of it is one lump round the island
                const edge = pill.side ? group[0].x : group[0].x + group[0].w;
                const lump = pill.side ? isle[1] + 22 + (x - edge) * 0.6 : isle[0] - 22 + (x + w - edge) * 0.6 - w * 0.66;
                const knit = ease(0, 0.14, t), last = 0.72 + pill.side * 0.08 + i * 0.05;
                pill.at = mix(mix(from, lump, ease(0.02, 0.12, t)), x, far);
                pill.wide = w * mix(1, mix(0.66, 1, far), knit);
                pill.wet = knit * (1 - ease(last, last + 0.25, t));
                pill.fat = 5 * knit * (1 - ease(0.62, 0.8, t));
                pill.melt = mix(5, 30, knit * (1 - ease(last - 0.08, last + 0.2, t)));
            }
            if (from !== undefined)
                pill.wet = Math.max(pill.wet, pill.start * (1 - ease(0, 0.4, travel.t)), pill.soak);
            const off = Math.abs(pill.at + pill.wide / 2 - width / 2);
            pill.under = off < slab.half ? 'slab' : off < rind.mass - 150 ? 'rind' : null;
            if (pill.under === 'slab')
                pill.wet = 1 - ease(-0.12, 0.12, slab.dry - off / slab.half);
            else if (pill.under)
                pill.wet = 1 - ease(-0.1, 0.1, rind.dry - 0.1 - off / 2100 / round);
            // wet when it comes out again
            if (pill.under && !this[pill.under].on)
                pill.soak = 1;
        }
    }

    /** Where the pills' icons are, and how much of them there is to see: [{id, by: how far from its place, seen}…]. */
    get icons() {
        return this.pills.map(({id, x, w, at, wide, wet}) => ({id, by: at + (wide - w) / 2 - x, seen: 1 - ease(0.08, 0.6, wet)}));
    }

    /** Whether any of it hangs lower than the pills. */
    get hangs() {
        const {travel, slab, rind} = this;
        return !!travel || slab.t < LONG || rind.mass > 0 || rind.veins > 0;
    }

    /** Whether the rind is dry where it meets the island. */
    get joined() {
        return this.rind.on && this.rind.dry > 0.2;
    }

    /** How wet the wettest of it is. */
    get wet() {
        const {slab, rind, pills} = this, of = each => each.on || each.t < 0.5 ? 1 - ease(0.9, SET - 0.1, each.dry + (each === rind ? 0.05 : 0)) : 0;
        return Math.max(slab.half ? of(slab) : 0, rind.mass ? of(rind) : 0, ...pills.map(({wet}) => wet));
    }

    _strands() {
        const {travel, pills, isle, ties} = this, list = [], [a, b] = [isle[0] + 5, isle[1] - 5];
        if (travel?.snug) {
            for (const pill of pills) {
                const v = travel.t - 0.13 - pill.late, out = ease(-0.13, -0.02, v), slack = 1 - ease(0.42, 0.56, v), edge = pill.side ? b : a;
                if (out <= 0 || slack <= 0.02)
                    continue;
                const end = pill.at < edge ? pill.at + pill.wide - 3 : pill.at + 3;
                for (const rein of pill.reins ?? []) {
                    list.push(held([edge, rein.a], [mix(edge, end, out), mix(rein.a, rein.b + 3, out)], rein.thick * (0.5 + 0.5 * slack), 150,
                        rein.sag * (v > 0.17 && v < 0.3 ? 1.6 : v > 0 ? 0.25 : 1) * slack, 1.5));
                }
            }
        } else if (travel && travel.t > 0.08 && travel.t < 1.2) {
            const {lefts, rights} = this._lips();
            for (const tie of ties) {
                const lip = tie.side ? rights : lefts;
                if (lip === null)
                    continue;
                const from = [tie.side ? lip + 4 : lip - 4, 4 + tie.at * 24], to = [tie.side ? b : a, 3 + tie.at * 25], long = Math.abs(to[0] - from[0]);
                if (!tie.cut && long > tie.snap)
                    tie.cut = travel.t;
                if (!tie.cut) {
                    if (long > 5)
                        list.push(held(from, to, tie.thick, 70, tie.sag));
                    continue;
                }
                // torn: what is left goes limp and shrinks back into both ends
                const since = travel.t - tie.cut, left = Math.min(long * 0.42, 6 + tie.thick * 9) * Math.exp(-since * 12), way = Math.sign(to[0] - from[0]);
                if (left > 2.5) {
                    for (const [end, dir, share] of [[from, way, 1], [to, -way, 0.6]])
                        list.push([[...end, end[0] + dir * left * share, end[1] + Math.min(1, since * 8) * left * 0.7], [tie.thick, -0.4, -left * 0.16, 1]]);
                }
            }
        }
        return list.slice(0, ARMS);
    }

    // two sinews from each to the next stay: from, to, how much of them, how high the pills start
    _sinews() {
        const {pills, isle, stay} = this;
        if (!stay)
            return [];
        const bodies = pills.map(({at, wide}) => [at, at + wide]);
        if (isle[1] > isle[0])
            bodies.push(isle);
        bodies.sort((a, b) => a[0] - b[0]);
        return bodies.slice(1).map(([to], i) => [bodies[i][1] - 3, to + 3, stay, pills[0]?.y ?? 0]);
    }

    // where the skin that tears holds on to the two halves
    _lips() {
        const of = side => this.pills.filter(pill => pill.side === side);
        return {lefts: of(0).length ? Math.max(...of(0).map(({at, wide}) => at + wide)) : null, rights: of(1).length ? Math.min(...of(1).map(({at}) => at)) : null};
    }

    /** What bar-look.js needs. */
    uniforms() {
        const {slab, rind, finger, travel, isle, pills, run, tall, root} = this, bodies = [], moods = [];
        const t = travel?.t ?? LONG, anchor = travel ? ease(0, 0.06, t) * (1 - ease(travel.snug ? 0.8 : 0.55, travel.snug ? 1.05 : 0.85, t)) : 0;
        // behind the real one, for the goo to hold on to
        if (isle[1] > isle[0] && (travel || slab.t < LONG || rind.t < LONG)) {
            bodies.push([isle[0], -16, isle[1] - isle[0], 44]);
            moods.push([14, anchor, 0, 0]);
        }
        for (const pill of pills) {
            if (pill.under)
                continue;
            const {at, y, wide, h, fat, speed, wet, melt} = pill, hover = pill.hover.value, push = pill.push.value, long = speed * 26;
            bodies.push([at - fat - hover * 2 - long / 2, y - fat + speed * 2.5, wide + fat * 2 + hover * 4 + long, h + fat * 1.6 + hover * 4 + push * 5 - speed * 5]);
            moods.push([h / 2, Math.max(wet, hover * 0.22), root, melt]);
        }
        const strands = this._strands(), {lefts, rights} = travel && !travel.snug ? this._lips() : {lefts: null, rights: null};
        const hold = side => t > 0.08 ? (1 - ease(...side ? [0.4, 0.62] : [0.36, 0.56], t)) * 1.25 - 0.1 : 0;
        const skins = [lefts === null ? [0, 0, 0, 0] : [lefts, isle[0] + 1, hold(0), keyed(PULL[0], t)],
            rights === null ? [0, 0, 0, 0] : [isle[1] - 1, rights, hold(1), keyed(PULL[1], t)]];
        const drips = slab.on ? this.drips.map(({at, long, since, thick}) => {
            const v = slab.t - since, l = long * ease(0, 0.2, v) * (1 - ease(0.26, 0.48, v));
            return l > 1.5 ? [this.width / 2 + at * slab.wide.value * 0.92, tall - 4.5 + slab.hang * 0.8, l + 2, thick] : [0, 0, 0, 0];
        }) : [];
        return {
            state: [bodies.length, strands.length, this.seed, tall],
            bodies: pad(bodies, MOST, 4), moods: pad(moods, MOST, 4),
            ends: pad(strands.map(each => each[0]), ARMS, 4), ways: pad(strands.map(each => each[1]), ARMS, 4),
            sinews: pad(this._sinews(), MOST, 4), skins: skins.flat(), drips: pad(drips, DRIPS, 4),
            slab: [slab.half, Math.max(0, slab.hang), slab.dry, slab.on ? 1 - ease(0.44, 0.62, slab.t) : 1],
            rind: [rind.veins, rind.mass, rind.dry, (this.width / 2 + this.height) / ROUND],
            finger: [finger.x.value, finger.out.value, finger.push.value],
            wave: [this.wave, run < 1.2 ? 9 * Math.exp(-run * 5) * (1 - ease(0.8, 1.2, run)) : 0, run * 900],
        };
    }
}
