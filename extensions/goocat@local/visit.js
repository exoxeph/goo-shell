// SPDX-License-Identifier: GPL-3.0-or-later
// The cat's visit to a ball on the desktop, from pouring out beside it to melting away again.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import {picture, FLOOR, WIDE} from './figure.js';
import {Guest} from './guest.js';

const BORED = 12000;        // ms beside a ball that lies still

export class Visit {
    drawn = 0;

    /** `toy`: {x, y, r, held, still, room, push(vx, vy)} in `parent`'s pixels. `done()` once it is gone. */
    constructor(parent, toy, unit, look, done) {
        const {x, y, room} = toy, side = x - room.x > room.width / 2 ? -1 : 1;
        this.toy = toy;
        this._done = done;
        this._unit = unit;
        const inside = (v, from, size, edge) => Math.max(from + edge, Math.min(from + size - edge, v));
        this.guest = new Guest(inside(x + side * 170 * unit, room.x, room.width, 50 * unit),
            inside(y + 20 * unit, room.y, room.height, 60 * unit), unit);
        this.actor = picture(() => {
            this.drawn++;
            return {...this.guest.pose(), sunk: this.guest.sunk};
        }, look, unit);
        this.actor.reactive = false;
        this.actor.name = 'gooCatGuest';
        parent.add_child(this.actor);
        this._put();
        this._clock = new Clutter.Timeline({actor: this.actor, duration: 1000, repeat_count: -1});
        this._clock.connect('new-frame', () => this._frame());
        this._mapped = this.actor.connect('notify::mapped', () => this.actor.mapped || this.destroy());
        this._clock.start();
    }

    /** The ball was thrown or picked up. */
    wake() {
        this._timer && GLib.source_remove(this._timer);
        this._timer = 0;
        this.guest.wake();
        this._clock.start();
    }

    leave() {
        this._timer && GLib.source_remove(this._timer);
        this._timer = 0;
        this.guest.leave();
        this._clock.start();
    }

    _put() {
        this.actor.set_position(Math.round(this.guest.x - WIDE / 2 * this._unit), Math.round(this.guest.y - FLOOR * this._unit));
    }

    _frame() {
        this.guest.tick(this._clock.get_delta() / 1000, this.toy);
        this._put();
        this.actor.queue_repaint();
        if (this.guest.gone) {
            this.destroy();
        } else if (this.guest.still) {
            this._clock.stop();
            this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, BORED, () => {
                this._timer = 0;
                this.leave();
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    destroy() {
        if (!this._clock)
            return;
        this._clock.stop();
        this._clock = null;
        this._timer && GLib.source_remove(this._timer);
        this._timer = 0;
        this.actor.disconnect(this._mapped);
        this.actor.destroy();
        this._done();
    }
}
