// Venom's dialogs in numbers, free of GNOME: a heavy drop gathers under the island, falls on a neck that gets thinner, stops
// with its own weight and spreads into the box; the neck snaps. Going back, a thread takes hold of the box, draws it together
// and up. In logical pixels, from the middle of the box's upper edge. tar-look.js draws it, dialogs.js has the boxes.
import {clamp, ease, loose, mix, pad, spring} from './strand.js';

export const [LONG, BACK] = [0.74, 0.42];       // seconds there and back
export const MOST = 2;                          // strands: the neck, or what is left of it at both ends
const [LETS_GO, LANDS, SNAPS] = [0.09, 0.30, 0.46];
const HOLDS = 0.07;                             // closing: the thread has reached the box
const DROP = [48, 52], KNOT = [26, 44];         // how large it is falling, and drawn together
const HEAVY = {stiffness: 520, damping: 25, eps: 0.25}, CALM = {...HEAVY, damping: 45};

export class Tar {
    constructor(random = Math.random) {
        this.seed = 1 + 59 * random();
        this.width = this.height = 0;
        this.source = [0, 0];
        this.wide = spring(DROP[0], 420, 30, 0.25);
        this.high = spring(DROP[1], 380, 28, 0.25);
        this.y = spring(0, HEAVY.stiffness, HEAVY.damping, HEAVY.eps);
        this.put(false);
    }

    /** source: [x, y] it hangs from. */
    lay(width, height, source) {
        Object.assign(this, {width, height, source});
        if (this.opening && this.landed)
            this._aim();
    }

    /** All of it there and dry, or nothing of it. */
    put(up) {
        this.opening = this.landed = up;
        this.bare = !up;
        this.t = up ? LONG : BACK;
        this.wet = this.pull = 0;
        this.sharp = up ? 1 : 0;        // how much its corners are the box's
        this.cut = up ? 1 : null;       // seconds since the neck snapped
        if (up) {
            this._aim();
            for (const each of [this.wide, this.high, this.y])
                each.reset(each.target);
        }
    }

    open() {
        if (this.opening)
            return;
        const {bare} = this, {w, h, y} = this.shape;
        this.opening = true;
        this.bare = false;
        this.landed = !bare;
        this.cut = null;
        this.t = bare ? 0 : LANDS;
        this.y.config = bare ? HEAVY : CALM;
        this.wide.reset(bare ? DROP[0] : w);
        this.high.reset(bare ? DROP[1] : h);
        this.y.reset(bare ? this._top : y);
        if (bare)
            [this.wet, this.sharp] = [1, 0];
        else
            this._aim();
        this.pull = 0;
    }

    close() {
        if (!this.opening)
            return;
        this.was = {...this.shape, wet: this.wet, sharp: this.sharp};
        this.opening = false;
        this.t = this.cut === null ? HOLDS : 0;     // the neck still holds it
        this.pull = 0;
    }

    /** Whether it still moves. */
    step(dt) {
        if (!this.width)            // not laid out yet: it waits
            return true;
        this.t += dt;
        return this.opening ? this._down(dt) : this._up();
    }

    get _top() {
        return this.source[1] + 9;
    }

    _aim() {
        this.wide.target = this.width;
        this.high.target = this.height;
        this.y.target = this.height / 2;
    }

    _down(dt) {
        const {t} = this;
        if (!this.landed && t < LANDS) {
            this.y.reset(mix(this._top, this.height / 2, 0.05 * ease(0, 0.12, t) + 0.95 * clamp((t - LETS_GO) / (LANDS - LETS_GO)) ** 2.1));
            return true;
        }
        if (!this.landed) {
            this.landed = true;
            this.y.reset(this.height / 2);
            this._aim();
            this.y.speed = 900;
        }
        const still = [this.wide, this.high, this.y].map(each => each.step(dt)).every(Boolean);
        if (t > SNAPS)
            this.cut = this.cut === null ? 0 : this.cut + dt;
        // turned round while dry it gets wet, and dry again, but not at once
        const wet = 1 - ease(0.44, 0.70, t);
        this.wet += clamp(wet - this.wet, -dt * 12, dt * 12);
        this.sharp = Math.max(this.sharp, ease(0.36, 0.6, t));
        if (t < LONG || !still || this._left)
            return true;
        this.wet = 0;
        return false;
    }

