// Venom's app windows in numbers, free of GNOME: three threads from the taskbar's icon stick to the window's lower edge, the
// goo runs up from there, closes and dries; going down it runs back the same way. In logical pixels, from the middle of the
// window's upper edge. apps-look.js draws it, windows.js has the windows.
import {clamp, ease, keyed, mix, pad} from './strand.js';

export const [UP, DOWN] = [0.52, 0.38];     // seconds
export const OUT = 1.9;                     // how far the front goes: by then all of it is dry
export const THREADS = 3;
export const SWAY = 0.146;                  // how much sooner or later than its distance says the goo gets anywhere
export const WET = 2.4;                     // how many times the width of the wet band is behind the front where it is all dry
const FRONT = [[0.06, 0], [0.17, 0.62], [0.25, 0.86], [UP, OUT]];
const BACK = 0.3;                           // seconds it takes to run back

const uneased = y => 0.5 - Math.sin(Math.asin(1 - 2 * clamp(y)) / 3);      // which v gives ease(0, 1, v) = y

// when the front gets that far on its way up
function secondsTo(front) {
    const i = FRONT.findIndex(([, to]) => front < to), [[a, from], [b, to]] = i < 1 ? FRONT.slice(-2) : [FRONT[i - 1], FRONT[i]];
    return mix(a, b, uneased((front - from) / (to - from)));
}

export class Short {
    constructor(random = Math.random) {
        const between = (a, b) => a + (b - a) * random();
        this.seed = between(1, 60);
        this.threads = [{at: -0.14, bend: between(-26, -8), late: 0.18, thick: 2.2}, {at: 0, bend: between(-6, 10), late: 0, thick: 3.2},
            {at: 0.17, bend: between(8, 30), late: 0.31, thick: 2}];
        this.up = true;
        this.t = 0;
        this.thin = 1;
    }

    /** The window's size, and where its icon is; null: not under the window. */
    lay(width, height, icon, from = clamp(icon?.[0] ?? 0, -0.28 * width, 0.28 * width)) {
        this.width = width;
        this.height = height;
        this.icon = icon;
        this.from = from;
    }

    /** All of it there and dry, or nothing of it. */
    put(up) {
        this.up = up;
        this.t = up ? UP : DOWN;
        this.thin = 0;
    }

    get front() {
        return this.up ? keyed(FRONT, this.t) : mix(OUT, 0, clamp(this.t / BACK) ** 0.8);
    }

    /** How wide the wet band is, as a share of the way: on a large window no wider to look at than on an ordinary one. */
    get band() {
        const {height, width, from} = this;
        return 0.22 * Math.min(1, 640 / height, 700 / (width / 2 + Math.abs(from)));
    }

    // the front by which all of the window is dry: its far corner
    get _dry() {
        return Math.min(OUT, 0.8 * Math.hypot(1, 1) + SWAY + WET * this.band);
    }

    /** How much there is of the window's own shadow, which is no part of the goo. */
    get calm() {
        return ease(0.6 * this._dry, 0.98 * this._dry, this.front);
    }

    // a large window is dry sooner, as its wet band is as wide as any
    get long() {
        return this.up ? secondsTo(this._dry) : DOWN;
    }

    /** Down again, from where it is. */
    sink() {
        if (this.up)
            this.t = BACK * (1 - this.front / OUT) ** (1 / 0.8);
        this.up = false;
    }

    rise() {
        if (this.up)
            return;
        const {front} = this;
        this.up = true;
        this.t = front > 0 ? secondsTo(front) : 0;
    }

    /** Whether it still moves. */
    step(dt) {
        const {long} = this;
        this.t = Math.min(long, this.t + dt);
        // turned round midway, the threads are as thick as they should be a moment later
        const {up, t} = this, thin = up ? 1 - ease(0.2, 0.36, t) : ease(0.02, 0.12, t) * (1 - ease(0.3, DOWN, t));
        this.thin += clamp(thin - this.thin, -dt * 14, dt * 14);
        if (t >= long)
            this.thin = 0;
        return t < long;
    }

    /** What apps-look.js needs. */
    uniforms() {
        const {width, height, icon, from, up, t, thin} = this, out = up ? t / 0.07 : 1.4 * (1 - ease(0.24, DOWN, t)), list = [];
        for (const {at, bend, late, thick} of icon && thin > 0.02 ? this.threads : []) {
            const far = clamp(out - late), end = [from + at * width, height - 2], w = thick * thin;
            if (far > 0.02)
                list.push([[...icon, mix(icon[0], end[0], far), mix(icon[1], end[1], far)], [w * 1.9, w * 0.7, bend * far, w * 8 + 1]]);
        }
        return {
            pane: [width, height],
            run: [this.front, from, width / 2 + Math.abs(from), list.length],
            ends: pad(list.map(each => each[0]), THREADS, 4),
            ways: pad(list.map(each => each[1]), THREADS, 4),
        };
    }
}
