// SPDX-License-Identifier: GPL-3.0-or-later
// The cat on the bar: where it is, when it shows, how it is drawn and touched. It draws only while something moves.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {LOOKS, shapes} from './cat/draw.js';
import {paint} from './cat/paint-cairo.js';
import {Hide} from './hide.js';
import {Home} from './home.js';
import {Perch} from './perch.js';
import {Signals} from './signals.js';
import {gapOf, place} from './spot.js';

const FRAME = 33;                           // ms
const WIDE = 100, HIGH = 84, FLOOR = 76;    // the picture, in the cat's units; it sits 45 high in the middle
const BODY = [52, 47];                      // what the pointer can touch

/** A picture of one pose: a St.DrawingArea that draws `pose()` at `unit` pixels a unit. */
export function picture(pose, look, unit) {
    const area = new St.DrawingArea({width: Math.ceil(WIDE * unit), height: Math.ceil(HIGH * unit)});
    area.connect('repaint', () => {
        const cr = area.get_context(), {sunk = 0, ...p} = pose();
        cr.translate(WIDE / 2 * unit, FLOOR * unit);
        cr.scale(unit, unit * Math.max(0.02, 1 - sunk));
        if (sunk < 1)
            paint(cr, shapes(p, look()));
        cr.$dispose();
    });
    area.foot = [WIDE / 2 * unit, FLOOR * unit];
    return area;
}

export class TaskbarCat {
    _signals = new Signals();
    _why = new Set(['starting']);
    _ticker = 0;
    _x = null;          // the middle of the cat, on screen; null while it is nowhere
    drawn = 0;

    constructor(settings, {menu}) {
        this._settings = settings;
        this._menu = menu;
        this.look = {...LOOKS.ink};
        this.rest = 'sit';
        this.perch = new Perch('gone');
        // GNOME shows and hides the outer one for full-screen windows, the inner one is ours
        this.actor = new St.Widget({name: 'gooCat', layout_manager: new Clutter.FixedLayout()});
        Main.layoutManager.addChrome(this.actor, {trackFullscreen: true});
        this._home = new Home(() => this.sync());
        this._hide = new Hide((why, on) => this.away(why, on && !settings.get_boolean('in-pictures')));
        this._signals.on(Main.overview, 'showing', () => this.away('overview', true));
        this._signals.on(Main.overview, 'hidden', () => this.away('overview', false));
        this._signals.on(this.actor, 'notify::mapped', () => this._go());
        this.away('overview', Main.overview.visible);
        this._blinker();
        this.away('starting', false);
    }

    /** Whether it is there to be seen and could show something now. */
    get available() {
        return !!this._stage?.mapped && this._x !== null && this.perch.held !== 'gone' && !this._trip;
    }

    /** Where it stands: {x, y, unit} in screen pixels, or null. */
    get spot() {
        return this.available ? {x: this._x, y: this._floor, unit: this._unit} : null;
    }

    away(why, on) {
        if (on === this._why.has(why))
            return;
        this._why[on ? 'add' : 'delete'](why);
        if (this._stage)
            this._stage.visible = !this._why.size;
        if (!on)
            this.sync();
        this._go();
    }

    /** The pose to keep until told otherwise. */
    hold(name) {
        this.rest = name;
        if (this.perch.held !== 'gone')
            this.perch.hold(name);
        this._go();
    }

    /** Plays a move if anyone could see it; says whether it did. */
    play(move) {
        if (!this.available || !St.Settings.get().enable_animations)
            return false;
        this.perch.play(move);
        this._go();
        return true;
    }

    /** Melts away, runs `then` once it is gone; `home()` brings it back. */
    leave(then) {
        this._trip = then ?? (() => {});
        this.perch.hold('gone');
        if (!this._stage?.mapped)
            this._arrive();
        this._go();
    }

    home() {
        this._trip = null;
        this.sync();
    }

    sync() {
        if (this._why.has('starting') || !this.actor)
            return;
        const bar = this._home.measure();
        if (!bar) {
            this._want = null;
            this._x = null;
            this.perch = new Perch('gone');
            this._stage?.hide();
            return;
        }
        const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const unit = Math.max(0.46, Math.min(0.72, (bar.bottom - bar.top) / scale * 0.0142)) * scale;
        const now = this._x !== null && this.perch.held !== 'gone' ? this._x : null;
        this._want = place(gapOf(bar.taken, bar.from, bar.to), 56 * unit, 16 * scale, now);
        this._low = bar.low;
        this._bar = bar;
        if (unit !== this._unit || !this._stage)
            this._dress(unit);
        this._stage.visible = !this._why.size;
        const floor = Math.round(bar.bottom - 6 * scale);
        if (this._want !== null && this._want === this._x && this.perch.held !== 'gone') {
            if (floor !== this._floor) {
                this._floor = floor;
                this._put();
            }
            return;
        }
        this._floor = floor;
        if (this.perch.held === 'gone' && this.perch.still)
            this._arrive();
        else
            this.perch.hold('gone');        // it melts where it is and pours out where there is room
        this._go();
    }

