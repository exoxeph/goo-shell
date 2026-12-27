// SPDX-License-Identifier: GPL-3.0-or-later
// Gets the cat to a place: it runs when that is far, walks when it is near, stands there a moment and sits down. Numbers only.
// Set tx and ty, then tick(seconds), then read x, y, pose().
import {MOVES, mix, smooth} from './moves.js';

const STANDS = 1.6;             // seconds on its feet before it sits
const near = a => Math.atan2(Math.sin(a), Math.cos(a));

export class Cat {
    constructor(x, y, scale) {
        Object.assign(this, {x, y, scale, tx: x, ty: y, yaw: 0, move: 'settle', t: 0, _rate: 1, _blend: 1, _over: 0.18, _before: null, _stood: 0, _left: 0});
    }

    play(move) {
        if (move === this.move && MOVES[move].loop)
            return;
        this._before = this.now();
        this._blend = 0;
        this._over = [move, this.move].includes('settle') && MOVES[move].loop ? 0.36 : 0.18;       // sitting down takes longer than a step
        this.move = move;
        this.t = this._stood = 0;
        this._rate = 1;
    }

    /** Backwards for `far` pixels, with what lies in front of it in its mouth. */
    haul(far) {
        this.play('haul');
        this._left = far;
        this._rate = 1.7;
    }

    /** In the middle of something it finishes first. */
    get busy() {
        return !MOVES[this.move].loop || this.move === 'haul';
    }

    get settled() {
        return this.move === 'settle' && this._blend >= 1;
    }

    tick(dt) {
        dt = Math.min(dt, 0.1);
        this._blend = Math.min(1, this._blend + dt / this._over);
        if (this.move === 'haul')
            this._back(dt);
        else if (!this.busy)
            this._go(dt);
        const {seconds, loop, ends = 'settle'} = MOVES[this.move];
        this.t += dt * this._rate / seconds;
        if (loop)
            this.t %= 1;
        else if (this.t >= 1)
            this.play(ends);
    }

    _back(dt) {
        const step = MOVES.haul.speed * this._rate * this.scale * dt;
        this.x += Math.sin(this.yaw) * step;
        this.y += Math.cos(this.yaw) * step;
        this._left += step;
        if (this._left <= 0)
            this.play('linger');
    }

    _go(dt) {
        const s = this.scale, dx = this.tx - this.x, dy = this.ty - this.y, far = Math.hypot(dx, dy), stop = 30 * s;
        if (far > 4)
            this.yaw = near(this.yaw + near(Math.atan2(dx, dy) - this.yaw) * Math.min(1, dt * 9));
        const there = ['settle', 'linger'].includes(this.move);
        if (far <= (there ? stop * 1.4 : stop)) {
            this._stood += dt;
            if (this.move !== 'settle')
                this.play(there && this._stood > STANDS ? 'settle' : 'linger');
            return;
        }
        this.play(far > (this.move === 'dash' ? 80 : 130) * s ? 'dash' : 'stroll');
        const speed = this.move === 'dash' ? Math.min(300 * s, far * 1.8) : Math.max(30 * s, Math.min(60 * s, far * 0.9));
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
