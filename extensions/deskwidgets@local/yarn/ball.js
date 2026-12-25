// SPDX-License-Identifier: GPL-3.0-or-later
// A ball rolling over the desktop, seen from above. Widgets are walls. Numbers only, in screen pixels and seconds.
const BOUNCE = 0.62, DRAG = 1.25, BRAKE = 90, REST = 14;

export class Ball {
    vx = 0;
    vy = 0;
    angle = 0;
    walls = [];
    room = null;

    constructor(x, y, r) {
        Object.assign(this, {x, y, r});
    }

    get still() {
        return !this.vx && !this.vy;
    }

    throw(vx, vy) {
        [this.vx, this.vy] = [vx, vy];
    }

    // The nearest way out of whatever it is in at (x, y): [nx, ny, how far], or null.
    _hit(x, y) {
        const {r, room} = this;
        let worst = null;
        const add = (nx, ny, far) => {
            if (far > 1e-6 && (!worst || far > worst[2]))
                worst = [nx, ny, far];
        };
        add(1, 0, room.x + r - x);
        add(-1, 0, x - (room.x + room.width - r));
        add(0, 1, room.y + r - y);
        add(0, -1, y - (room.y + room.height - r));
        for (const w of this.walls) {
            const px = Math.max(w.x, Math.min(w.x + w.width, x)), py = Math.max(w.y, Math.min(w.y + w.height, y));
            const dx = x - px, dy = y - py, d = Math.hypot(dx, dy);
            if (d > 0) {
                add(dx / d, dy / d, r - d);
            } else {
                const [n, far] = [[[-1, 0], x - w.x], [[1, 0], w.x + w.width - x], [[0, -1], y - w.y], [[0, 1], w.y + w.height - y]]
                    .reduce((a, b) => b[1] < a[1] ? b : a);
                add(...n, far + r);
            }
        }
        return worst;
    }

    /** Out of any wall that was put on it, to the nearest free place. */
    free() {
        if (!this._hit(this.x, this.y))
            return;
        let {x, y} = this;
        for (let i = 0; i < 8; i++) {
            const hit = this._hit(x, y);
            if (!hit) {
                [this.x, this.y] = [x, y];
                return;
            }
            x += hit[0] * (hit[2] + 0.01);
            y += hit[1] * (hit[2] + 0.01);
        }
        // squeezed: look further and further around
        for (let far = this.r; far < this.room.width + this.room.height; far += this.r) {
            for (let i = 0; i < 24; i++) {
                const a = i / 24 * Math.PI * 2, tx = this.x + Math.cos(a) * far, ty = this.y + Math.sin(a) * far;
                if (!this._hit(tx, ty)) {
                    [this.x, this.y] = [tx, ty];
                    return;
                }
            }
        }
        this.throw(0, 0);
    }

    step(dt) {
        // in steps shorter than the ball, so that it cannot jump over anything
        const parts = Math.max(1, Math.ceil(Math.hypot(this.vx, this.vy) * dt / (this.r * 0.4)));
        for (let i = 0; i < parts && !this.still; i++)
            this._move(dt / parts);
        const v = Math.hypot(this.vx, this.vy), slower = Math.max(0, v * Math.exp(-DRAG * dt) - BRAKE * dt);
        const k = slower < REST ? 0 : slower / v;
        this.throw(this.vx * k, this.vy * k);
    }

    _move(dt) {
        const from = [this.x, this.y];
        let x = this.x + this.vx * dt, y = this.y + this.vy * dt;
        this.angle += (Math.abs(this.vx) > Math.abs(this.vy) ? this.vx : this.vy) * dt / this.r;
        for (let i = 0; i < 5; i++) {
            const hit = this._hit(x, y);
            if (!hit) {
                [this.x, this.y] = [x, y];
                return;
            }
            const [nx, ny, far] = hit, into = this.vx * nx + this.vy * ny;
            x += nx * (far + 0.01);
            y += ny * (far + 0.01);
            if (into < 0) {
                this.vx -= (1 + BOUNCE) * into * nx;
                this.vy -= (1 + BOUNCE) * into * ny;
            }
        }
        // wedged between things: back to where it was fine, and away from there
        [this.x, this.y] = from;
        this.throw(-this.vx * BOUNCE, -this.vy * BOUNCE);
        if (this._hit(...from))
            this.throw(0, 0);
    }
}
