// SPDX-License-Identifier: GPL-3.0-or-later
// One cat, two homes: the desktop, and the bar for as long as windows cover that. It is in one, on its way from one to the
// other, or out on an errand, and never in two places. For everyone else this is the cat.
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {TaskbarCat} from './cat.js';
import {LOOKS} from './cat/draw.js';
import {DeskCat} from './desk.js';
import {Hide} from './hide.js';
import {Signals} from './signals.js';

export class Homes {
    look = {...LOOKS.ink};
    _signals = new Signals();
    _out = false;               // lent, or on an errand
    _moving = false;
    /** As a Stand's (stand.js), of the home it is in. */
    onShown = () => {};
    onAway = () => {};
    onIdle = () => {};
    onTouch = () => {};
    /** Called when it leaves where it is, for whatever reason. */
    onLeave = () => {};

    constructor(settings, {menu}) {
        this.bar = new TaskbarCat(this.look, menu);
        this.desk = new DeskCat(this.look, menu);
        this._at = null;        // the home it is in or on its way to; none until it is told
        for (const stand of [this.bar, this.desk])
            for (const what of ['onShown', 'onAway', 'onIdle', 'onTouch'])
                stand[what] = (...a) => stand === this._at && this[what](...a);
        const taken = new Set(), hide = why => this.away(why, taken.has(why) && !settings.get_boolean('in-pictures'));
        this._hide = new Hide((why, on) => {
            taken[on ? 'add' : 'delete'](why);
            hide(why);
        });
        this._signals.on(settings, 'changed::in-pictures', () => ['picture', 'recording', 'sharing'].forEach(hide));
        this._signals.on(Main.overview, 'showing', () => this.away('overview', true));
        this._signals.on(Main.overview, 'hidden', () => this.away('overview', false));
        this.away('overview', Main.overview.visible);
    }

    away(why, on) {
        this.bar.away(why, on);
        this.desk.away(why, on);
    }

    get on() { return this._at === this.desk ? 'desk' : this._at ? 'bar' : null; }

    get available() { return !this._out && !this._moving && !!this._at?.available; }

    get out() { return this._out; }

    get hidden() { return this._at?.hidden ?? true; }

    get there() { return !!this._at?.there; }

    get figure() { return this._at?.figure ?? null; }

    get perch() { return (this._at ?? this.bar).perch; }

    get hit() { return this._at?.hit; }

    hold(name) {
        this.bar.hold(name);
        this.desk.hold(name);
    }

    play(move, rounds) {
        return this.available && this._at.play(move, rounds);
    }

    /** At this seat on the desktop from now on, or on the bar, without one. */
    live(seat, room) {
        const from = this._at, to = this._at = seat ? this.desk : this.bar;
        if (seat || from !== this.desk)
            this.desk.to(seat, room);
        if (this._out || this._moving || from === to)
            return;
        const come = () => {
            this._moving = false;
            // where to may have changed meanwhile
            if (!this._out)
                this._at?.home();
        };
        if (!from)
            return come();
        this._moving = true;
        this.onLeave();
        if (!from.leave(come)) {
            from.vanish();
            come();
        }
    }

    /** It leaves; `then` runs once it is gone, and home() brings it back. False when it cannot now. */
    leave(then) {
        if (!this.available || !this._at.leave(then))
            return false;
        this._out = true;
        this.onLeave();
        return true;
    }

    home() {
        if (!this._out)
            return;
        this._out = false;
        this._at.home();
    }

    redraw() {
        this.bar.figure?.redraw();
        this.desk.figure?.redraw();
    }

    destroy(melt) {
        this._signals.clear();
        this._hide.destroy();
        this._at = null;
        this.desk.destroy();
        this.bar.destroy(melt);
    }
}
