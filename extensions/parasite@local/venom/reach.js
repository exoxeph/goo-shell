// Barbs that stretch after the pointer as it leaves the island, and let go. In logical pixels. No GNOME in here.
import {clamp} from './strand.js';

const FAR = 190;            // nothing further than this is worth reaching for
const HOLD = 0.7;           // seconds before it gives up
const LONG = [34, 70, 104, 88, 58, 30];

/** Where they are rooted, the middle one of the island at 0. */
export const rootOf = (i, width) => (i / (LONG.length - 1) - 0.5) * (width - 56);

export class Barbs {
    constructor(width) {
        this._width = width;
        this.t = 0;
        this.tips = LONG.map(() => ({x: 0, y: 0, vx: 0, vy: 0}));
    }

    /** The pointer from the middle of the island's lower edge; whether they still move. */
    step(dt, [px, py]) {
        const h = Math.min(dt, 0.05) / 4;
        for (let n = 0; n < 4; n++) {
            this.t += h;
            const near = this.t < HOLD ? clamp(1.25 - Math.hypot(px, Math.max(0, py)) / FAR) : 0;
            this.tips.forEach((tip, i) => {
                const dx = px - rootOf(i, this._width), dy = Math.max(6, py, Math.abs(dx) * 0.45), far = Math.hypot(dx, dy);
                const own = 0.72 + 0.28 * Math.sin(this.t * (2.1 + i * 0.7) + i * 2.4);
                const reach = Math.min(far * 0.85, LONG[i] * own) * near, pull = 260 - i * 22;
                tip.vx += ((dx / far * reach - tip.x) * pull - tip.vx * 17) * h;
                tip.vy += ((dy / far * reach - tip.y) * pull - tip.vy * 17) * h;
                tip.x += tip.vx * h;
                tip.y += tip.vy * h;
            });
        }
        return this.t < HOLD || this.tips.some(({x, y, vx, vy}) => Math.hypot(x, y) > 0.7 || Math.hypot(vx, vy) > 8);
    }
}
