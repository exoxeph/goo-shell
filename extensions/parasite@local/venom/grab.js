// Venom's Alt+Tab in numbers, free of GNOME: a lump in the middle of the monitor shoots an arm at every open window, drags them
// all up to itself and holds them side by side; let go, and it drops them where they were. In logical pixels of the monitor.
// grab-look.js draws the goo, grasp.js moves the windows.
import {clamp, ease, held, mix, onEdge, pad, spring} from './strand.js';

export const MOST = 14;             // windows at once
export const ARMS = 24;             // strands drawn at once
const TALL = 0.19;                  // how high a held window may be, of the monitor
const GROW = 0.3;                   // how much larger the chosen one is
const WIDE = 2.2;                   // no window counts as wider than this many times its height
const [GAP, UNDER] = [58, 92];      // between two windows, and between two rows, whose names need room
const SHUT = 0.55;                  // seconds after which nothing of the goo is left

export class Grab {
    constructor(width, height, random = Math.random) {
        Object.assign(this, {width, height, random, items: [], chosen: 0, open: true, since: 0, gone: 0});
        this.seed = this._between(1, 60);
    }

    _between(a, b) {
        return a + (b - a) * this.random();
    }

    /** What it holds, as [{id, home: [x, y, w, h], hidden}…]. A hidden one is nowhere to be seen on this desktop: it comes out
     * of the lump and goes back there. One that was held already stays where it is. */
    set(list) {
        const slots = this.items.length ? this._slots() : [], old = new Map(this.items.map((item, i) => [item.id, {...item, was: slots[i]}]));
        const few = clamp(Math.floor(ARMS / list.length), 1, 5);
        this.items = list.map(({id, home, hidden}, i) => ({
            ...old.get(id) ?? {id, near: spring(0, 520, 38, 0.002), big: spring(0, 700, 40, 0.002), wait: 0.055 + Math.min(i, 5) * 0.022,
                arms: Array.from({length: few}, (_, j) => ({at: (j + this._between(0.1, 0.9)) / few, bend: this._between(-60, 60)}))},
            home, hidden,
        }));
        this._lay();
        for (const item of this.items) {        // those that stay move over
            item.turn = spring(0, 420, 38, 0.002);
            item.turn.value = item.was ? 0 : 1;
            item.turn.target = 1;
        }
    }

    choose(i) {
        this.chosen = i;
    }

    /** All of it again, where a new Alt+Tab starts before the last one has let go. */
    again() {
        this.open = true;
        this.since = this.gone = 0;
    }

    letGo() {
        this.open = false;
        this.gone = 0;
    }

    // in as many rows as makes them largest
    _lay() {
        const {items, width, height} = this;
        const shape = items.map(({home: [, , w, h]}) => ({w: w / h, h: Math.min(1, WIDE / (w / h)), most: h}));
        let best = {tall: 0, rows: []};
        for (let n = 1; n <= Math.min(4, items.length); n++) {
            const rows = Array.from({length: n}, (_, r) => shape.map((each, i) => ({...each, i})).slice(Math.ceil(r * items.length / n), Math.ceil((r + 1) * items.length / n)));
            // the widest row, with its widest window chosen
            const fits = Math.min(...rows.map(row => {
                const each = row.map(({w, h}) => w * h);
                return (width * 0.94 - 40 - (row.length - 1) * GAP) / (each.reduce((sum, v) => sum + v, 0) + GROW * Math.max(...each));
            }));
            const tall = Math.min(height * TALL, fits, (height * 0.8 - (n - 1) * UNDER) / (n + GROW));
            if (tall > best.tall + 1)
                best = {tall, rows};
        }
        this.rows = best.rows.map(row => row.map(({i, w, h, most}) => {
            const high = Math.min(best.tall * h, most);
            return {i, w: w * high, h: high};
        }));
        this.tall = best.tall;
    }

