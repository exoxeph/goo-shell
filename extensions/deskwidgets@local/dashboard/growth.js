// One goo body growing out of what summoned it, and swallowed back into it.
// Two ways to join what it grows from:
//  - inside: the anchor already sits in goo (blobbar's pills). The body starts in the anchor's middle, a little bud
//    swells around it, and no hairline is drawn there, so the shapes join without a seam. Drawn under the anchor.
//  - edge: the anchor is drawn over (Isle's glass bar, the island). The goo leaves the anchor's flat edge on curved
//    shoulders, is cut along that edge so it never covers the anchor, and drains back up into it.
// Everything shrinks to nothing together, so nothing is left to vanish when the body is put away.
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {Goo} from './goo.js';
import {ISLAND, LIFE, Spring} from './spring.js';

const PILL = {width: 200, height: 32};   // where to hang from when Isle's island is not there

export const NONE = [0, 0, 0, 0];
export const grow = (r, by) => [r[0] - by, r[1] - by, r[2] + by, r[3] + by];
export const area = r => Math.max(0, r[2] - r[0]) * Math.max(0, r[3] - r[1]);
export const validRect = rect => rect.length === 4 && rect.every(Number.isFinite) && rect[2] > rect[0] && rect[3] > rect[1];
export const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/** An actor's rectangle on screen, or null when it is not there to measure. */
export function rectOf(actor) {
    if (!actor?.mapped)
        return null;
    const [x, y] = actor.get_transformed_position();
    const [w, h] = actor.get_transformed_size();
    return Number.isFinite(x) && Number.isFinite(y) && w > 1 && h > 1 ? [x, y, x + w, y + h] : null;
}

/** Isle's island on screen, whatever state it is in; undefined without Isle. */
export const islandActor = () => Main.layoutManager.uiGroup.get_children().find(a => a.name === 'isleIsland');

/** Isle's island (its shoulders left out), or a pill-sized spot in the middle of the top edge if it is not there. */
export function islandRect(scale) {
    const island = islandActor();
    const rect = island?.visible ? rectOf(island) : null;
    if (rect) {
        const shoulder = Math.max(0, island._shoulder?.value ?? 0);
        return [rect[0] + shoulder, rect[1], rect[2] - shoulder, rect[3]];
    }
    const monitor = Main.layoutManager.primaryMonitor;
    const mid = monitor.x + monitor.width / 2;
    return [mid - PILL.width * scale / 2, monitor.y, mid + PILL.width * scale / 2, monitor.y + PILL.height * scale];
}

export class Growth {
    /** `inside`: see above. `place(canvas)`: puts the canvas where it belongs among the screen's pieces. `mood`: `light` has no
     * strands and no ripple, `hurry` is how much quicker than Isle it moves. `snug`: what grows to fill the screen, where
     * painting every pixel of it from the start costs more than laying out again as it grows. */
    constructor({inside, place, mood = {light: false, hurry: 1}, snug = false}) {
        this.snug = snug;
        this.inside = inside;
        this.mood = mood;
        this.rect = [0, 1, 2, 3].map(() => new Spring(0, ISLAND));
        this.life = new Spring(0, LIFE);
        this.open = this.shown = false;
        this.target = this.full = this.start = null;
        this.down = true;
        this.canvas = new St.Widget({reactive: false, visible: false, style: 'background-color: black;'});
        this._effect = new Goo();
        this.canvas.add_effect(this._effect);
        this.canvas.connect('destroy', () => (this.canvas._gone = true));
        place(this.canvas);
    }

    // the point the body starts from and is swallowed back into
    _seed(anchor) {
        const x = (anchor[0] + anchor[2]) / 2;
        const y = this.inside ? (anchor[1] + anchor[3]) / 2 : this.down ? anchor[3] : anchor[1];
        return [x, y, x, y];
    }

    /** Starts growing (or turns back if it was being swallowed). `down`: the body is below the anchor. */
    grow(anchor, down) {
        this.down = down;
        this.open = true;
        if (!this.shown) {
            const seed = this._seed(anchor);
            this.rect.forEach((spring, i) => spring.reset(seed[i]));
            this.start = seed;
        }
        this.life.reset(this.mood.light ? 0 : 1);
        this.life.target = 0;
        if (!this.shown)
            this._canvasBox = null;
        this.shown = true;
        this.canvas.show();
    }

    /** Starts being swallowed back into the anchor. */
    swallow() {
        if (!this.open)
            return;
        this.open = false;
        this.start = this.rect.map(s => s.value);
        this.life.reset(this.mood.light ? 0 : 0.7);
        this.life.target = 0;
    }

    /**
     * One frame. `target` is where the body is going while open (null: keep the last). Returns
     * {moving, left (how much of the body is there, 0-1), grown (how close to its full size), done (swallowed: hide)}.
     */
    step(dt, {anchor, target, radius, scale: s, time, frozen}) {
        if (this.open && target) {
            this.target = target;
            this.full = area(target);
        }
        const goal = this.open ? this.target : this._seed(anchor);
        if (!goal)
            return {moving: this.open, left: 0, grown: 0, done: !this.open};
        this.rect.forEach((spring, i) => (spring.target = goal[i]));
        let moving = false;
        if (!frozen) {
            const still = !St.Settings.get().enable_animations;
            for (const spring of [...this.rect, this.life]) {
                if (still)
                    spring.reset(spring.target);
                // the strands let go a little sooner than the body comes to rest, or they are what you wait for
                moving = !spring.step(spring === this.life ? dt * Math.min(1.5, this.mood.hurry) : dt) || moving;
            }
        }
        const body = this.rect.map(spring => spring.value);
        const grown = this.target ? Math.min(1, area(body) / Math.max(1, area(this.target))) : 0;
        const left = Math.sqrt(Math.min(1, area(body) / Math.max(1, this.full ?? area(body))));
        if (!this.open && !moving && !frozen)
            return {moving: false, left: 0, grown, done: true};
        this._draw(anchor, body, radius, s, time, left, grown);
        return {moving, left, grown, done: false};
    }

