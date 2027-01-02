// SPDX-License-Identifier: GPL-3.0-or-later
// A panel the island's web makes on the desktop, in numbers and free of GNOME: five lines shoot from where it is rooted to where its
// edges will be, the goo runs down them, closes and dries; what it hangs by tears. For pods and windows in the looks of the wallpaper.
// Places are in logical pixels from the middle of the panel's upper edge, the web's own from its root: x along that edge, y away from it.
// grown-look.js draws it, web.js has the clock.
import {clamp, ease, held, loose, mix} from './strand.js';
import {FULL, NORMAL, Web} from './web.js';

export const LINES = 5, TIES = 2 * LINES;
const TEMPO = 1.12;             // a little faster than the island
const [NEAR, FAR] = [4, 120];   // nearer, and nothing holds it; further, and the goo climbs up the lines
const LAST = 0.3;               // going down, the goo is back at its root when the front is here: the lines let go after it
const CORDS = [[-1, 3.6], [0, 5.6], [1, 3.1]];      // by which one nearby hangs: where, and how thick

const any = (a, b) => mix(a, b, Math.random());
const either = () => (Math.random() < 0.5 ? -1 : 1);

/** From which side of a box one goes in, coming from there: [1, 0] is from the left. Inside it, the nearest. */
export function wayIn([x, y, w, h], [fx, fy]) {
    return [[x - fx, [1, 0]], [fx - x - w, [-1, 0]], [fy - y - h, [0, -1]], [y - fy, [0, 1]]].reduce((a, b) => (b[0] > a[0] ? b : a))[1];
}

export class Grown extends Web {
    /** `bold`: how thick what holds it is, and how far the lines miss. */
    constructor(bold = 1) {
        super({});
        Object.assign(this, {bold, t: 0, grip: 0});
    }

    /** The panel's size, where it comes from (null: its own edge) and the way in. */
    lay(width, height, from, out) {
        Object.assign(this, {width, height});
        this.fit({width, height, from, out});
    }

    // what is out stays as it was thrown when the panel gets another size
    _throw() {
        if (!this.lines || !this.up && !this.front)
            this._cast();
        if (this.width)
            this._stretch();
    }

    _cast() {
        const turned = Math.random() < 0.5;
        this.seed = any(1, 60);
        // each: how far along the edge, of that side of the root, and how deep
        this.lines = [[-1, any(0.4, 0.56)], [-any(0.86, 0.97), 1], [either() * any(0, 0.22), 1], [any(0.86, 0.97), 1], [1, any(0.36, 0.6)]].map((aim, i) => ({
            aim, wait: [0.022, 0, 0.03, 0.012, 0.036][turned ? 4 - i : i], out: 0, hit: 0, wave: any(4, 9) * either(), turns: any(3, 5),
        }));
        this.ties = this.lines.map(() => ({snap: any(1, 1.32), thick: any(6.5, 10.5), bow: any(-22, 22), aside: any(-8, 8), cut: 0}));
    }

    // where all of it is, on a panel this large
    _stretch() {
        const {width: w, height: h, from, out: [ox, oy]} = this._box, along = [oy, -ox], sign = oy || -ox;
        const [across, deep] = oy ? [w, h] : [h, w], start = oy ? -w / 2 : 0;
        let feet = from ? (oy ? from[0] : from[1]) : start + across / 2;
        feet = clamp(feet, start + across * 0.2, start + across * 0.8);
        const root = this.root = oy ? [feet, oy > 0 ? 0 : h] : [ox > 0 ? -w / 2 : w / 2, feet];
        this.sides = sign > 0 ? [feet - start, start + across - feet] : [start + across - feet, feet - start];
        this.deep = deep;
        this.size = clamp(Math.max(across, deep) / 700, 0.52, 1.05);
        const d = from ? [from[0] - root[0], from[1] - root[1]] : [0, 0];
        this.foot = [d[0] * along[0] + d[1] * along[1], Math.min(0, d[0] * ox + d[1] * oy)];
        const away = this.foot[1] < 0 ? Math.hypot(...this.foot) : 0;
        this.far = away > FAR;
        this.near = !this.far && away > NEAR;
        const apart = this.far ? 5 : 9;
        this.lines.forEach((line, i) => {
            const [x, y] = [line.aim[0] * this.sides[line.aim[0] < 0 ? 0 : 1], line.aim[1] * deep];
            const start_ = [away ? this.foot[0] + (i - 2) * apart : (i - 2) * apart, this.foot[1] - 6];
            Object.assign(line, {from: start_, to: [x, y], angle: Math.atan2(line.aim[0], line.aim[1] + 0.06) / (Math.PI / 2)});
            // how much of its way there is before the panel
            line.door = Math.min(-start_[1] / (y - start_[1]) + 0.03, 0.97);
        });
    }

    get up() {
        return this.opening;
    }

    rise() {
        if (!this.up)
            this.t = 0;
        this.open();
    }

    sink() {
        if (this.up)
            this.t = 0;
        this.close();
    }

    /** All of it there and dry. */
    put() {
        this.rise();
        this.step(2);
    }

    /** `dt` seconds of the sample it was made after; whether it still moves. */
    step(dt) {
        this.t += dt;
        return super.step(dt * TEMPO * NORMAL);
    }

    _step(dt) {
        super._step(dt);
        this.grip = clamp(this.grip + (this.opening ? -dt : dt) * 14);
        for (const [i, tie] of this.ties.entries()) {
            if (!this.opening)
                tie.cut = 0;
            else if (tie.cut)
                tie.cut += dt;
            else if (this.front > tie.snap - (this.far ? 0 : 0.02 * i))
                tie.cut = 1e-4;
        }
    }

