// SPDX-License-Identifier: GPL-3.0-or-later
// The cat on the bar: where it sits and when it shows.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {LOOKS} from './cat/draw.js';
import {clicks} from './clicks.js';
import {FLOOR, HIGH} from './cat/size.js';
import {Figure} from './figure.js';
import {Hide} from './hide.js';
import {Home} from './home.js';
import {Perch} from './perch.js';
import {Signals} from './signals.js';
import {gapOf, place} from './spot.js';

const AIR = 20;         // css px beside it: what grows there takes some (GNOME's clock, 16 for its dot) before it has to move

export class TaskbarCat {
    _signals = new Signals();
    _why = new Set(['starting']);
    _x = null;              // the middle of the cat, on screen; null while it is nowhere
    _want = null;
    _trip = null;           // what waits for it to have melted, or runs while it is away
    figure = null;
    /** Called when it can be seen again. */
    onShown = () => {};

    constructor(settings, {menu}) {
        this._menu = menu;
        this.look = {...LOOKS.ink};        // the add-on says which it is
        this.rest = 'sit';
        this.perch = new Perch('gone');
        // GNOME shows and hides the outer one for full-screen windows, the inner one is ours
        this.actor = new St.Widget({name: 'gooCat', layout_manager: new Clutter.FixedLayout()});
        Main.layoutManager.addChrome(this.actor, {trackFullscreen: true, ...clicks(false)});
        this._home = new Home(() => this.sync());
        const taken = new Set(), hide = why => this.away(why, taken.has(why) && !settings.get_boolean('in-pictures'));
        this._hide = new Hide((why, on) => {
            taken[on ? 'add' : 'delete'](why);
            hide(why);
        });
        this._signals.on(settings, 'changed::in-pictures', () => ['picture', 'recording', 'sharing'].forEach(hide));
        this._signals.on(Main.overview, 'showing', () => this.away('overview', true));
        this._signals.on(Main.overview, 'hidden', () => this.away('overview', false));
        this._signals.on(this.actor, 'notify::visible', () => this.available && this.onShown());
        this.away('overview', Main.overview.visible);
        this._blinker();
        this.away('starting', false);
    }

    /** Whether it is on the bar to be seen, with nothing else to do. */
    get available() {
        return !!this.figure?.hit.mapped && this._x !== null && this.perch.held !== 'gone' && !this._trip;
    }

    get hidden() {
        return this._why.size > 0 || !this.actor.visible;
    }

    /** Whether it has a place on a bar that can be seen, also while it is out. */
    get there() {
        return !this.hidden && this._x !== null;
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
        this.onAway?.(this.hidden);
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
    play(move) {
        if (!this.available || !St.Settings.get().enable_animations)
            return false;
        this.figure.play(move);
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

    home() {
        if (!this._trip)
            return;
        this._trip = null;
        this.sync();
    }

    sync() {
        if (this._why.has('starting') || !this.actor)
            return;
        const bar = this._home.measure();
        if (!bar) {
            this._want = this._x = null;
            this.perch.hold('gone');
            this.figure?.actor.hide();
            return;
        }
        const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const unit = Math.max(0.46, Math.min(0.72, (bar.bottom - bar.top) / scale * 0.0142)) * scale;
        const here = this._x !== null && this.perch.held !== 'gone';
        this._want = place(gapOf(bar.taken, bar.from, bar.to, 56 * unit * 1.35 + 2 * AIR * scale), 56 * unit, AIR * scale, here ? this._x : null);
        this._bar = bar;
        this.floor = Math.round(bar.bottom - 6 * scale);
        this._dress(unit);
        if (here && this._want === this._x)
            return this._put();
        if (here)
            this.figure.hold('gone');       // it melts where it is and pours out where there is room
        else if (this.perch.still || !this.figure.actor.mapped)
            this._arrive();
    }

    _dress(unit) {
        const old = this.figure;
        if (old?.unit !== unit) {
            this.figure = new Figure(unit, () => this.look, this.perch);
            this.figure.onRest = () => this.perch.held === 'gone' && this._arrive();
            this.figure.onMenu = () => this._menu(this.hit, this._bar.low);
            old?.destroy();
            this.actor.add_child(this.figure.actor);
            // on X11 a tracked actor takes the clicks of all it covers: only the cat's own spot, then
            Main.layoutManager.trackChrome(this.figure.hit, clicks(true));
        }
        this.figure.actor.visible = !this._why.size;
    }

    _put() {
        this.figure.put(this._x, this.floor);
        const group = Main.layoutManager.uiGroup, {over, island, low} = this._bar;
        if (over.get_parent() === group)
            group.set_child_above_sibling(this.actor, over);
        if (!low && island?.get_parent() === group)
            group.set_child_below_sibling(this.actor, island);
    }

    // it has sunk away: on to its errand, to another spot, or nowhere
    _arrive() {
        if (this._trip) {
            const trip = this._trip;
            this._trip = () => {};
            return trip();
        }
        this._x = this._want;
        if (this._x === null)
            return;
        this._put();
        this.figure.hold(this.rest);
        if (this.available)
            this.onShown();
    }

    // now and then, with its eyes open and nothing else going on
    _blinker() {
        this._blink = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, 20 + Math.floor(Math.random() * 25), () => {
            this._blinker();
            if (this.available && ['sit', 'alert'].includes(this.perch.held)) {
                this.perch.blink();
                this.figure.go();
            } else if (this.available && Math.random() < 0.25) {
                this.perch.breathe();
                this.figure.go();
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    /** `melt`: switched off by hand, so its picture sinks away on its own while everything else is already gone. */
    destroy(melt = false) {
        const {actor, figure} = this, seen = this.available;
        this._signals.clear();
        this._home.destroy();
        this._hide.destroy();
        GLib.source_remove(this._blink);
        this._blink = 0;
        this.actor = this.figure = null;
        const end = () => {
            Main.layoutManager.removeChrome(actor);
            actor.destroy();
        };
        if (!melt || !seen || !St.Settings.get().enable_animations)
            return end();
        figure.hit.reactive = false;
        figure.actor.set_pivot_point(0.5, FLOOR / HIGH);
        figure.actor.ease({scale_x: 1.5, scale_y: 0, duration: 420, mode: Clutter.AnimationMode.EASE_IN_QUAD, onStopped: end});
    }
}