    _draw(anchor, body, radius, s, time, left, grown) {
        if (![...anchor, ...body].every(Number.isFinite))
            return;
        const pad = 40 * s;
        let all = this._canvasBox;
        const need = [Math.min(anchor[0], body[0]) - pad, Math.min(anchor[1], body[1]) - pad,
            Math.max(anchor[2], body[2]) + pad, Math.max(anchor[3], body[3]) + pad];
        // room for all of it from the start: every change of size makes GNOME lay the whole desktop out again
        if (!all || this.snug || need.some((v, i) => i < 2 ? v < all[i] : v > all[i])) {
            const room = this.snug ? need : grow(this.open && this.target ? this.target : body, pad + 12 * s);
            const old = this.snug ? need : all ?? need;
            all = this._canvasBox = need.map((v, i) => Math.round(Math[i < 2 ? 'min' : 'max'](v, room[i], old[i])));
            // its parent fills the screen; a transformed position is NaN until that has been laid out
            const {x: px, y: py} = this.canvas.get_parent();
            this.canvas.set_position(all[0] - px, all[1] - py);
            this.canvas.set_size(all[2] - all[0], all[3] - all[1]);
        }
        const local = r => [r[0] - all[0], r[1] - all[1], r[2] - all[0], r[3] - all[1]];
        // a round blob while small, its own corners once it is there
        const roundest = Math.min(body[2] - body[0], body[3] - body[1]) / 2;
        const corner = Math.max(radius, roundest + (radius - roundest) * Math.pow(grown, 0.6));
        const down = this.down;
        const speed = this.rect.reduce((sum, spring) => sum + Math.abs(spring.speed), 0);
        const life = Math.max(0, this.life.value);
        this._effect.setUniforms({
            frame: [all[2] - all[0], all[3] - all[1]],
            body: local(body),
            bud: this.inside ? local(this._bud(anchor, s, left)) : NONE,
            neck: local(this._neck(anchor, body, s, left)),
            root: this.inside ? NONE : local(this._root(anchor, s, left)),
            edge: this.inside ? [0, 0] : [(down ? anchor[3] : anchor[1]) - all[1], down ? 1 : -1],
            quiet: this.inside ? local(grow(anchor, 14 * s)) : NONE,
            look: [corner, down ? 1 : -1, 22 * s, this.mood.light ? 0 : Math.min(1, speed / (900 * s) + life * 0.6)],
            goo: [Math.min(40, 14 + speed * 0.012) * s, life, time, s],
        });
        this.canvas.queue_redraw();
    }

    // inside: the anchor swollen a little while the body is out, shrinking into its middle as it is swallowed
    _bud(anchor, s, left) {
        const amount = Math.min(1, left * 1.5);
        if (amount < 0.01)
            return NONE;
        const cx = (anchor[0] + anchor[2]) / 2, cy = (anchor[1] + anchor[3]) / 2;
        return lerp([cx, cy, cx, cy], grow(anchor, 3 * s), amount);
    }

    // edge: the flat part of the anchor's edge (its rounded ends left out), as a thin strip just inside it, shrinking
    // to its middle as the body is swallowed; melting into it gives the curved shoulders
    _root(anchor, s, left) {
        const h = anchor[3] - anchor[1];
        const amount = Math.min(1, left * 1.5);
        const cx = (anchor[0] + anchor[2]) / 2;
        const half = Math.max(0, (anchor[2] - anchor[0] - h) / 2) * amount;
        if (half < 0.25)
            return NONE;
        const y = this.down ? anchor[3] : anchor[1];
        return this.down ? [cx - half, y - 6 * s, cx + half, y + 1] : [cx - half, y - 1, cx + half, y + 6 * s];
    }

    // a waist from the anchor into the body, narrower than both, never wider than what is left of the body
    _neck(anchor, body, s, left) {
        const half = Math.min(34 * s, (anchor[2] - anchor[0]) * 0.32, (body[2] - body[0]) * 0.3) * Math.min(1, left * 1.5);
        if (half < 0.25)
            return NONE;
        const mid = Math.max(body[0] + half, Math.min(body[2] - half, (anchor[0] + anchor[2]) / 2));
        // edge: from the anchor's edge (nothing is drawn over it); inside: from inside the anchor
        const into = this.inside ? 10 * s : 2 * s;
        const [from, to] = this.down ? [anchor[3] - into, body[1] + 14 * s] : [body[3] - 14 * s, anchor[1] + into];
        return to > from ? [mid - half, from, mid + half, to] : NONE;
    }

    /** Puts the body `t` of the way from where it started to where it is going. */
    freeze(t, anchor) {
        const goal = this.open ? this.target : anchor && this._seed(anchor);
        if (!goal || !this.start)
            return;
        lerp(this.start, goal, t).forEach((v, i) => this.rect[i].reset(v));
        this.life.reset(1 - t);
    }

    hide() {
        this.shown = false;
        if (!this.canvas._gone)
            this.canvas.hide();
    }

    destroy() {
        if (!this.canvas._gone)
            this.canvas.destroy();
    }
}
