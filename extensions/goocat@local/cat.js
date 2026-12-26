// SPDX-License-Identifier: GPL-3.0-or-later
// The cat on the bar, where it waits while windows cover its desktop: where it sits and when it shows.
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {clicks} from './clicks.js';
import {FLOOR, HIGH} from './cat/size.js';
import {Figure} from './figure.js';
import {Home} from './home.js';
import {gapOf, place} from './spot.js';
import {Stand} from './stand.js';

const AIR = 20;         // css px beside it: what grows there takes some (GNOME's clock, 16 for its dot) before it has to move

export class TaskbarCat extends Stand {
    _x = null;              // the middle of the cat, on screen; null while it is nowhere
    _want = null;

    constructor(look, menu) {
        super(look, menu);
        // GNOME shows and hides the outer one for full-screen windows, the inner one is ours
        this.actor = new St.Widget({name: 'gooCat', layout_manager: new Clutter.FixedLayout()});
        Main.layoutManager.addChrome(this.actor, {trackFullscreen: true, ...clicks(false)});
        this._signals.on(this.actor, 'notify::visible', () => this.available && this.onShown());
        this._home = new Home(() => this.sync());
        this.sync();
    }

    get _placed() {
        return this._x !== null;
    }

    get hidden() {
        return super.hidden || !this.actor.visible;
    }

    sync() {
        if (!this.actor)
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
            this._wire(new Figure(unit, () => this.look, this.perch));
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

    _settle() {
        this._x = this._want;
        if (this._x !== null)
            this._put();
        return this._x !== null;
    }

    /** `melt`: switched off by hand, so its picture sinks away on its own while everything else is already gone. */
    destroy(melt = false) {
        const {actor, figure} = this, seen = this.available;
        super.destroy();
        this._home.destroy();
        this.actor = null;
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
