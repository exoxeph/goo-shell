// SPDX-License-Identifier: GPL-3.0-or-later
// The cat out on the desktop with a ball: it pours out, bounds after it, bumps it with its head, sits down beside it, and melts away when told.
// Numbers only, like perch.js, and drawn by the same picture.
import {Cat} from './cat/brain.js';
import {BONK} from './cat/moves.js';
import {Perch} from './perch.js';

const BUMPS = 4;                // times it bumps the ball before it wants you to throw it again
const REACH = 58;               // in the cat's units
const near = a => Math.atan2(Math.sin(a), Math.cos(a));

export class Guest {
    constructor(x, y, scale) {
        this._cat = new Cat(x, y, scale);
        this._perch = new Perch('gone');
        this._perch.hold('sit');        // null while it plays
        this.gone = false;
        this._yaw = 0;
        this._left = BUMPS;
    }

    get x() { return this._cat.x; }

    get y() { return this._cat.y; }

    get sunk() { return this._perch?.sunk ?? 0; }

    /** Settled beside the ball: the next frame would look the same. */
    get still() {
        return this.gone || (!this._perch && !!this._settled);
    }

    /** The ball was thrown or picked up. */
    wake() {
        this._left = BUMPS;
        this._settled = false;
    }

    leave() {
        if (this._leaving)
            return;
        const from = this._perch ? null : this._cat.now();
        if (from) {
            this._perch = new Perch('sit');
            this._yaw = near(this._cat.yaw);
        }
        this._perch.hold('gone');
        if (from)
            this._perch.take(from);
        this._leaving = true;
    }

    tick(dt, toy) {
        if (this.gone)
            return;
        if (this._perch) {
            this._perch.tick(dt);
            this._yaw *= Math.max(0, 1 - dt * 6);
            if (this._leaving) {
                this.gone = this._perch.still;
            } else if (this._perch.still) {
                this._perch = null;
            }
            return;
        }
        if (this._settled)
            return;
        const cat = this._cat, dx = toy.x - cat.x, dy = toy.y - cat.y, far = Math.hypot(dx, dy) || 1, reach = REACH * cat.scale;
        cat.tx = toy.x;
        cat.ty = toy.y;
        const bump = cat.move === 'bonk';
        if (bump && !this._hit && cat.t >= BONK) {
            this._hit = true;
            if (!toy.held && far < reach * 1.3) {
                const a = Math.atan2(dy, dx) + (Math.random() - 0.5) * 0.9, v = (380 + Math.random() * 260) * cat.scale;
                toy.push(Math.cos(a) * v, Math.sin(a) * v);
            }
        } else if (!bump && !cat.busy && !toy.held && this._left > 0 && far < reach) {
            this._left--;
            this._hit = false;
            cat.play('bonk');
        }
        cat.tick(dt);
        this._settled = cat.settled && toy.still && !toy.held;
    }

    pose() {
        if (!this._perch)
            return this._cat.pose();
        const p = this._perch.pose();
        p.yaw = (p.yaw ?? 0) + this._yaw;
        return p;
    }
}
