// SPDX-License-Identifier: GPL-3.0-or-later
// What the cat's two homes have in common, the bar (cat.js) and the desktop (desk.js): it is in one, out of it, or hidden.
// homes.js sees to it that it is never in both.
import GLib from 'gi://GLib';
import St from 'gi://St';
import {Perch} from './perch.js';
import {Signals} from './signals.js';

const nowhere = () => {};

export class Stand {
    _signals = new Signals();
    _why = new Set();
    _trip = nowhere;            // what waits for it to have melted, or runs while it is out; it starts out
    figure = null;
    rest = 'sit';
    /** Called when it can be seen again; when it is hidden or shown (`hidden`); each time it has nothing more to do; when it is touched. */
    onShown = () => {};
    onAway = () => {};
    onIdle = () => {};
    onTouch = () => {};

    constructor(look, menu) {
        this.look = look;
        this._menu = menu;
        this.perch = new Perch('gone');
        this._blinker();
    }

    /** Whether it is there to be seen, with nothing else to do. */
    get available() {
        return !!this.figure?.hit.mapped && this._placed && this.perch.held !== 'gone' && !this._trip;
    }

    get hidden() {
        return this._why.size > 0;
    }

    /** Whether it has a place that can be seen, also while it is out. */
    get there() {
        return !this.hidden && this._placed;
    }

    get out() {
        return !!this._trip;
    }

    get hit() {
        return this.figure?.hit;
    }

    away(why, on) {
        if (on === this._why.has(why))
            return;
        this._why[on ? 'add' : 'delete'](why);
        if (this.figure)
            this.figure.actor.visible = !this._why.size;
        this.onAway(this.hidden);
        if (on)
            return;
        this.sync();
        if (this.available)
            this.onShown();
    }

    /** The pose to keep until told otherwise. */
    hold(name) {
        this.rest = name;
        if (this.perch.held !== 'gone')
            this.figure?.hold(name);
    }

    /** Plays a move if anyone could see it; says whether it did. */
    play(move, rounds) {
        if (!this.available || !St.Settings.get().enable_animations)
            return false;
        this.figure.play(move, rounds);
        return true;
    }

    /** Melts away and calls `then` once it is gone; home() brings it back. False when it is not there to leave. */
    leave(then) {
        if (!this.available)
            return false;
        this._trip = then;
        this.figure.hold('gone');
        return true;
    }

    /** Out at once, for when nobody sees it go. */
    vanish() {
        this._trip = nowhere;
        this.perch.vanish();
        this.figure?.hit.hide();
        this.figure?.redraw();
    }

    home() {
        if (!this._trip)
            return;
        this._trip = null;
        this.sync();
    }

    _wire(figure) {
        this.figure = figure;
        figure.onRest = () => this.perch.held === 'gone' ? this._arrive() : this.onIdle();
        figure.onTouch = () => this.onTouch();
        figure.actor.visible = !this._why.size;
    }

    // It has sunk away: on to its errand, or to where it wants to be.
    _arrive() {
        if (this._trip) {
            const trip = this._trip;
            this._trip = nowhere;
            return trip();
        }
        if (!this._settle())
            return;
        this.figure.hold(this.rest);
        if (this.available)
            this.onShown();
    }

    // now and then, with its eyes open and nothing else going on
    _blinker() {
        this._blink = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, 20 + Math.floor(Math.random() * 25), () => {
            this._blinker();
            if (!this.available)
                return GLib.SOURCE_REMOVE;
            if (['sit', 'alert', 'loaf', 'ledge', 'boxed'].includes(this.perch.held))
                this.perch.blink();
            else if (Math.random() < 0.25)
                this.perch.breathe();
            this.figure.go();
            return GLib.SOURCE_REMOVE;
        });
    }

    destroy() {
        this._signals.clear();
        if (this._blink)
            GLib.source_remove(this._blink);
        this._blink = 0;
        this.figure = null;
        this.onIdle = this.onAway = this.onShown = nowhere;
    }
}
