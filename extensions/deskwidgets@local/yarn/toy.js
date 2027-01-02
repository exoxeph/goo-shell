// SPDX-License-Identifier: GPL-3.0-or-later
// The ball of yarn out on the desktop: you pick it up and throw it, the cards are the walls, and the cat, if it is on
// and has nothing better to do, comes to play. It lies in the cards' own layer, so windows cover it.
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Ball} from './ball.js';

const RADIUS = 22, CAT = 1.35, FASTEST = 9000, FLICK = 90;       // css px, css px a cat unit, px/s, ms a throw is measured over
const COLOR = [0.95, 0.42, 0.36], DARK = [0.62, 0.2, 0.2];

// Where each ball was left, for as long as you are logged in: the lock screen turns all this off and on again.
const left = new Map();

/** Draws the ball at (0, 0) with radius r. */
export function drawBall(cr, r) {
    cr.arc(0, 0, r, 0, Math.PI * 2);
    cr.setSourceRGBA(...COLOR, 1);
    cr.fillPreserve();
    cr.clip();
    cr.setLineWidth(r * 0.1);
    cr.setSourceRGBA(...DARK, 0.75);
    for (const [turn, lines] of [[0.2, [-0.62, -0.32, 0, 0.32, 0.62]], [1.5, [-0.45, -0.15, 0.15]], [2.6, [0.35, 0.65]]]) {
        cr.save();
        cr.rotate(turn);
        for (const o of lines) {
            cr.moveTo(-r, o * r);
            cr.curveTo(-r * 0.4, (o + 0.28) * r, r * 0.4, (o + 0.28) * r, r, o * r);
            cr.stroke();
        }
        cr.restore();
    }
    cr.resetClip();
}

export class Toy {
    ball = null;
    /** Called when the ball is taken out or put back. */
    onChange = () => {};

    constructor(id, card, grid) {
        this._id = id;
        this._card = card;
        this._grid = grid;
        this._laid = () => this._lay();
        grid.laid.add(this._laid);
        this._mapped = card.connect('notify::mapped', this._laid);
    }

    get out() {
        return left.has(this._id);
    }

    /** Out of the basket: into the hand at (x, y) on the stage, or, without one, with a little throw. */
    take(x, y) {
        const place = this._grid.walls();
        if (!place || this.out)
            return;
        const [cx, cy] = [this._card.x + this._card.width / 2, this._card.y + this._card.height / 2];
        left.set(this._id, {x: x ?? cx, y: y ?? cy, angle: 0});
        this._lay(place);
        if (!this.ball) {           // its card isn't on the desktop just now
            left.delete(this._id);
            return;
        }
        if (x !== undefined)
            this._pick(x, y);
        else
            this._throw((place.room.x + place.room.width / 2 > cx ? 1 : -1) * 700 * place.scale, 260 * place.scale);
        this.onChange();
    }

    putBack() {
        left.delete(this._id);
        this._clear();
        this.onChange();
    }

    // ── what the cat sees ───────────────────────────────────────────────────

    get x() { return this.ball.x; }

    get y() { return this.ball.y; }

    get r() { return this.ball.r; }

    get room() { return this.ball.room; }

    get still() { return !this.ball || this.ball.still; }

    get held() { return !!this._grab; }

    push(vx, vy) {
        if (!this.held && this.ball) {
            this.ball.throw(vx, vy);
            this._run();
        }
    }

    /** Pulled along the floor, no further than the cards let it. */
    tug(dx, dy) {
        if (this.held || !this.ball)
            return;
        this.ball.x += dx;
        this.ball.y += dy;
        this.ball.free();
        this.ball.angle += dx / this.ball.r * 0.4;
        this._put();
    }

    // ────────────────────────────────────────────────────────────────────────

    _lay(place = this.out && this._card.mapped ? this._grid.walls() : null) {
        if (!place || !this._card.mapped || this._card.get_parent() !== place.parent)
            return this._clear();
        const r = RADIUS * place.scale;
        if (this.ball && this.ball.r !== r)
            this._clear();
        if (!this.ball) {
            const {x, y, angle} = left.get(this._id);
            this.ball = Object.assign(new Ball(x, y, r), {angle});
            this._make(place, r);
        }
        this.ball.room = place.room;
        this.ball.walls = place.walls;
        this.ball.free();
        this._put();
    }

