// Venom's desktop pods in numbers, free of GNOME: the goo runs from a point to the far corner of the pod's box, closes and dries,
// and runs back the same way; threads that hold on and let go. In logical pixels. pods-look.js draws it, desk.js has the pods.
import {clamp, ease, held, keyed, loose, mix} from './strand.js';

export const [OPEN, SHUT] = [0.5, 0.36];    // seconds
export const OUT = 1.62;                    // how far the front goes: by then all of it is dry
const FRONT = [[0.04, 0], [0.17, 0.5], [0.24, 0.68], [OPEN, OUT]];
const goes = t => keyed(FRONT, t);
const comes = t => OUT * (1 - clamp(t / SHUT) ** 0.85);

export class Run {
    /** The pod's box, and where the goo comes from. */
    constructor(box, from, random = Math.random) {
        this.seed = 1 + 59 * random();
        this.up = true;
        this.t = 0;
        this.lay(box, from);
    }

    /** All of it there ever is: around the pod, from the middle of its upper edge. */
    reach(room) {
        const [, , w, h] = this.box;
        return [-w / 2 - room, -room, w / 2 + room, h + room];
    }

    // out of the pod, or out of the nearest place in it
    lay(box, from = this.from) {
        from = [0, 1].map(i => clamp(from[i], box[i], box[i] + box[i + 2]));
        const [x, y, w, h] = box;
        Object.assign(this, {box, from, far: Math.max(...[[x, y], [x + w, y], [x, y + h], [x + w, y + h]].map(c => Math.hypot(c[0] - from[0], c[1] - from[1])))});
    }

    get front() {
        return this.up ? goes(this.t) : comes(this.t);
    }

    /** How much there is of what lies around the pod, its shadow. */
    get calm() {
        return ease(1.05, OUT, this.front);
    }

    get rests() {
        return this.t >= (this.up ? OPEN : SHUT);
    }

    /** All of it there and dry. */
    put() {
        this.up = true;
        this.t = OPEN;
    }

    sink() {
        if (this.up)
            this.t = SHUT * (1 - this.front / OUT) ** (1 / 0.85);
        this.up = false;
    }

    rise() {
        if (this.up)
            return;
        const {front} = this;
        this.up = true;
        let [low, high] = [0, OPEN];
        for (let i = 0; i < 20; i++) {
            const t = (low + high) / 2;
            if (goes(t) < front)
                low = t;
            else
                high = t;
        }
        this.t = high;
    }

    /** Whether it still moves. */
    step(dt) {
        this.t = Math.min(this.up ? OPEN : SHUT, this.t + dt);
        return !this.rests;
    }
}

const LEFT = 0.3;           // seconds until what is left of a torn thread is gone

/** Thin threads between two places, that tear one after the other. */
export class Ties {
    constructor(count, [least, most], thick = [1.1, 2.8], random = Math.random) {
        const between = (a, b) => a + (b - a) * random();
        this._list = Array.from({length: count}, (_, i) => ({at: (i + between(0.2, 0.8)) / count - 0.5, snap: between(least, most),
            thick: between(...thick), sag: between(-7, 7), torn: null}));
    }

    /** `spread`: how far apart they are at `a`; `rest`: how long they are before they get thinner. */
    step(dt, a, b, spread, rest = 90) {
        const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, side = [-(b[1] - a[1]) / long, (b[0] - a[0]) / long];
        for (const each of this._list) {
            const aside = (p, by) => [p[0] + side[0] * by, p[1] + side[1] * by];
            Object.assign(each, {a: aside(a, each.at * spread), b: aside(b, each.at * spread * 0.7), rest});
            if (each.torn !== null)
                each.torn += dt;
            else if (long > each.snap)
                each.torn = 0;
        }
    }

    /** They all let go, one after the other. */
    tear() {
        this._list.forEach((each, i) => (each.torn ??= -0.012 * i));
    }

    get gone() {
        return this._list.every(({torn}) => torn !== null && torn >= LEFT);
    }

    lines() {
        return this._list.flatMap(({a, b, thick, sag, torn, rest}) => {
            if (!a || torn >= LEFT && torn !== null)
                return [];
            if (torn === null || torn < 0)
                return [held(a, b, thick, rest, sag, 2)];
            const left = 0.42 * Math.exp(-torn * 9), w = thick * (1 - torn / LEFT);
            return [loose(a, [mix(a[0], b[0], left), mix(a[1], b[1], left)], w * 2, w * 0.7), loose(b, [mix(b[0], a[0], left * 0.6), mix(b[1], a[1], left * 0.6)], w * 2, w * 0.7)];
        });
    }
}

const RIM = 14;
/** A file on its way out of a pod: between which places inside the pod the strands are, and whether it is at the rim or past it,
 *  where they let go. Nothing of them is ever outside. */
export function holdOn(slot, to, [x, y, w, h]) {
    const inside = p => [clamp(p[0], x + RIM, x + w - RIM), clamp(p[1], y + 40 + 4, y + h - RIM)];
    return {from: inside(slot), end: inside(to), out: to[0] > x + w - RIM || to[0] < x + RIM || to[1] < y + RIM || to[1] > y + h - RIM};
}
