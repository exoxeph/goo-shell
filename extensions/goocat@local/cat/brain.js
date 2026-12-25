// SPDX-License-Identifier: GPL-3.0-or-later
// What the cat does by itself: follows a point, swats, notices shaking, gets sleepy. It only keeps numbers, so a web
// page and GNOME Shell can both drive it. Call the event methods, then tick(seconds), then read x, y, pose().
import {MOVES, REST, mix} from './moves.js';

const TAU = Math.PI * 2, BLEND = 0.16;
const near = a => Math.atan2(Math.sin(a), Math.cos(a));
const CALM = new Set(['idle', 'sit', 'walk', 'run']), DOWN = new Set(['lie', 'sleep']);

export class Cat {
    constructor(x = 0, y = 0, scale = 1.5) {
        Object.assign(this, {x, y, scale, yaw: 0, move: 'idle', t: 0, rate: 1, tx: x, ty: y, still: 0, held: false,
            yarn: null, pulling: false, _button: 'left', _blend: 1, _before: REST, _turns: [], _hold: 0});
    }

    /** Starts a move; `keep` holds it until something else is asked for (loading, say). */
    play(move, keep = false) {
        this.kept = keep;
        if (move === this.move && MOVES[move].loop)
            return;
        this._before = this._raw();
        this._blend = 0;
        this.move = move;
        this.t = 0;
        this.rate = 1;
    }

    get busy() {
        return this.kept || !CALM.has(this.move);
    }

    /** The pointer moved to (x, y) at `now` seconds. */
    point(x, y, now) {
        const dx = x - this.tx, way = Math.sign(dx);
        this.tx = x; this.ty = y;
        if (Math.abs(dx) > 6 && way !== this._way) {
            this._way = way;
            this._turns.push([now, Math.abs(x - (this._turnX ?? x))]);
            this._turnX = x;
        }
        this._turns = this._turns.filter(([at]) => now - at < 0.9);
        if (this._turns.length >= 5 && !this.pulling && !['fall', 'purr'].includes(this.move)) {
            const wide = this._turns.slice(1).reduce((sum, [, far]) => sum + far, 0) / (this._turns.length - 1);
            this.play(wide > 130 ? 'fall' : 'purr');
            this._turns = [];
        }
        if (DOWN.has(this.move) && !this.kept && Math.hypot(x - this.x, y - this.y) > 70 * this.scale)
            this.play('wake');
        this.still = 0;
    }

    /** `button`: left, right or middle. Left and right have a paw each, middle and holding take both. */
    press(button = 'left') {
        this.held = true;
        this._button = button;
        this._hold = 0;
        this.still = 0;
    }

    release() {
        if (this.held && this._hold < 0.35 && !this.pulling)
            this.play(this._button === 'middle' ? 'both' : this._button);
        this.held = false;
        this.pulling = false;
    }

    scroll() {
        if (this.move !== 'roll')
            this.play('roll');
        this.still = 0;
    }

    /** Takes a thing {x, y, angle}, the yarn or a file, and pulls it along until release(). It hangs `rope` behind. */
    pull(yarn, rope = 34) {
        this.rope = rope;
        this.yarn = yarn;
        this.pulling = true;
    }

    tick(dt) {
        dt = Math.min(dt, 0.1);
        this.still += dt;
        this._blend = Math.min(1, this._blend + dt / BLEND);
        if (this.held && !this.pulling) {
            const was = this._hold;
            this._hold += dt;
            if (was < 0.35 && this._hold >= 0.35)
                this.play('both');
        }
        this._go(dt);
        const m = MOVES[this.move];
        this.t += dt * this.rate / m.seconds;
        if (m.loop)
            this.t %= 1;
        else if (this.t >= 1)
            this.play(m.ends, this.kept && m.ends !== 'idle');
        if (!this.kept && !this.pulling) {
            if (this.move === 'idle' && this.still > 3.5)
                this.play('sit');
            else if (this.move === 'sit' && this.still > 10)
                this.play('lie');
        }
    }

    _go(dt) {
        const s = this.scale, dx = this.tx - this.x, dy = this.ty - this.y, far = Math.hypot(dx, dy);
        const moving = this.move === 'walk' || this.move === 'run' || this.move === 'drag';
        if (this.pulling) {
            if (far > 4) {
                if (this.move !== 'drag')
                    this.play('drag');
                this._travel(Math.min(far / dt, Math.max(40, far * 4)), dx / far, dy / far, dt);
            } else if (this.move === 'drag') {
                this.play('idle');
            }
            const yx = this.yarn.x - this.x, yy = this.yarn.y - this.y, d = Math.hypot(yx, yy) || 1, rope = this.rope * s;
            if (d > rope) {
                const nx = this.x + yx / d * rope, ny = this.y + yy / d * rope;
                this.yarn.angle += (nx - this.yarn.x) / (7 * s);
                this.yarn.x = nx; this.yarn.y = ny;
            }
            this._face(Math.atan2(yx, yy), dt);
            return;
        }
        if (this.busy)
            return;
        const stop = 30 * s;
        if (far > (moving ? stop : stop * 1.7)) {
            const run = far > (this.move === 'run' ? 90 : 150) * s;
            this.play(run ? 'run' : 'walk');
            const speed = run ? Math.min(330 * s, far * 1.9) : Math.max(36 * s, Math.min(75 * s, (far - stop) * 1.6 + 20 * s));
            this._travel(speed, dx / far, dy / far, dt);
            this._face(Math.atan2(dx, dy), dt);
            this.still = 0;
        } else if (moving) {
            this.play('idle');
        } else if (far > 4 && this.still < 1.5) {
            this._face(Math.atan2(dx, dy), dt * 0.6);
        }
    }

    _travel(speed, ux, uy, dt) {
        this.x += ux * speed * dt;
        this.y += uy * speed * dt;
        this.rate = speed / (Math.abs(MOVES[this.move].speed ?? speed) * this.scale);      // so that the paws stay planted
    }

    _face(yaw, dt) {
        this.yaw = (this.yaw + near(yaw - this.yaw) * Math.min(1, dt * 11)) % TAU;
    }

    _raw() {
        const now = MOVES[this.move].at(Math.min(this.t, 1));
        return this._blend < 1 ? mix(this._before, now, this._blend * this._blend * (3 - 2 * this._blend), true) : now;
    }

    pose() {
        const p = {...this._raw()};
        if (CALM.has(this.move) && this.still < 1.5) {      // its eyes find the pointer first
            const a = near(Math.atan2(this.tx - this.x, this.ty - this.y) - this.yaw);
            p.lookx = Math.max(-1, Math.min(1, a * 1.5));
        }
        p.yaw += this.yaw;
        return p;
    }
}
