// Venom's island in numbers: a web shot from the island to the edges of the panel, and the goo that runs down it.
// Everything is in logical pixels from the middle of the island's top edge. No GNOME in here.
import {clamp, mix} from './strand.js';

const between = (a, b) => mix(a, b, Math.random());

/** How deep the open mesh is behind the front, how long it stays wet once closed, and where the front ends. */
export const BAND = 0.5, DRY = 0.38, FULL = 1 + BAND + DRY;
/** The parts' clock at the normal goo speed; there the web takes as long as the island's drop: 0.62 s. */
export const NORMAL = 1.4;
const TEMPO = 0.75 / NORMAL;
const WAIT = 0.075;        // the lines are out before the goo follows
const SHOT = 0.055;        // how long one takes to its edge
export const REACH = 48;   // how far a splat goes past the edge

/** Whether an island that big is a panel: Isle makes those 600 and wider, and its alerts at most 560. */
export const isPanel = ({width, height}, scale) => width >= 580 * scale && height >= 150 * scale;

export class Web {
    /** The panel's size, the closed island's width, and its height. */
    constructor(box) {
        this.front = 0;
        this.swell = 0;
        this._speed = 0;
        this.opening = false;
        this.fit(box);
    }

    /** Another size on the way keeps the web that is out. */
    fit(box) {
        this._box = box;
        this._throw();
    }

    // thrown afresh every time
    _throw() {
        const {width, height, pill, bar} = this._box, half = width / 2, turned = Math.random() < 0.5;
        this.seed = between(1, 60);
        this.lines = [
            [-half - 6, height * between(0.40, 0.56)], [-half * between(0.86, 0.98), height + 5], [half * between(-0.2, 0.2), height + 6],
            [half * between(0.86, 0.98), height + 5], [half + 6, height * between(0.36, 0.60)],
        ].map((to, i) => ({
            to, from: [clamp(to[0] * 0.19, 6 - pill / 2, pill / 2 - 6), bar - 6],
            angle: Math.atan2(to[0] / half, to[1] / height + 0.06) / (Math.PI / 2),
            wait: [0.022, 0, 0.030, 0.012, 0.036][turned ? 4 - i : i],
            out: 0, hit: 0, wave: between(4, 9) * (Math.random() < 0.5 ? -1 : 1), turns: between(3, 5),
        }));
    }

    open() {
        if (this.opening)
            return;
        if (this.front === 0)
            this._throw();
        this.opening = true;
        this._age = 0;
    }

    close() {
        this.opening = false;
    }

    get rests() {
        return this.front === (this.opening ? FULL : 0) && Math.abs(this.swell) < 0.05 && Math.abs(this._speed) < 5;
    }

    /** `dt` seconds of goo time; whether it still moves. */
    step(dt) {
        if (this.rests)
            return false;
        for (let left = dt * TEMPO; left > 1e-9; left -= 0.002)
            this._step(Math.min(left, 0.002));
        return !this.rests;
    }

    _step(dt) {
        const x = this.front;
        if (this.opening) {
            this._age += dt;
            if (this._age > WAIT) {
                // a lunge, a moment of feeling its way, then the rest at once
                this.front = Math.min(FULL, x + (x < 0.40 ? 6.4 : x < 0.68 ? 3.4 : x < 1.15 ? 5.4 : 4.8) * dt);
                if (x < 1.02 && this.front >= 1.02)
                    this._speed += 260;
            }
        } else {
            this.front = Math.max(0, x - (x > 1.3 ? 11 : mix(8.6, 4.6, x / 1.3)) * dt);
        }
        for (const line of this.lines) {
            if (!this.opening) {
                line.out = line.hit = 0;
            } else if (this._age > line.wait) {
                line.out = Math.min(1, line.out + dt / SHOT);
                line.hit += line.out < 1 ? 0 : dt;
            }
        }
        this._speed += (-this.swell * 5200 - this._speed * 105) * dt;
        this.swell += this._speed * dt;
    }
}

/** What the goo mirrors: a tiny picture's pixels as [r, g, b, r, g, b…] from 0 to 1. */
export function skyFrom({bytes, width, height, stride, channels}) {
    const sky = [];
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            for (let c = 0; c < 3; c++)
                sky.push(bytes[y * stride + x * channels + c] / 255);
        }
    }
    return sky;
}
