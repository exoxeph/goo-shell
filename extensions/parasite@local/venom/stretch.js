// Venom's taskbar previews in numbers, free of GNOME: a handful of the bar is pulled up from the app pointed at, holes open
// between its cords, and the top of it dries into the panel the previews are in. In logical pixels, from the monitor's corner.
// stretch-look.js draws it, preview.js has the taskbar's side.
import {clamp, ease, keyed, mix, spring} from './strand.js';

export const [UP, DOWN] = [0.62, 0.34];     // seconds
const HELD = 0.07;                          // on the way back it lets the pictures go first
const [REACH, MOST] = [24, 66];             // how far the cords lean to a side, and half their width at the panel
const FAINT = 0.12;                         // pictures as pale as this may be left behind

// how far it is pulled, how closed the cords are, how far the panel is dry, their waist, how rough the panel is, the pictures
const there = v => [keyed([[0, 0], [0.1, 0.3], [0.17, 0.36], [0.33, 1.05], [0.44, 0.993], [0.54, 1]], v), mix(1.2, 0.42, ease(0.06, 0.5, v)),
    mix(-0.2, 1, ease(0.26, UP, v)), 0.55 * ease(0.1, 0.4, v), 12 * (1 - ease(0.35, 0.6, v)), ease(0.32, 0.46, v)];
const back = v => [keyed([[HELD, 1], [0.15, 0.74], [DOWN, 0]], v), mix(0.42, 1.2, ease(0, 0.2, v)), mix(1, -0.2, ease(0, 0.1, v)),
    0.55 * (1 - ease(0.16, DOWN, v)), 12 * ease(0.02, 0.12, v), 0];

/** Some panel that hangs on an app in the bar, and goes along with it. */
export class Hung {
    root = spring(0, 300, 30);

    /** Where the app's middle is, the panel, and the upper edge of the bar. */
    lay({root, panel, top}) {
        if (this.panel)
            this.root.target = root;
        else
            this.root.reset(root);
        Object.assign(this, {panel, top});
    }
}

export class Pull extends Hung {
    constructor(random = Math.random) {
        super();
        this.seed = 1 + 59 * random();
        this.up = false;
        this.t = DOWN;
        this.was = null;        // what it was when it was turned round, and since when
        this.since = 0;
        this.seen = 0;
    }

    get gone() {
        return !this.up && this.t >= DOWN;
    }

    /** Seconds the way takes. */
    get long() {
        return this.up ? UP : DOWN;
    }

    open() {
        this._turn(true, there, UP, (now, g) => now >= g);
    }

    close() {
        this._turn(false, back, DOWN, (now, g) => now <= g);
    }

    // round to the other way, from as far as it is
    _turn(up, path, long, met) {
        if (this.up === up)
            return;
        const fresh = this.gone, was = this._now;
        this.up = up;
        this.t = 0;
        this.was = null;
        if (fresh)
            return;
        was[5] = this.seen;
        while (this.t < long && !met(path(this.t)[0], was[0]))
            this.t += 0.004;
        this.was = was;
        this.since = 0;
    }

    get _now() {
        const now = (this.up ? there : back)(this.t), {was} = this;
        return was ? now.map((v, i) => mix(was[i], v, ease(0, 0.09, this.since))) : now;
    }

    /** How opaque the pictures are to be, on the way there. */
    get contents() {
        return this._now[5];
    }

    /** `seen`: how opaque the pictures are now. Whether it still moves. */
    step(dt, seen) {
        this.seen = seen;
        const {long} = this, held = !this.up && seen > FAINT && this.t <= HELD;
        this.t = Math.min(held ? HELD : long, this.t + dt);
        this.since += dt;
        if (this.since > 0.09)
            this.was = null;
        const still = this.root.step(dt);
        return this.t < long || !!this.was || !still;
    }

    /** What stretch-look.js needs. */
    uniforms() {
        const [g, closed, dry, waist, rough] = this._now, {panel, top, seed} = this, root = this.root.value;
        // however wide the panel is, it goes too far by a few pixels only
        const by = g > 1 || this.up && this.t > 0.33 ? 1 + (g - 1) * Math.min(1, 190 / panel[2]) : g;
        const r = [root - 24, top + 2, 48, 20].map((v, i) => mix(v, panel[i], by));
        const half = Math.min(0.43 * r[2], MOST), middle = r[0] + r[2] / 2;
        return {
            panel: r,
            neck: [root, clamp(clamp(middle, root - REACH, root + REACH), r[0] + half, r[0] + r[2] - half), half, mix(30, 24, clamp(g))],
            pull: [closed, dry, waist, rough],
            state: [seed, top],
        };
    }
}