    _dress(unit) {
        this._stage?.destroy();
        this._unit = unit;
        const area = picture(() => {
            this.drawn++;
            return {...this.perch.pose(), sunk: this.perch.sunk};
        }, () => this.look, unit);
        this._stage = area;
        const hit = this.hit = new St.Widget({reactive: true, track_hover: true, accessible_name: 'Cat',
            x: area.foot[0] - BODY[0] / 2 * unit, y: area.foot[1] - BODY[1] * unit, width: BODY[0] * unit, height: BODY[1] * unit});
        // a drawing area lays nothing out, so what can be touched lies beside it in a plain box
        const box = this._stage = new St.Widget({layout_manager: new Clutter.FixedLayout(), width: area.width, height: area.height});
        box.add_child(area);
        box.add_child(hit);
        box.foot = area.foot;
        this._area = area;
        this.actor.add_child(box);
        this._touch(hit);
        this._put();
    }

    _put() {
        if (this._x === null || !this._stage)
            return;
        this._stage.set_position(Math.round(this._x - this._stage.foot[0]), Math.round(this._floor - this._stage.foot[1]));
        const group = Main.layoutManager.uiGroup, {over, island} = this._bar;
        if (over.get_parent() === group)
            group.set_child_above_sibling(this.actor, over);
        if (!this._low && island?.get_parent() === group)
            group.set_child_below_sibling(this.actor, island);
    }

    // it has sunk away: somewhere else, or nowhere
    _arrive() {
        const trip = this._trip;
        if (trip) {
            this._trip = () => {};
            trip();
            return;
        }
        this._x = this._want ?? null;
        if (this._x === null)
            return;
        this._put();
        this.perch.hold(this.rest);
        this._go();
    }

    // ── touch ───────────────────────────────────────────────────────────────

    _touch(hit) {
        hit.connect('motion-event', (_, event) => {
            const [x, y] = event.get_coords();
            this.perch.look((x - this._x) / (24 * this._unit), (y - this._floor + 32 * this._unit) / (20 * this._unit));
            this._go();
            return Clutter.EVENT_PROPAGATE;
        });
        hit.connect('leave-event', () => {
            this.perch.look(0, 0);
            this._go();
            return Clutter.EVENT_PROPAGATE;
        });
        hit.connect('button-press-event', (_, event) => {
            if (event.get_button() === Clutter.BUTTON_SECONDARY)
                this._menu(hit, this._low);
            else
                this.perch.press();
            this._go();
            return Clutter.EVENT_STOP;
        });
        hit.connect('button-release-event', () => {
            this.perch.release();
            this._go();
            return Clutter.EVENT_STOP;
        });
        hit.connect('scroll-event', () => {
            this.perch.scroll();
            this._go();
            return Clutter.EVENT_STOP;
        });
    }

    // ── drawing ─────────────────────────────────────────────────────────────

    _go() {
        if (this._ticker || !this._area?.mapped || this.perch.still)
            return;
        if (!St.Settings.get().enable_animations) {
            for (let i = 0; i < 60 && !this.perch.still; i++)
                this.perch.tick(0.1);
            this._after();
            return;
        }
        let last = GLib.get_monotonic_time();
        this._ticker = GLib.timeout_add(GLib.PRIORITY_DEFAULT, FRAME, () => {
            if (!this._area?.mapped) {
                this._ticker = 0;
                return GLib.SOURCE_REMOVE;
            }
            const now = GLib.get_monotonic_time();
            this.perch.tick((now - last) / 1e6);
            last = now;
            if (!this.perch.still) {
                this._area.queue_repaint();
                return GLib.SOURCE_CONTINUE;
            }
            this._ticker = 0;
            this._after();
            return GLib.SOURCE_REMOVE;
        });
    }

    _after() {
        this._area.queue_repaint();
        if (this.perch.held === 'gone')
            this._arrive();
    }

    redraw() {
        this._area?.queue_repaint();
    }

    // now and then, with its eyes open and nothing else going on
    _blinker() {
        this._blink = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, 20 + Math.floor(Math.random() * 25), () => {
            this._blinker();
            if (this.available && ['sit', 'alert'].includes(this.perch.held)) {
                this.perch.blink();
                this._go();
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    /** `melt`: switched off by hand, so it sinks away on its own while everything else is already gone. */
    destroy(melt = false) {
        this._signals.clear();
        this._home.destroy();
        this._hide.destroy();
        for (const id of [this._ticker, this._blink]) {
            if (id)
                GLib.source_remove(id);
        }
        this._ticker = this._blink = 0;
        const actor = this.actor, stage = this._stage, seen = this.available;
        this.actor = this._stage = this._area = this.hit = null;
        const end = () => {
            Main.layoutManager.removeChrome(actor);
            actor.destroy();
        };
        if (!melt || !seen || !St.Settings.get().enable_animations)
            return end();
        stage.set_pivot_point(0.5, FLOOR / HIGH);
        stage.ease({scale_x: 1.5, scale_y: 0, duration: 420, mode: Clutter.AnimationMode.EASE_IN_QUAD, onStopped: end});
    }
}