    /** Where each of them is held, with room for the chosen one. */
    _slots() {
        const {rows, tall, width, height, items} = this, slots = [];
        const grown = row => 1 + GROW * Math.max(0, ...row.map(({i}) => clamp(items[i].big.value)));
        const highs = rows.map(row => tall * grown(row));
        let y = (height - highs.reduce((a, v) => a + v, 0) - (rows.length - 1) * UNDER) / 2;
        rows.forEach((row, r) => {
            const sizes = row.map(({i, w, h}) => [w, h].map(v => v * (1 + GROW * items[i].big.value)));
            let x = (width - sizes.reduce((a, [w]) => a + w, 0) - (row.length - 1) * GAP) / 2;
            row.forEach(({i}, n) => {
                const [w, h] = sizes[n];
                const {was, turn} = items[i], slot = [x, y + (highs[r] - h) / 2, w, h];
                slots[i] = was ? slot.map((v, k) => mix(was[k], v, turn.value)) : slot;
                x += w + GAP;
            });
            y += highs[r] + UNDER;
        });
        return slots;
    }

    /** Whether anything still moves. */
    step(dt) {
        const {items, open} = this;
        if (open)
            this.since += dt;
        else
            this.gone += dt;
        let moving = open ? this.since < 0.5 : this.gone < SHUT;
        items.forEach((item, i) => {
            const mine = i === this.chosen;
            item.near.target = open ? this.since > item.wait ? 1 : 0 : this.gone > (mine ? 0.06 : 0.03) ? 0 : 1;
            item.big.target = open && mine && this.since > 0.1 ? 1 : 0;
            for (const each of [item.near, item.big, item.turn])
                moving = !each.step(dt) || moving;
        });
        return moving;
    }

    get done() {
        return !this.open && this.gone >= SHUT && this.items.every(({near}) => near.settled);
    }

    /** How dark the desktop is behind them. */
    get dark() {
        return 0.5 * (this.open ? ease(0, 0.1, this.since) : 1 - ease(0, 0.12, this.gone));
    }

    /** Where the windows are: {at: [x, y, w, h], firm: how firmly it is held, big: how much it is the chosen one, seen}. */
    get held() {
        const slots = this._slots(), {width, height, open, gone} = this;
        return this.items.map(({home, hidden, near, big}, i) => {
            const from = hidden ? [width / 2 - home[2] * 0.05, height / 2 - home[3] * 0.05, home[2] * 0.1, home[3] * 0.1] : home;
            return {
                at: from.map((v, k) => mix(v, slots[i][k], near.value)),
                firm: ease(0.72, 1, near.value) * (open ? 1 : 1 - ease(0, 0.09, gone)),
                big: clamp(big.value),
                seen: hidden ? ease(0.1, 0.5, near.value) : 1,
            };
        });
    }

    /** What grab-look.js needs. */
    uniforms(held_ = this.held) {
        const {width, height, since, gone, open, items, seed} = this, spread = open ? ease(0, 0.05, since) : 1 - ease(0.05, 0.16, gone);
        const middle = [width / 2, height / 2], list = [];
        items.forEach(({arms, near}, i) => {
            const out = ease(0, 0.05, since - Math.min(i, 5) * 0.012), left = 1 - ease(0.55, 0.95, near.value);
            if (!open || out <= 0 || left <= 0)
                return;
            for (const {at, bend} of arms) {
                const end = onEdge(held_[i].at, at);
                list.push(held(middle, [mix(middle[0], end[0], out), mix(middle[1], end[1], out)], 7.5 * left, 190, bend * (1 - near.value) * (1 - out * 0.7), 2.4));
            }
        });
        const strands = list.slice(0, ARMS);
        return {
            holds: pad(held_.map(({at}) => at), MOST, 4),
            grips: pad(held_.map(({firm, big}) => [firm, big]), MOST, 2),
            lump: [...middle, spread, seed],
            state: [items.length, open ? 1 - ease(0.16, 0.42, since) : 1, strands.length],
            ends: pad(strands.map(each => each[0]), ARMS, 4),
            ways: pad(strands.map(each => each[1]), ARMS, 4),
        };
    }
}
