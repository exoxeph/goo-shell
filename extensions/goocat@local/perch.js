// SPDX-License-Identifier: GPL-3.0-or-later
// The cat on its perch: it holds a pose, plays a move, and goes back to the pose. It never wanders. No GNOME in here.
// `still` says that nothing would change in the next frame, so nothing has to be drawn.
import {MOVES, REST, SIT, LOAF, CURL, COIL, clamp, mix, pose, smooth, track, window01} from './cat/moves.js';

const SIDE = -0.35;             // turned a little, so that it has a shape and not only a face
const TAU = Math.PI * 2;

// Drawn to be read at the height of a taskbar: big clear shapes, no small paws.
const PUDDLE = pose({melt: 1, dome: 1, squash: 1, pz: -4, cz: 3, hz: 6, hy: 34, open: 0.55, earL: 0.45, earR: 0.45,
    tl: -0.2, tc: 0, ts: 1.2, tsc: 0.5, tw: 0});
const FLOP = pose({py: 7.5, pz: -8, cy: 7, cz: 4, hy: 12, hz: 12, hroll: 0.16, dizzy: 1, stars: 1, fx: 0.4, earL: 0.7, earR: 0.7,
    flx: 13, frx: -13, flz: 12, frz: 12, blx: 12, brx: -12, blz: -10, brz: -10, tl: -0.7, tc: 0.1, ts: 0.9, tsc: 0.4, tw: 0});

/** The poses it can hold. `load` is the only one that keeps moving, and whoever asks for it has to end it. */
export const HOLDS = {
    sit: SIT,
    alert: pose({hy: 33, cy: 19, earL: -0.12, earR: -0.12}, SIT),
    flat: pose({py: 7, cy: 7, hy: 13, hz: 13, open: 0.5, earL: 0.35, earR: 0.35, flz: 14, frz: 14, flx: 8, frx: -8, tw: 0}, LOAF),
    puddle: PUDDLE,
    curl: pose({fx: 0.35}, CURL),
    sleep: pose({zzz: 1, fx: 0.35}, CURL),
    dizzy: FLOP,
    drowsy: pose({open: 0.4, hpitch: 0.1, earL: 0.15, earR: 0.15}, SIT),
    load: null,
    gone: pose({melt: 1, open: 0, earL: 0.7, earR: 0.7}),
};

const spin = pose({py: 13, cy: 14, hy: 27, hz: 11, flx: 8, frx: -8, blx: 8, brx: -8, dizzy: 1, tl: 0.1, tc: 0.02});
function fall(t) {
    const p = track([[0, REST], [0.1, spin], [0.42, spin], [0.52, pose({squash: 0.86}, FLOP)], [0.6, FLOP], [0.84, FLOP], [1, SIT]], t);
    p.yaw = (smooth(clamp(t / 0.48)) * TAU * 2) % TAU;
    p.stars = window01(t, 0.5, 0.58, 0.82, 0.92);
    p.fx = t * 4;
    return p;
}
// one paw on the glass: something wants you, nothing is wrong
function tap(t) {
    const up = pose({fly: 33, flz: 9, flx: 17, hyaw: 0.15, hroll: -0.1, cx: -1}, SIT), hit = pose({fly: 25, flz: 13, flx: 20}, up);
    const p = track([[0, SIT], [0.2, up], [0.32, hit], [0.44, up], [0.56, hit], [0.7, up], [1, SIT]], t);
    p.hitL = Math.max(window01(t, 0.28, 0.32, 0.34, 0.44), window01(t, 0.52, 0.56, 0.58, 0.68));
    p.fx = clamp((t % 0.24) / 0.2);
    return p;
}
const perk = t => track([[0, COIL], [0.3, pose({up: 5, happy: 0.6}, HOLDS.alert)], [0.55, HOLDS.alert], [0.8, HOLDS.alert], [1, SIT]], t);

const OWN = {
    fall: {seconds: 2.9, at: fall},
    tap: {seconds: 1.4, at: tap},
    perk: {seconds: 1.3, at: perk},
    load: {seconds: 2.6, loop: true, at: MOVES.load.at},
};
const moveOf = name => OWN[name] ?? MOVES[name] ?? null;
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
        this._swatted = 1;
        this._since = Infinity;
        this._hold = -1;
    }

    /** The pose to keep. It melts away for `gone`, and pours out again after it. */
    hold(name) {
        if (!Object.hasOwn(HOLDS, name) || name === this.held)
            return;
        const was = this.held;
        this._leave(was === 'gone' || name === 'gone' ? 0.5 : name === 'puddle' || was === 'puddle' ? 1.3 : 0.7);
        this.held = name;
        this._t = 0;
        if (name === 'gone')
            this.move = this._next = null;
    }

    /** Goes on from this picture instead of from its own. */
    take(from) {
        this._from = from;
    }

    play(name) {
        if (name === 'happy') {
            this.play('roll');
            this._next = 'perk';
            return;
        }
        const move = moveOf(name);
        if (!move || move.loop || this.held === 'gone')
            return;
        this._leave(0.16);
        this.move = name;
        this._next = null;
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
            const quick = this._since < 0.7;
            this._swatted = -this._swatted;
            this.play(quick ? (this._swatted > 0 ? 'right' : 'left') : 'purr');
            this._since = 0;
        }
        this._hold = -1;
    }

    /** The button went up where nobody could tell it. */
    drop() {
        this._hold = -1;
    }

    scroll() {
        if (this.move !== 'roll')
            this.play('roll');
    }

    /** Where the pointer is from the cat: right and down, -1 to 1. (0, 0) looks ahead again. */
    look(x, y) {
        this._want = [clamp(x, -1, 1), clamp(y, -1, 1)];
    }

    blink() {
        if (this.still)
            this._blink = 0;
    }

    get still() {
        return !this.move && this._blend >= 1 && this._blink >= 1 && this._hold < 0 && this.held !== 'load' &&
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
                this.play('both');
        }
        const move = moveOf(this.move ?? this.held);
        if (this.move) {
            this._t += dt / Math.min(3, move.seconds);
            if (this._t >= 1) {
                const next = this._next;
                this._leave(0.35);
                this.move = this._next = null;
                this._t = 0;
                if (next)
                    this.play(next);
            }
        } else if (this.held === 'load') {
            this._t = (this._t + dt / move.seconds) % 1;
        }
    }

    _raw() {
        const now = this.move ? {...moveOf(this.move).at(Math.min(1, this._t))}
            : this.held === 'load' ? OWN.load.at(this._t) : HOLDS[this.held];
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
