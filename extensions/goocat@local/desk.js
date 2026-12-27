// SPDX-License-Identifier: GPL-3.0-or-later
// The cat at home among the desktop's cards: on top of one, beside it, or in a piece of furniture. It lies in the cards' own
// layer, so windows cover it, and never in a card, so it does not go with one.
import {DEEP} from './cat/size.js';
import {Figure} from './figure.js';
import {Stand} from './stand.js';

export const CAT = 1.35;        // css px a unit

export class DeskCat extends Stand {
    seat = null;
    _want = null;
    _room = null;

    get _placed() {
        return !!this.seat;
    }

    /** Where it is, or is on its way to. */
    get place() {
        return this._want ?? this.seat;
    }

    /** Lives at `seat` (seats.js) in `room` (the widgets' room()) from now on; null: nowhere. */
    to(seat, room = this._room) {
        this._want = seat;
        this._room = room;
        this.sync();
    }

    sync() {
        const want = this._want, here = this.seat && this.perch.held !== 'gone' && this.figure;
        if (!here) {
            if (!this.figure || this.perch.still || !this.figure.actor.mapped)
                this._arrive();
        } else if (want?.id === this.seat.id && want.on === this.seat.on && this.figure.unit === CAT * this._room.scale &&
            Math.hypot(want.x - this.seat.x, want.y - this.seat.y) < 90 * this.figure.unit) {
            this.seat = want;
            this._put();
        } else {
            this._empty();
            this.figure.hold('gone');
        }
    }

    vanish() {
        super.vanish();
        this._empty();
    }

    leave(then) {
        const left = super.leave(then);
        if (left)
            this._empty();
        return left;
    }

    hold(name) {
        super.hold(name);
        if (this.seat && this.perch.held !== 'gone')
            this._tell(true);
    }

    // The bed gives under it, and keeps the dent for a while.
    _tell(on) {
        this._card?.sit?.(on && this.perch.held);
    }

    _empty() {
        this._tell(false);
        this._card = null;
        this._front?.destroy();
        this._front = null;
    }

    _settle() {
        const seat = this.seat = this._want, room = this._room;
        if (!seat)
            return false;
        const unit = CAT * room.scale;
        if (this.figure?.unit !== unit) {
            const old = this.figure;
            this._wire(new Figure(unit, () => this.look, this.perch, DEEP));
            this.figure.onMenu = () => this._menu(this.hit, false);
            // the widgets switched off take their layer with them, and this in it
            const {actor} = this.figure;
            actor.connect('destroy', () => this.figure?.actor === actor && this._lost());
            old?.destroy();
            room.parent.add_child(actor);
        }
        this.perch.x = 0;
        this._put();
        return true;
    }

    _put() {
        const {seat, _room: room} = this, {parent} = room, card = room.walls.find(({id}) => id === seat.id)?.card ?? null;
        this.figure.put(seat.x, seat.y);
        if (card !== this._card) {
            this._empty();
            this._card = card;
            // what of its bed, box or bowl is in front of it
            this._front = card?.front?.() ?? null;
            if (this._front)
                parent.add_child(this._front);
        }
        if (this._front) {
            const wall = room.walls.find(({id}) => id === seat.id), spot = card.seat();
            this._front.set_position(Math.round(wall.x + spot.x - this._front.spot.x), Math.round(wall.y + spot.y - this._front.spot.y));
        }
        // cards that came since lie over it
        const mine = [this.figure.actor, this._front].filter(Boolean), top = parent.get_children().slice(-mine.length);
        if (mine.some((actor, i) => actor !== top[i]))
            mine.forEach(actor => parent.set_child_above_sibling(actor, null));
    }

    away(why, on) {
        super.away(why, on);
        if (this._front)
            this._front.visible = !this.hidden;
    }

    _lost() {
        this.figure = this._front = this._card = this.seat = this._want = null;
        const {out} = this;
        this.perch.vanish();
        if (out)
            this._arrive();         // whoever waits for it to have left
    }

    destroy() {
        const {figure, _front: front, _card: card} = this;
        super.destroy();
        this._front = null;
        card?.sit?.(false);
        front?.destroy();
        figure?.destroy();
    }
}
