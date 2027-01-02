// SPDX-License-Identifier: GPL-3.0-or-later
// Previews that are pulled out of the taskbar whole, in numbers and free of GNOME: strands fan out of the app to them, tear one after
// the other, and what is left is the panel. In logical pixels, from the monitor's corner. pulled-look.js draws it, whole.js has the panel.
import {ease, held, loose, mix} from './strand.js';
import {Hung} from './stretch.js';

export const [UP, DOWN] = [0.38, 0.3];      // seconds
export const TIES = 6;
const SHOWN = 0.74;                         // how far it is when the pictures are there, under the goo
const HELD = 0.07;                          // on the way back it waits so long for them to go
const FAINT = 0.12;                         // pictures as pale as this may be left behind

export class Pulled extends Hung {
    constructor(random = Math.random) {
        super();
        const any = (a, b) => a + (b - a) * random();
        this.seed = any(1, 60);
        this.ties = Array.from({length: TIES}, (_, i) => ({at: (i + any(0.2, 0.8)) / TIES - 0.5, snap: any(0.5, 0.74), thick: any(2.4, 4.6), sag: any(-5, 5)}));
        this.up = false;
        this.t = DOWN;
    }

    /** From 0, not there, to 1. */
    get far() {
        return this.up ? this.t / UP : 1 - this.t / DOWN;
    }

    get gone() {
        return !this.up && this.t >= DOWN;
    }

    /** Whether it is there, and nothing but the panel. */
    get there() {
        return this.up && this.t >= UP;
    }

    /** Seconds the way takes. */
    get long() {
        return this.up ? UP : DOWN;
    }

    open() {
        this._turn(true);
    }

    close() {
        this._turn(false);
    }

    _turn(up) {
        const {far} = this;
        if (this.up !== up)
            this.t = up ? far * UP : (1 - far) * DOWN;
        this.up = up;
    }

    /** Whether the goo is in one piece: only then is there a panel under it. */
    get closed() {
        return this.far >= 0.6;
    }

    /** How opaque the pictures are to be, on the way there. */
    get contents() {
        return this.far >= SHOWN ? 1 : 0;
    }

    /** `seen`: how opaque the pictures are now. Whether it still moves. */
    step(dt, seen) {
        const {long} = this, waits = !this.up && seen > FAINT && this.t <= HELD;
        this.t = Math.min(waits ? HELD : long, this.t + dt);
        const still = this.root.step(dt);
        return this.t < long || !still;
    }

    /** Where the panel is now: [x, y, width, height]. */
    get place() {
        const {panel: [x, y, w, h], top, far: u} = this, root = this.root.value;
        const go = u < 0.5 ? 1.1 * ease(0, 0.5, u) ** 0.8 : 1.1 - 0.1 * ease(0.5, 0.85, u), wide = ease(0.03, 0.4, u), tall = ease(0.05, 0.5, u);
        const [width, height] = [mix(Math.min(46, w), w, wide), mix(Math.min(20, h), h, tall)];
        return [mix(root, x + w / 2, wide) - width / 2, mix(top + 16, y + h, go) - height, width, height];
    }

    /** What pulled-look.js needs, from the middle of the panel's upper edge. */
    uniforms() {
        const {far: u, seed, top, t, up} = this, [x, y, w, h] = this.place, root = this.root.value, dries = 1 - ease(0.8, 0.99, u), middle = x + w / 2;
        const back = up ? 1 : ease(0, 0.05, t), list = this.ties.flatMap(({at, snap, thick, sag}) => {
            const a = [root + at * 74 - middle, top + 4 - y], b = [w * at * 0.8, h - 3];
            if (!up || u <= snap)
                return [held(a, b, thick * back, 16, sag, 2.6)];
            const since = (u - snap) * UP * 2, long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, left = Math.min(long * 0.42, 14 + thick * 15) * Math.exp(-since * 9);
            return left < 2.5 || dries < 0.05 ? [] : [[a, b, 1], [b, a, 0.6]].map(([p, q, s]) => loose(p, [mix(p[0], q[0], left * s / long), mix(p[1], q[1], left * s / long) +
                10 * s * Math.min(1, since * 7)], thick * 1.9 * dries, thick * 0.4 * dries));
        });
        return {
            panel: [-w / 2, 0, w, h],
            root: [root - middle, 34 * (1 - ease(0.3, 0.58, u)), Math.hypot(w / 2 * 1.25, h + 40)],
            state: [ease(0.66, 0.99, u), seed, top + 4 - y],
            list,
        };
    }
}