    _make({parent}, r) {
        const size = Math.ceil(r * 2.5);
        this.actor = new St.Widget({name: 'gooYarn', reactive: true, accessible_name: 'Ball of yarn', width: size, height: size,
            layout_manager: new Clutter.FixedLayout()});
        const area = paint => {
            const a = new St.DrawingArea({width: size, height: size});
            a.connect('repaint', () => {
                const cr = a.get_context();
                cr.translate(size / 2, size / 2);
                paint(cr);
                cr.$dispose();
            });
            this.actor.add_child(a);
            return a;
        };
        area(cr => {
            cr.translate(0, r * 0.86);
            cr.scale(1, 0.3);
            cr.arc(0, 0, r * 0.95, 0, Math.PI * 2);
            cr.setSourceRGBA(0, 0, 0, 0.3);
            cr.fill();
        });
        this._yarn = area(cr => drawBall(cr, r));
        this._yarn.set_pivot_point(0.5, 0.5);
        this.actor.connect('button-press-event', (_, event) => {
            if (event.get_button() !== Clutter.BUTTON_PRIMARY)
                return Clutter.EVENT_PROPAGATE;
            this._pick(...event.get_coords());
            return Clutter.EVENT_STOP;
        });
        this.actor.connect('motion-event', (_, event) => {
            if (!this._grab)
                return Clutter.EVENT_PROPAGATE;
            this._drag(...event.get_coords(), event.get_time());
            return Clutter.EVENT_STOP;
        });
        this.actor.connect('button-release-event', (_, event) => {
            if (!this._grab)
                return Clutter.EVENT_PROPAGATE;
            this._let(event.get_time());
            return Clutter.EVENT_STOP;
        });
        parent.add_child(this.actor);
        this._clock = new Clutter.Timeline({actor: this.actor, duration: 1000, repeat_count: -1});
        this._clock.connect('new-frame', () => {
            this.ball.step(Math.min(0.05, this._clock.get_delta() / 1000));
            this._put();
            if (this.ball.still)
                this._clock.stop();
        });
    }

    _put() {
        const {x, y, angle} = this.ball, half = this.actor.width / 2;
        this.actor.set_position(Math.round(x - half), Math.round(y - half));
        this._yarn.rotation_angle_z = angle * 180 / Math.PI;
        left.set(this._id, {x, y, angle});
    }

    _pick(x, y) {
        if (this._grab || !this.actor)
            return;
        this._clock.stop();
        this.ball.throw(0, 0);
        this._path = [];
        this._grab = global.stage.grab(this.actor);
        this._drag(x, y, null);
        this._call();
    }

    _drag(x, y, time) {
        const from = this.ball.x;
        [this.ball.x, this.ball.y] = [x, y];
        this.ball.free();
        this.ball.angle += (this.ball.x - from) / this.ball.r;
        this._put();
        if (time !== null)
            this._path.push([time, this.ball.x, this.ball.y]);
        this._path = this._path.filter(([at]) => time - at <= FLICK);
    }

    _let(time) {
        this._grab.dismiss();
        this._grab = null;
        const path = this._path.filter(([at]) => time - at <= FLICK), [a, b] = [path[0], path.at(-1)];
        if (path.length > 1 && b[0] > a[0]) {
            const s = (b[0] - a[0]) / 1000, [vx, vy] = [(b[1] - a[1]) / s, (b[2] - a[2]) / s];
            const k = Math.min(1, FASTEST / (Math.hypot(vx, vy) || 1));
            this._throw(vx * k, vy * k);
        } else {
            this._call();
        }
    }

    _throw(vx, vy) {
        this.ball.throw(vx, vy);
        this._run();
        this._call();
    }

    _run() {
        if (St.Settings.get().enable_animations) {
            this._clock.start();
            return;
        }
        for (let i = 0; i < 600 && !this.ball.still; i++)
            this.ball.step(1 / 60);
        this._put();
    }

    _call() {
        if (this._cat)
            return this._cat.wake();
        const goo = Main.extensionManager.lookup('goocat@local');
        if (goo?.state !== 1)
            return;
        const {parent, scale} = this._grid.walls();
        this._cat = goo.stateObj.play?.(parent, this, CAT * scale, () => (this._cat = null)) ?? null;
    }

    _clear() {
        this._grab?.dismiss();
        this._grab = null;
        this._cat?.end();
        this._cat = null;
        this._clock?.stop();
        this._clock = null;
        this.actor?.destroy();
        this.actor = this.ball = null;
    }

    destroy() {
        this._grid.laid.delete(this._laid);
        this._card.disconnect(this._mapped);
        this._clear();
    }
}
