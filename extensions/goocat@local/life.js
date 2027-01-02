// SPDX-License-Identifier: GPL-3.0-or-later
// The cat's life: which home it is in, where it goes by the hour (day.js), and what it does there (quirks.js). It listens for
// the desktop to change and otherwise only waits for the next moment it knows of.
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Act} from './act.js';
import {beat, chance, now} from './day.js';
import {CAT} from './desk.js';
import {INVITE, arrives, does, holds} from './quirks.js';
import {seats} from './seats.js';
import {Signals} from './signals.js';

const WIDGETS = 'deskwidgets@local';
// ms: it takes note of a change; it lets windows come and go before it moves; the widgets are still being put there; you
// started to use the card it is on; it has just come up at a new one
const NOTICE = 300, PATIENCE = 5000, ARRANGING = 1500, YIELDS = 900, LANDED = 250;
const IGNORED = 40_000;         // ms it waits for you to throw the ball
const INVITES = 2;              // a day, at most

// Where it was, for as long as you are logged in: the lock screen turns all this off and on again.
let last = {};

export class Life {
    _signals = new Signals();
    _timers = new Map();
    _tries = 0;
    _since = 0;
    _room = undefined;
    is = null;                  // day.js, now()
    clock = () => new Date();
    /** ms it stays at least on the bar or on the desktop, however often windows come and go. */
    stay = 30_000;

    /** `mood()`: the pose something more important wants (mind.js), or null. */
    constructor(cat, settings, mood) {
        Object.assign(this, {_cat: cat, _settings: settings, _mood: mood});
        this._act = new Act(cat);
        cat.onIdle = () => {
            this._act.rested();
            if (this._steps && cat.on === 'desk' && cat.available)
                this._after('arrive', LANDED, () => this._arrives(), false);
        };
        cat.onTouch = cat.onLeave = () => this._act.stop();
        const look = () => this._soon();
        this._signals.on(Main.extensionManager, 'extension-state-changed', (_, {uuid}) => uuid === WIDGETS && this._bind());
        this._signals.on(settings, 'changed::desktop', () => this._decide());
        for (const event of ['map', 'destroy', 'minimize', 'unminimize', 'size-changed', 'switch-workspace'])
            this._signals.on(global.window_manager, event, look);
        for (const event of ['restacked', 'grab-op-end'])
            this._signals.on(global.display, event, look);
        this._bind();
    }

    get _widgets() {
        const ext = Main.extensionManager.lookup(WIDGETS);
        return ext?.state === 1 && typeof ext.stateObj.room === 'function' ? ext.stateObj : null;
    }

    _bind() {
        const {_widgets: widgets} = this;
        if (widgets === this._bound)
            return;
        this._unbind?.();
        this._bound = widgets;
        this._unbind = widgets?.onRoom(() => this._soon(), id => this._used(id)) ?? null;
        this._soon();
    }

    // ── where it can be ─────────────────────────────────────────────────────

    // one timer a name; `again`: put off, instead of kept
    _after(name, ms, fn, again = true) {
        if (this._timers.has(name)) {
            if (!again)
                return;
            this._stop(name);
        }
        this._timers.set(name, GLib.timeout_add(GLib.PRIORITY_DEFAULT, Math.max(1, ms), () => {
            this._timers.delete(name);
            fn();
            return GLib.SOURCE_REMOVE;
        }));
    }

    _stop(name) {
        this._timers.has(name) && GLib.source_remove(this._timers.get(name));
        this._timers.delete(name);
    }

    _soon() {
        this._after('look', NOTICE, () => this._look(), false);
    }

    // The seats there are; [] when it lives on the bar; null while the desktop is not there to say.
    _seats(afresh = false) {
        const widgets = this._settings.get_boolean('desktop') ? this._widgets : null, room = widgets ? widgets.room() : undefined;
        this._cat.desk.away('dashboard', room === null);
        if (!room)
            return room === null ? null : [];
        this._room = room;
        if (room.editing)
            return [];
        if (afresh || !this._icons)
            this._icons = room.icons();
        const cards = room.walls.map(({card, ...wall}) => ({...wall, feel: card?.feel?.() ?? null, seat: card?.seat?.() ?? null,
            lean: card?.lean?.() ?? 0.1 + 0.8 * chance(this.is?.key ?? '', wall.id, 'lean')}));
        return seats(cards, {room: room.room, unit: CAT * room.scale, blocked: this._icons, windows: room.windows}).filter(({feel}) => feel !== 'hot');
    }

