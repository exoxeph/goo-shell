// SPDX-License-Identifier: GPL-3.0-or-later
// The cat up at the island with a message: it pours out below it, says it once, and melts away again.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {clicks} from './clicks.js';
import {Figure} from './figure.js';

const STAY = 8000;

export class Trip {
    /** `act`: a click on it. `done`: it is gone again, however that came about. */
    constructor({look, text, act, done}) {
        this._done = done;
        const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor, monitor = Main.layoutManager.primaryMonitor;
        const island = Main.layoutManager.uiGroup.get_children().find(a => a.name === 'isleIsland' && a.mapped);
        const under = island ? island.get_transformed_position()[1] + island.get_transformed_size()[1]
            : Main.layoutManager.panelBox.mapped ? monitor.y + Main.layoutManager.panelBox.height : monitor.y;
        this.actor = new St.Widget({name: 'gooCatTrip', layout_manager: new Clutter.FixedLayout()});
        Main.layoutManager.addChrome(this.actor, {trackFullscreen: true, ...clicks(false)});
        const unit = 1.05 * scale, x = monitor.x + monitor.width / 2, floor = under + 62 * unit;
        this.figure = new Figure(unit, look);
        this.figure.hit.set_width(0);           // the note takes the click
        this.actor.add_child(this.figure.actor);
        this.figure.put(x, floor);
        const label = new St.Label({text, y_align: Clutter.ActorAlign.CENTER});
        label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        this.note = new St.Button({style_class: 'goocat-note', child: label, opacity: 0});
        this.note.connect('clicked', () => {
            act?.();
            this.end();
        });
        this.actor.add_child(this.note);
        Main.layoutManager.trackChrome(this.note, clicks(true));
        const [, width] = this.note.get_preferred_width(-1);
        this.note.set_position(Math.round(x - width / 2), Math.round(floor + 8 * scale));
        this.figure.onRest = () => this._ending && this.destroy();
        this.figure.hold('sit');
        this._after(900, () => {
            this.figure.play('call');
            this.note.ease({opacity: 255, duration: 200, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
            this._after(STAY, () => this.end());
        });
    }

    _after(ms, fn) {
        if (this._timer)
            GLib.source_remove(this._timer);
        this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            this._timer = 0;
            fn();
            return GLib.SOURCE_REMOVE;
        });
    }

    end() {
        if (this._ending || !this.actor)
            return;
        this._ending = true;
        this.note.reactive = false;
        this.note.ease({opacity: 0, duration: 180, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        this.figure.hold('gone');
        this._after(2500, () => this.destroy());       // should it not be drawn, and so never come to rest
    }

    destroy() {
        if (!this.actor)
            return;
        if (this._timer)
            GLib.source_remove(this._timer);
        this._timer = 0;
        Main.layoutManager.removeChrome(this.actor);
        this.actor.destroy();
        this.actor = null;
        this._done();
    }
}
