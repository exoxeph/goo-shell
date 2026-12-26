// SPDX-License-Identifier: GPL-3.0-or-later
// A cat you can see and touch, standing on one spot. It draws itself only while it moves, thirty times a second.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import {lift, shapes} from './cat/draw.js';
import {paint} from './cat/paint-cairo.js';
import {FLOOR, HIGH, WIDE} from './cat/size.js';
import {Perch} from './perch.js';

const FRAME = 33;                                   // ms
const BODY = [52, 47];                              // what the pointer can touch

/** A picture of `pose()` (its `sunk` presses it into the floor) at `unit` pixels a unit, with so much room under the floor. */
export function picture(pose, look, unit, below = HIGH - FLOOR) {
    const area = new St.DrawingArea({width: Math.ceil(WIDE * unit), height: Math.ceil((FLOOR + below) * unit)});
    area.connect('repaint', () => {
        const cr = area.get_context(), p = pose(), {sunk = 0} = p;
        cr.translate(WIDE / 2 * unit, FLOOR * unit);
        cr.scale(unit, unit * Math.max(0.02, 1 - sunk));
        if (sunk < 1) {
            const list = shapes(p, look());
            cr.translate(0, -lift(list, below));
            paint(cr, list);
        }
        cr.$dispose();
    });
    return area;
}

export class Figure {
    _ticker = 0;
    drawn = 0;
    /** Called each time it comes to rest. */
    onRest = () => {};

    /** Called when it is pressed. */
    onTouch = () => {};

    constructor(unit, look, perch = new Perch('gone'), below = undefined) {
        this.unit = unit;
        this.perch = perch;
        const area = this._area = picture(() => {
            this.drawn++;
            return Object.assign(this.perch.pose(), {sunk: this.perch.sunk});
        }, look, unit, below);
        // a drawing area lays nothing out, so what can be touched lies beside it in a plain box
        this.actor = new St.Widget({layout_manager: new Clutter.FixedLayout(), width: area.width, height: area.height});
        this.hit = new St.Widget({reactive: true, visible: perch.held !== 'gone', accessible_name: 'Cat', x: (WIDE - BODY[0]) / 2 * unit, y: (FLOOR - BODY[1]) * unit,
            width: BODY[0] * unit, height: BODY[1] * unit});
        this.actor.add_child(area);
        this.actor.add_child(this.hit);
        area.connect('notify::mapped', () => {
            if (!area.mapped)
                this.perch.drop();
            this.go();
        });
        this.actor.connect('destroy', () => this._stop());
        this._touch();
    }

    /** Stands it at (x, y), its feet's middle, in its parent's pixels. */
    put(x, y) {
        [this.x, this.y] = [x, y];
        this._place();
    }

    // with how far it has walked
    _place() {
        this.actor.set_position(Math.round(this.x + (this.perch.x - WIDE / 2) * this.unit), Math.round(this.y - FLOOR * this.unit));
    }

    hold(name) {
        this.perch.hold(name);
        this.hit.visible = name !== 'gone';     // nothing left behind to click on
        this.go();
    }

    play(move, rounds) {
        this.perch.play(move, rounds);
        this.go();
    }

    /** Turns to a point on the stage; null looks ahead again. */
    face(point) {
        if (point) {
            const [ax, ay] = this.actor.get_transformed_position();
            this.perch.look((point[0] - ax - WIDE / 2 * this.unit) / (24 * this.unit), (point[1] - ay - (FLOOR - 32) * this.unit) / (20 * this.unit));
        } else {
            this.perch.look(0, 0);
        }
        this.go();
    }

    /** `menu(event)` for a right click. */
    onMenu = null;

    _touch() {
        const on = (name, act, stop = true) => this.hit.connect(name, (_, event) => {
            act(event);
            this.go();
            return stop ? Clutter.EVENT_STOP : Clutter.EVENT_PROPAGATE;
        });
        on('motion-event', event => this.face(event.get_coords()), false);
        on('leave-event', () => this.face(null), false);
        on('button-press-event', event => {
            if (event.get_button() === Clutter.BUTTON_SECONDARY)
                this.onMenu?.();
            else
                this.perch.press();
            this.onTouch();
        });
        on('button-release-event', () => this.perch.release());
        on('scroll-event', () => this.perch.scroll());
    }

    go() {
        if (this._ticker || !this._area.mapped || this.perch.still)
            return;
        if (!St.Settings.get().enable_animations) {
            for (let i = 0; i < 60 && !this.perch.still; i++)
                this.perch.tick(0.1);
            this._place();
            this._area.queue_repaint();
            // not from inside whatever asked for it
            this._ticker = GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                this._ticker = 0;
                this.onRest();
                return GLib.SOURCE_REMOVE;
            });
            return;
        }
        let last = GLib.get_monotonic_time();
        this._ticker = GLib.timeout_add(GLib.PRIORITY_DEFAULT, FRAME, () => {
            const now = GLib.get_monotonic_time();
            if (this._area.mapped) {
                const {x} = this.perch;
                this.perch.tick((now - last) / 1e6);
                if (this.perch.x !== x)
                    this._place();
                this._area.queue_repaint();
            }
            last = now;
            if (this._area.mapped && !this.perch.still)
                return GLib.SOURCE_CONTINUE;
            this._ticker = 0;
            if (this._area.mapped)
                this.onRest();
            return GLib.SOURCE_REMOVE;
        });
    }

    redraw() {
        this._area.queue_repaint();
    }

    get busy() {
        return this._ticker !== 0;
    }

    _stop() {
        if (this._ticker)
            GLib.source_remove(this._ticker);
        this._ticker = 0;
    }

    destroy() {
        this.actor.destroy();
    }
}