    // Something moved. Its own card gone: it goes at once. Covered: when that lasts.
    _look() {
        const all = this._seats(), cat = this._cat;
        if (!all)
            return;
        const here = cat.on === 'desk' ? cat.desk.place : null;
        if (!cat.on) {          // just logged in: the widgets may still be on their way
            const missed = last.key === now(this.clock(), all).key && !all.some(({id}) => id === last.id);
            if ((!all.length || missed) && this._settings.get_boolean('desktop') && this._tries++ < 6)
                return this._after('look', 600, () => this._look());
            return this._decide();
        }
        if (this._room?.busy && this._widgets) {
            if (here && !this._has(here))
                cat.desk.to(null);
            this._moved = true;
            this._stop('home');
            return this._after('look', 700, () => this._look());
        }
        const same = here && all.find(({id}) => id === here.id);
        if (same) {
            this._stop('home');
            if (!cat.out)
                cat.live({...same, x: this._near(here, same), left: this._room.walls.find(({id}) => id === here.id).x}, this._room);
        } else if (here && (!this._widgets || this._room.editing || !this._has(here))) {
            cat.desk.to(null);
            this._after('home', this._room.editing ? NOTICE : ARRANGING, () => this._decide());
        } else if (here || all.length) {
            this._after('home', Math.max(PATIENCE, this.stay - (Date.now() - this._since)), () => this._decide(), false);
        } else if (cat.on === 'desk') {
            this._after('home', ARRANGING, () => this._decide(), false);
        } else {
            this._stop('home');
        }
    }

    _has({id}) {
        return this._room.walls.some(wall => wall.id === id);
    }

    // You are busy with the card it sits on: it looks for another place, if there is one, until its next. Not from its yarn: it
    // asked you to.
    _used(id) {
        const {place: seat} = this._cat.desk;
        if (this._cat.on !== 'desk' || seat?.id !== id || seat.on === 'inside' || seat.type === 'yarn' || !this.is)
            return;
        this._after('used', YIELDS, () => {
            if (this._cat.available && this._cat.desk.place?.id === id) {
                this._yielded = {id, key: this.is.key};
                this._decide();
            }
        });
    }

    // a card that only moved a little takes it along, on the spot it sat on
    _near(here, seat) {
        const wall = this._room.walls.find(({id}) => id === seat.id), off = here.x - here.left;
        return seat.on === 'top' ? Math.max(seat.from, Math.min(seat.to, wall.x + off)) : seat.x;
    }

    // ── its day ─────────────────────────────────────────────────────────────

    _decide() {
        const every = this._seats(true), cat = this._cat, at = this.clock();
        if (!every)
            return;
        this._stop('home');
        const others = every.filter(({id}) => id !== this._yielded?.id), all = this._yielded?.key === now(at, every).key && others.length ? others : every;
        const is = now(at, all), here = cat.on === 'desk' ? cat.desk.place : null, by = id => all.find(seat => seat.id === id);
        const stays = (is.key === this.is?.key ? here?.id : null) ?? (is.key === last.key ? last.id : null);
        const seat = by(stays) ?? by(is.place) ?? null;
        const news = seat?.id !== here?.id || is.key !== this.is?.key, came = seat?.id !== here?.id;
        this.is = {...is, place: seat?.id ?? null};
        // a window sends it elsewhere for a while: that is not where it wants to be
        if (seat && (is.key !== last.key || !this._has(last) || last.id === this._yielded?.id))
            last = {key: is.key, id: seat.id};
        const on = cat.on;
        if (seat)
            seat.left = this._room.walls.find(({id}) => id === seat.id).x;
        if (news || !cat.on || !seat)
            this._act.stop();
        cat.live(came ? seat : here && {...seat, x: here.x}, this._room);
        if (cat.on !== on)
            this._since = Date.now();
        if (news)
            this._comes(seat, came);
        this._ahead();
    }

