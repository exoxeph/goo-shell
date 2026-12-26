// SPDX-License-Identifier: GPL-3.0-or-later
// Gets the cat to a place: it bounds when that is far, creeps when it is near, and sits down there. Numbers only.
// Set tx and ty, then tick(seconds), then read x, y, pose().
import {MOVES, mix, smooth} from './moves.js';

const BLEND = 0.18;
const near = a => Math.atan2(Math.sin(a), Math.cos(a));

export class Cat {
    constructor(x, y, scale) {
        Object.assign(this, {x, y, scale, tx: x, ty: y, yaw: 0, move: 'sit', t: 0, _rate: 1, _blend: 1, _before: null});
    }

    play(move) {
        if (move === this.move && MOVES[move].loop)
            return;
        this._before = this.now();
        this._blend = 0;
        this.move = move;
        this.t = 0;
        this._rate = 1;
    }

    /** In the middle of something it finishes first. */
    get busy() {
        return !MOVES[this.move].loop;
    }

    get settled() {
        return this.move === 'sit' && this._blend >= 1;
    }

    tick(dt) {
        dt = Math.min(dt, 0.1);
        this._blend = Math.min(1, this._blend + dt / BLEND);
        if (!this.busy)
            this._go(dt);
        const {seconds, loop} = MOVES[this.move];
        this.t += dt * this._rate / seconds;
        if (loop)
            this.t %= 1;
        else if (this.t >= 1)
            this.play('sit');
    }

    _go(dt) {
        const s = this.scale, dx = this.tx - this.x, dy = this.ty - this.y, far = Math.hypot(dx, dy), stop = 30 * s;
        if (far > 4)
            this.yaw = near(this.yaw + near(Math.atan2(dx, dy) - this.yaw) * Math.min(1, dt * 9));
        if (far <= (this.move === 'sit' ? stop * 1.7 : stop)) {
            this.play('sit');
            return;
        }
        this.play(far > (this.move === 'bound' ? 80 : 130) * s ? 'bound' : 'creep');
        const speed = this.move === 'bound' ? Math.min(300 * s, far * 1.8) : Math.max(30 * s, Math.min(60 * s, far * 0.9));
        this.x += dx / far * speed * dt;
        this.y += dy / far * speed * dt;
        this._rate = speed / (MOVES[this.move].speed * s);      // so that the paws stay planted
    }

    /** The pose without the way it faces. */
    now() {
        const now = MOVES[this.move].at(Math.min(this.t, 1));
        return this._blend < 1 ? mix(this._before, now, smooth(this._blend), true) : now;
    }

    pose() {
        const p = this.now();
        p.yaw += this.yaw;
        return p;
    }
}
