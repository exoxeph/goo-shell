// SPDX-License-Identifier: GPL-3.0-or-later
// The cat out on the desktop with a ball: it pours out, chases, bats, sits down beside it, and melts away when told.
// Numbers only, like perch.js, and drawn by the same picture.
import {Cat} from './cat/brain.js';
import {Perch} from './perch.js';

const BATS = 4;                 // times it bats the ball before it wants you to throw it again
const REACH = 58, HIT = 0.42;   // in the cat's units; where in a swat the paw lands
const near = a => Math.atan2(Math.sin(a), Math.cos(a));

export class Guest {
    constructor(x, y, scale) {
        this._cat = new Cat(x, y, scale);
        this._cat.move = 'sit';
        this._perch = new Perch('gone');
        this._perch.hold('sit');
        this._playing = this.gone = false;
        this._yaw = 0;
        this._left = BATS;
    }

    get x() { return this._cat.x; }

    get y() { return this._cat.y; }

    get sunk() { return this._perch?.sunk ?? 0; }

    /** Settled beside the ball: the next frame would look the same. */
    get still() {
        return this.gone || (this._playing && !!this._settled);
    }

    /** The ball was thrown or picked up. */
    wake() {
        this._left = BATS;
        this._settled = false;
        this._cat.still = 0;
    }

    leave() {
        if (this._leaving)
            return;
        const from = this._playing ? this._cat._raw() : null;
        if (from) {
            this._perch = new Perch('sit');
            this._yaw = near(this._cat.yaw);
        }
        this._perch.hold('gone');
        if (from)
            this._perch.take(from);
        this._leaving = true;
        this._playing = false;
    }

    tick(dt, toy) {
        if (this.gone)
            return;
        if (!this._playing) {
            this._perch.tick(dt);
            this._yaw *= Math.max(0, 1 - dt * 6);
            if (this._leaving) {
                this.gone = this._perch.still;
            } else if (this._perch.still) {
                this._playing = true;
                this._perch = null;
            }
            return;
        }
        if (this._settled)
            return;
        const cat = this._cat, dx = toy.x - cat.x, dy = toy.y - cat.y, far = Math.hypot(dx, dy) || 1, reach = REACH * cat.scale;
        cat.tx = toy.x;
        cat.ty = toy.y;
        if (toy.held || !toy.still)
            cat.still = 0;
        const swat = cat.move === 'left' || cat.move === 'right';
        if (swat && !this._hit && cat.t >= HIT) {
            this._hit = true;
            if (!toy.held && far < reach * 1.3) {
                const a = Math.atan2(dy, dx) + (Math.random() - 0.5) * 0.9, v = (380 + Math.random() * 260) * cat.scale;
                toy.push(Math.cos(a) * v, Math.sin(a) * v);
            }
        } else if (!swat && !cat.busy && !toy.held && this._left > 0 && far < reach) {
            this._left--;
            this._hit = false;
            cat.play(near(Math.atan2(dx, dy) - cat.yaw) > 0 ? 'left' : 'right');
        }
        cat.tick(dt);
        this._settled = cat.move === 'sit' && cat._blend >= 1 && toy.still && !toy.held;
    }

    pose() {
        if (this._playing)
            return this._cat.pose();
        const p = {...this._perch.pose()};
        p.yaw = (p.yaw ?? 0) + this._yaw;
        return p;
    }
}