    _comes(seat, came) {
        const steps = came && !this._mood() && !this._cat.out && St.Settings.get().enable_animations ? arrives(this.is, seat, this._moved) : [];
        this._moved = false;
        this._steps = steps.length ? steps : null;      // for when it has poured out there
        this._stop('arrive');
        this.rest();
    }

    _arrives() {
        const {_steps: todo} = this;
        this._steps = null;
        if (!todo || this._mood() || !this._act.run(todo, this._cat.desk.seat, () => this.rest()))
            this.rest();
    }

    /** The pose for now, unless it is still busy with coming here. */
    get pose() {
        const seat = this._cat.on === 'desk' ? this._cat.desk.place : null;
        if (this._mood() || !this.is)
            return this._mood() ?? 'sit';
        // it lies down to sleep when it is through with whatever comes before
        const pose = holds(this.is, seat);
        return pose === 'sleep' && (this._steps || this._act.on) ? 'sit' : pose;
    }

    rest() {
        if (this._mood()) {
            this._steps = null;
            this._act.stop();
        }
        this._cat.hold(this.pose);
    }

    // the next two moments it knows of
    _ahead() {
        const at = this.clock().getTime();
        this._after('day', Math.min(this.is.to - at + 50, 3600_000), () => this._decide());
        const next = beat(this.is, at);
        if (next.at < this.is.to)
            this._after('beat', next.at - at, () => this._beat(next));
        else
            this._stop('beat');
    }

    _beat({chance: by, n}) {
        this._ahead();
        if (this._mood() || this._act.on || !this._cat.available || !St.Settings.get().enable_animations)
            return;
        let seat = this._cat.on === 'desk' ? this._cat.desk.place : null;
        if (seat)               // the music may have started since it came
            seat = {...seat, feel: this._room.walls.find(({id}) => id === seat.id)?.card?.feel?.() ?? null};
        if (seat?.type === 'yarn' && this._invite(seat))
            return;
        this._act.run(does(this.is, seat, by, n), seat, () => this.rest());
    }

    // ── the ball ────────────────────────────────────────────────────────────

    // asked for each time: another look or wallpaper builds the card anew, and its toy with it
    _toy(id) {
        return this._room.walls.find(wall => wall.id === id)?.card?.toy;
    }

    _invite(seat) {
        const toy = this._toy(seat.id), S = this._settings;
        const day = GLib.DateTime.new_now_local().format('%F'), [when, count] = S.get_string('invited').split(' ');
        const asked = when === day ? Number(count) || 0 : 0;
        // only when you are there to see it
        if (!toy || toy.out || !S.get_boolean('yarn') || asked >= INVITES || ['sleep', 'nap'].includes(this.is.what) ||
            global.backend.get_core_idle_monitor().get_idletime() > 60_000)
            return false;
        S.set_string('invited', `${day} ${asked + 1}`);
        this._act.run(INVITE, seat, () => {
            this.rest();
            this._after('ignored', IGNORED, () => this._alone(seat.id));
        });
        return true;
    }

    // nobody plays: it has to do it itself
    _alone(id) {
        const toy = this._toy(id);
        if (!toy || toy.out || this._mood() || !this._cat.available || this._cat.desk.seat?.id !== id)
            return;
        this._borrowed = id;
        toy.take();
    }

    /** Back from wherever it was. */
    returned() {
        const toy = this._toy(this._borrowed);
        this._borrowed = null;
        if (toy?.out && !toy.held)
            toy.putBack();
        this._soon();
    }

    /** You are back, or the computer woke up: the hour may be another. */
    again() {
        this._decide();
    }

    /** What it is doing, for its menu. */
    get words() {
        const {what, mood} = this.is ?? {};
        return what ? {sleep: 'Fast asleep', nap: 'Having a nap', rest: 'Having a rest', eat: 'Thinking about food', explore: 'Out and about', play: 'Up for a game'}[what] +
            (what === 'sleep' ? '' : `, ${mood} today`) : null;
    }

    destroy() {
        this._act.stop();
        this._unbind?.();
        this._signals.clear();
        [...this._timers.keys()].forEach(name => this._stop(name));
    }
}
