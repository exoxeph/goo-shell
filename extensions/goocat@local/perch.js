// SPDX-License-Identifier: GPL-3.0-or-later
// The cat on its perch: it holds a pose, plays a move, and goes back to the pose. It never wanders. No GNOME in here.
// `still` says that nothing would change in the next frame, so nothing has to be drawn.
import {CURL, MOVES, SIT, SPRAWL, clamp, mix, pose, smooth} from './cat/moves.js';

const SIDE = -0.35;             // turned a little, so that it has a shape and not only a face

const asleep = MOVES.doze.at(0);

/** The poses it can hold, drawn to be read at the height of a taskbar: big clear shapes, no small paws.
 *  `watch` is the only one that keeps moving, and whoever asks for it has to end it. */
export const HOLDS = {
    sit: SIT,
    alert: pose({hy: 33, cy: 19, earL: -0.12, earR: -0.12}, SIT),
    // warm: as much of it on the cool floor as it can
    flat: pose({py: 6, cy: 6, cz: 5, hy: 13, hz: 13, open: 0.5, earL: 0.35, earR: 0.35, flz: 14, frz: 14, flx: 9, frx: -9,
        blx: 11, brx: -11, blz: -8, brz: -8, ts: 0.9}, SIT),
    puddle: pose({melt: 1, dome: 1, pz: -4, cz: 3, hz: 6, hy: 34, open: 0.55, earL: 0.45, earR: 0.45, tl: -0.2, tc: 0, ts: 1.2, tsc: 0.5, tw: 0}),
    // low battery: lying down, to keep what is left
    saving: pose({open: 0.35}, CURL),
    sleep: asleep,
    // no connection: flat out, and nothing comes through
    lost: pose({lost: 1, open: 0.45}, SPRAWL),
    nod: pose({open: 0.3, hpitch: 0.28, hroll: 0.2, hy: 27, hz: 9, earL: 0.25, earR: 0.25}, SIT),
    watch: null,
    gone: pose({melt: 1, open: 0, earL: 0.7, earR: 0.7}),
};
const LAIN = ['sleep', 'saving'];           // it lies down to these, and gets up from them

const near = d => Math.atan2(Math.sin(d), Math.cos(d));

export class Perch {
    constructor(held = 'sit') {
        this.held = held;
        this.move = null;
        this._next = null;
        this.sunk = held === 'gone' ? 1 : 0;
        this._t = 0;
        this._from = null;
        this._blend = 1;
        this._over = 0.35;
        this._look = [0, 0];
        this._want = [0, 0];
        this._blink = 1;
        this._paw = 'dabRight';
        this._since = Infinity;
        this._hold = -1;
    }

    /** The pose to keep. It melts away for `gone`, and pours out again after it. */
    hold(name) {
        if (!Object.hasOwn(HOLDS, name) || name === this.held)
            return;
        const was = this.held, down = LAIN.includes(name), up = LAIN.includes(was);
        // whatever it is doing it finishes, unless it has to get up, lie down or go
        if (this.move && down === up && name !== 'gone') {
            this.held = name;
            return;
        }
        this._leave(was === 'gone' || name === 'gone' ? 0.5 : name === 'puddle' || was === 'puddle' ? 1.3 : 0.7);
        this.held = name;
        this._t = 0;
        this._next = null;
        this.move = down === up || [was, name].includes('gone') || name === 'puddle' ? null : down ? 'nestle' : 'rouse';
    }

    /** Goes on from this picture instead of from its own. */
    take(from) {
        this._from = from;
    }

    play(name) {
        if (name === 'happy') {
            this.play('tumble');
            this._next = 'perk';
            return;
        }
        const move = MOVES[name];
        if (!move || move.loop || this.held === 'gone' || name === this.move)
            return;
        const lies = LAIN.includes(this.held);
        this._leave(lies ? 0.45 : 0.16);
        this.move = name;
        this._next = lies ? 'nestle' : null;
        this._t = 0;
    }

    // from here on the picture is mixed from what is on screen now
    _leave(over) {
        this._from = this._raw();
        this._blend = 0;
        this._over = over;
    }

    press() {
        this._hold = 0;
    }

    release() {
        if (this._hold >= 0 && this._hold < 0.35) {
            if (this._since < 0.7)
                this._paw = this._paw === 'dabLeft' ? 'dabRight' : 'dabLeft';
            this.play(this._since < 0.7 ? this._paw : 'rub');
            this._since = 0;
        }
        this._hold = -1;
    }

    /** The button went up where nobody could tell it. */
    drop() {
        this._hold = -1;
    }

    scroll() {
        this.play('tumble');
    }

    /** Where the pointer is from the cat: right and down, -1 to 1. (0, 0) looks ahead again. */
    look(x, y) {
        this._want = [clamp(x, -1, 1), clamp(y, -1, 1)];
    }

    blink() {
        if (this.still)
            this._blink = 0;
    }

    /** One breath, for a sleeper. */
    breathe() {
        if (this.still && this.held === 'sleep')
            this.move = 'doze';
    }

    get still() {
        return !this.move && this._blend >= 1 && this._blink >= 1 && this._hold < 0 && this.held !== 'watch' &&
            this._look.every((v, i) => v === this._want[i]) && this.sunk === (this.held === 'gone' ? 1 : 0);
    }

    tick(dt) {
        dt = Math.min(dt, 0.1);
        this._since += dt;
        this._blend = Math.min(1, this._blend + dt / this._over);
        this._blink = Math.min(1, this._blink + dt / 0.24);
        this._look = this._look.map((v, i) => {
            const d = this._want[i] - v;
            return Math.abs(d) < 0.01 ? this._want[i] : v + d * Math.min(1, dt * 9);
        });
        const sink = this.held === 'gone';
        if (!sink || this._blend >= 1)      // it is a puddle first, then it sinks into the bar
            this.sunk = clamp(this.sunk + (sink ? dt : -dt) / 0.35);
        if (this._hold >= 0) {
            const was = this._hold;
            this._hold += dt;
            if (was < 0.35 && this._hold >= 0.35)
                this.play('pounce');
        }
        const move = MOVES[this.move ?? this.held];
        if (this.move) {
            this._t += dt / move.seconds;
            if (this._t >= 1) {
                const next = this._next;
                if (!move.loop)         // a breath ends in the picture it began with
                    this._leave(0.35);
                this.move = this._next = null;
                this._t = 0;
                if (next)
                    this.move = next;
            }
        } else if (this.held === 'watch') {
            this._t = (this._t + dt / move.seconds) % 1;
        }
    }

    _raw() {
        const now = this.move ? MOVES[this.move].at(Math.min(1, this._t))
            : this.held === 'watch' ? MOVES.watch.at(this._t) : HOLDS[this.held];
        return this._blend < 1 ? mix(this._from, now, smooth(this._blend), true) : now;
    }

    pose() {
        const p = {...this._raw()}, [x, y] = this._look;
        if (x || y) {
            const eyes = 1 - this._playing;
            p.lookx = clamp(p.lookx + x * eyes, -1, 1);
            p.looky = clamp(p.looky - y * eyes, -1, 1);
            p.hyaw = near(p.hyaw + x * 0.35 * eyes);
        }
        if (this._blink < 1)
            p.open *= 1 - 0.95 * Math.sin(this._blink * Math.PI);
        p.yaw = near(p.yaw + SIDE);
        return p;
    }

    get _playing() {
        return this.move ? 1 : 0;
    }
}