    // what is left of one that tore, on both ends, hanging
    _torn([a, b], thick, since) {
        const down = [-this._box.out[0], this._box.out[1]], long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const left = Math.min(long * 0.42, 14 + thick * 15) * Math.exp(-since * 9);
        if (left < 2.5 || thick < 0.1)
            return [];
        return [[a, b, 1], [b, a, 0.6]].map(([p, q, s]) => {
            const limp = 10 * Math.min(1, since * 7) * s, reach = left * s / long;
            return loose(p, [p[0] + (q[0] - p[0]) * reach + down[0] * limp, p[1] + (q[1] - p[1]) * reach + down[1] * limp], thick * 1.9, thick * 0.4);
        });
    }

    /** How far the goo is. `grip`, 0 to 1: how much it is pulled down by its lines. */
    get flow() {
        const {front, grip} = this;
        return Math.max(0, front - grip * LAST * (1 - front / FULL));
    }

    // where a line that pulls the goo down holds it: in what is left of it, at last at its root. `end`: where it crosses the panel's edge,
    // `to`: where it was thrown
    _hold(end, to) {
        const [before, after] = this.sides, across = clamp(end[0], 14 - before, after - 14);      // not beside the panel, from an icon that is
        const left = clamp((this.flow - 0.15) / 0.8), into = ease(0.65, 0.4, this.flow), deep = Math.min(34 * this.size, to[1]) * Math.min(1, left * 3);
        const pulled = [mix(across * Math.min(1, 0.1 + left), to[0] * left, into), mix(deep, Math.max(deep, to[1] * left), into)];
        return [mix(end[0], pulled[0], this.grip), mix(end[1], pulled[1], this.grip)];
    }

    /** What it hangs by, as strands (strand.js). */
    cords() {
        const {front: x, opening: up, _age: age, bold, foot, sides} = this, dries = 1 - ease(1.45, 1.84, x), back = 1 - ease(0.95, 1.2, x);
        if (!this.far && !this.near || !up && !back)
            return [];
        if (this.far) {
            const go = up ? ease(0.022, 0.128, age) : ease(0, LAST, x), tight = (1 - 0.45 * ease(0.5, 1.3, x)) * (up ? 1 : back * mix(0.5, 1, clamp(this.flow / 0.6)));
            return this.lines.flatMap(({from: a, to, door, angle}, i) => {
                const {thick, bow, cut} = this.ties[i], w = thick * bold, edge = [mix(a[0], to[0], door), mix(a[1], to[1], door)], end = up ? edge : this._hold(edge, to);
                if (cut)
                    return this._torn([a, end], w * 0.8 * dries, cut);
                const q = clamp(go * 1.15 - Math.abs(angle) * 0.12);
                if (q < 0.03)
                    return [];
                const b = [mix(a[0], end[0], q), mix(a[1], end[1], q)], long = Math.hypot(b[0] - a[0], b[1] - a[1]), sag = bow * q * (1 - ease(0.1, 0.7, x));
                if (!up)            // it ends in the goo: thinner and thinner
                    return [[[...a, ...b], [w * 1.5 * tight, -w * 0.35 * tight, sag, 1]]];
                return [[[...a, ...b], q < 1 ? [w * 1.6 * tight, -w * 0.45, sag, 1] : [w * 2.1 * tight, w * 0.62 * tight, sag, Math.max(4, long / 7.5)]]];
            });
        }
        const run = up ? ease(0.0375, 0.094, age) : clamp(x / LAST) * back, across = sides[0] + sides[1];
        return CORDS.flatMap(([side, thick], i) => {
            const {aside, bow, cut} = this.ties[i], w = thick * bold, a = [foot[0], foot[1] - 5];
            const edge = [clamp(side * across * 0.13 + aside, 14 - sides[0], sides[1] - 14), 5], end = up ? edge : this._hold(edge, [edge[0], this.deep]);
            if (cut)
                return this._torn([a, end], w * dries, cut * 1.2);
            return run > 0.03 ? [held(a, [mix(a[0], end[0], run), mix(a[1], end[1], run)], w * (up ? 1 : 1 - 0.35 * clamp(x / 1.2)), 60 + 60 * (1 - clamp(x)), bow * 0.3 * (1 - 0.7 * clamp(x)), 2.9)] : [];
        });
    }

    /** How much of the lines is gone. */
    get gone() {
        return ease(0.75, 1.25, this.front);
    }

    /** How much there is of what lies around the panel, its shadow. */
    get calm() {
        return ease(1.1, FULL, this.front);
    }

    /** [left, upper, right, lower] of all there ever is of it. */
    reach(room) {
        const {width: w, height: h, from} = this._box, [x, y] = from ?? [0, 0];
        return [Math.min(-w / 2, x) - room, Math.min(0, y) - room, Math.max(w / 2, x) + room, Math.max(h, y) + room].map(Math.round);
    }
    // tests only: `t` seconds after it turned to where it is going
    hold(t) {
        if (t < this.t) {
            const [back, on] = this.up ? ['sink', 'rise'] : ['rise', 'sink'];
            this[back]();
            this.step(2);
            this[on]();
        }
        this.step(t - this.t);
    }
}

/** The same for a pod, told where it is and where it comes from on the desktop. */
export class Room extends Grown {
    constructor(box, from) {
        super();
        this.lay(box, from);
        this.rise();
    }

    lay(box, from = this.from) {
        const [x, y, w, h] = box, side = from[0] < x ? [1, 0] : from[0] > x + w ? [-1, 0] : null;       // the strip is at the left or the right
        Object.assign(this, {box, from});
        super.lay(w, h, [from[0] - x - w / 2, from[1] - y], side ?? wayIn(box, from));
    }
}
