// The motion of the app windows for whatever hangs from something: threads leave the button, the island or the notch, stick
// to where the edges will be, the goo runs along them, closes and dries. In logical pixels, from the middle of the box's upper
// edge. No GNOME in here; spill-look.js draws it.
import {DOWN, Short, UP} from './apps.js';
import {clamp, ease, held, mix, pad} from './strand.js';

export const MOST = 11;         // threads and cords in one picture

/** ends: where threads stick, [how far aside of where they come from in widths, how far along, how much later, how thick].
 * bend: how far they sway. over: how far before the box the goo already starts. took: seconds up and down at the normal speed.
 * cords: what stays: [how far aside, how thick, its sag]. */
export const MENU = {over: 0, bend: 26, took: [0.42, 0.27], cords: [],
    ends: [[-0.3, 0.65, 0.25, 2], [0.16, 1, 0, 2.6], [0.5, 0.7, 0.45, 2]]};
export const LOCK = {over: 120, bend: 40, took: [1.15, 0.6], cords: [[-0.55, 3.4, 5], [-0.16, 5, -3], [0.2, 4.2, 4], [0.6, 3, -6]],
    ends: [[-0.48, 0.3, 0.3, 4], [-0.31, 0.97, 0, 5], [-0.1, 0.98, 0.15, 3.4], [0.05, 0.7, 0.4, 3], [0.17, 0.98, 0.1, 4.6],
        [0.39, 0.96, 0.3, 3.6], [0.485, 0.45, 0.2, 3]]};
/** A new wallpaper: as large as the screen. */
export const TIDE = {over: 0, bend: 60, took: [1.3, 0.6], cords: [],
    ends: [[-0.49, 0.35, 0.3, 4], [-0.4, 0.8, 0.1, 5], [-0.2, 0.98, 0, 5], [0.04, 0.98, 0.25, 4], [0.24, 0.98, 0.1, 6], [0.42, 0.75, 0.2, 4.6],
        [0.49, 0.3, 0.4, 4]]};

export class Spill extends Short {
    constructor(kind, random = Math.random) {
        super(random);
        this.kind = kind;
        this.bends = kind.ends.map(() => (random() * 2 - 1) * kind.bend);
        this.put(false);
    }

    /** source: [x, y] the threads come from; below: that lies under the box, which goes up from there. */
    lay(width, height, source, below = false) {
        super.lay(width, height, source, clamp(source[0], -width / 2, width / 2));
        this.below = below;
    }

    /** How far down the goo starts. */
    get start() {
        return this.below ? this.height + this.kind.over : -this.kind.over;
    }

    get opening() {
        return this.up;
    }

    get bare() {
        return this.front === 0;
    }

    open() {
        this.rise();
    }

    close() {
        this.sink();
    }

    step(dt) {
        if (!this.width)            // not laid out yet: it waits
            return true;
        const [up, down] = this.kind.took;
        return super.step(dt * (this.up ? UP / up : DOWN / down));
    }

    uniforms() {
        const {width, height, icon, from, up, t, thin, kind, below} = this, list = [];
        const out = up ? t / 0.07 : 1.4 * (1 - ease(0.24, DOWN, t)), way = below ? -1 : 1, edge = below ? height : 0;
        for (const [i, [aside, along, late, thick]] of thin > 0.02 ? kind.ends.entries() : []) {
            const far = clamp(out - late), w = thick * thin;
            const end = [clamp(from + aside * width, 8 - width / 2, width / 2 - 8), edge + way * (along * height - 3)];
            if (far > 0.02)
                list.push([[...icon, mix(icon[0], end[0], far), mix(icon[1], end[1], far)], [w * 1.9, w * 0.7, this.bends[i] * far, w * 8 + 1]]);
        }
        const stay = up ? ease(0.06, 0.16, t) : 1 - ease(0.2, 0.34, t);
        for (const [aside, thick, sag] of stay > 0.02 ? kind.cords : [])
            list.push(held([icon[0] + aside * 60, icon[1]], [aside * width * 0.62, edge + way * 4], thick * stay, 130, sag, 2.8));
        return {
            pane: [width, height],
            run: [this.front, from, width / 2 + Math.abs(from), list.length],
            ends: pad(list.map(each => each[0]), MOST, 4),
            ways: pad(list.map(each => each[1]), MOST, 4),
        };
    }
}