    _up() {
        const {t, was} = this, pull = this.pull = clamp((t - 0.09) / 0.30);
        this.wet = mix(was.wet, 1, ease(0.02, 0.14, t));
        this.sharp = was.sharp * (1 - ease(0, 0.4, pull));
        this.bare = t >= BACK;
        return !this.bare && pull <= 1;
    }

    /** Where it is: its middle and its size. */
    get shape() {
        if (this.opening) {
            const {t, landed} = this, big = landed ? 1 : ease(0, 0.12, t), fall = landed ? 0 : Math.sin(Math.PI * clamp((t - LETS_GO) / (LANDS - LETS_GO)));
            return this._over({w: this.wide.value * mix(0.5, 1, big) * (1 - 0.18 * fall), h: this.high.value * mix(0.4, 1, big) * (1 + 0.5 * fall), y: this.y.value});
        }
        if (this.bare || !this.was)
            return this._over({w: 0, h: 0, y: this._top});
        const {was, pull} = this, knot = ease(0, 0.55, pull), gone = 1 - ease(0.8, 1, pull);
        return this._over({w: mix(was.w, Math.min(was.w, KNOT[0]), knot) * gone, h: mix(was.h, Math.min(was.h, KNOT[1]), knot) * (1 + 0.6 * pull * (1 - pull)) * gone,
            y: mix(was.y, this._top - 9, pull ** 1.9)});
    }

    // on its way down it comes from beside the box to its middle
    _over(shape) {
        const {_top: top} = this;
        return {...shape, x: this.source[0] * (1 - clamp((shape.y - top) / Math.max(1, this.height / 2 - top)))};
    }

    // how much is left of a snapped neck
    get _left() {
        const left = this.cut === null ? 0 : Math.min(42, 0.42 * Math.abs(this.source[1])) * Math.exp(-this.cut * 9);
        return left < 2.5 ? 0 : left;
    }

    _strands({x, y, h}) {
        const {opening, t, cut, source, bare} = this, top = y - h / 2;
        if (bare)
            return [];
        if (opening && cut !== null) {
            const left = this._left, limp = 4 * Math.min(1, cut * 7);
            return left ? [[0, 5.5, source, left], [limp, 3.6, [x, top + 2], -0.6 * left]].map(([sag, thick, from, far]) => {
                const strand = loose(from, [from[0], from[1] + far], thick, 1.4);
                strand[1][2] = sag;
                return strand;
            }) : [];
        }
        const grip = opening ? 1 : 1 - (1 - clamp(t / HOLDS)) ** 3, end = [mix(source[0], x, grip), mix(source[1], top + 6, grip)];
        const far = Math.hypot(end[0] - source[0], end[1] - source[1]);
        if (far < 2)
            return [];
        const full = clamp(far / 40, 0.4), root = (opening ? mix(8, 15, this.landed ? 1 : ease(0, 0.12, t)) : mix(6, 13, this.pull) * (1 - ease(0.8, 1, this.pull))) * full;
        const thin = opening ? mix(12, 1.7, ease(0.05, 0.4, t)) : 2.2;
        return [[[...source, ...end], [Math.max(root, thin), thin, 3, root * 1.5 + 1]]];
    }

    /** What tar-look.js needs. body: its corner and size; more: its corners, how wet, how ragged, the seed. */
    uniforms(corner = 16) {
        const {shape, wet, sharp, opening, t, seed} = this, {x, y, w, h} = shape, list = this._strands(shape);
        const rag = opening ? 4 * wet * ease(0.3, 0.4, t) : 5 * Math.sin(Math.PI * this.pull);
        return {
            body: [x - w / 2, y - h / 2, w, h],
            more: [mix(Math.min(w, h) / 2, corner, sharp), wet, rag, seed],
            count: list.length,
            ends: pad(list.map(each => each[0]), MOST, 4),
            ways: pad(list.map(each => each[1]), MOST, 4),
        };
    }
}
