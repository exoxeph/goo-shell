// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {LOOKS} from './cat/draw.js';
import {TaskbarCat} from './cat.js';
import {Figure, picture} from './figure.js';
import {openMenu} from './menu.js';
import {Mind, ago} from './mind.js';
import {HOLDS} from './perch.js';
import {Senses} from './senses.js';
import {Trip} from './trip.js';
import {Visit} from './visit.js';
import {flipped} from './flip.js';
import {isLight, toned} from './tone.js';

const BRIEFLY = 4;      // seconds it shows that something has begun
const other = uuid => {
    const ext = Main.extensionManager.lookup(uuid);
    return ext?.state === 1 ? ext.stateObj : null;
};

// The lock screen turns this off. Turning on again afterwards is then known to be an unlock.
let wasLocked = false;
// Reminders nobody could have seen yet. They outlive the lock screen.
const waiting = [];

export default toned(class GooCat extends Extension {
    enable() {
        if (this.cat)           // GNOME's rounds of restarts can overlap: on twice, or off twice
            return;
        this._settings = this.getSettings();
        this._mind = new Mind(this._settings.get_string('history'));
        this.cat = new TaskbarCat(this._settings, {menu: (source, low) => this._open(source, low)});
        this.cat.onShown = () => this._shown();
        this.cat.onAway = hidden => hidden && (this._trip?.destroy(), this.menu?.destroy(), this._recall());
        this._senses = new Senses(this._settings, {set: (...a) => this._set(...a), tell: (...a) => this.tell(...a)});
        this._coat();
        // the wallpaper's colour is worked out a moment after the picture changed
        const eyes = () => this._settings.get_boolean('wallpaper-eyes') && this._after('eyes', 2500, () => this._eyes());
        this._wallpaper = new Gio.Settings({schema_id: 'org.gnome.desktop.background'});
        this._changed = [[this._settings, 'changed::wallpaper-eyes', () => this._eyes()], [this._settings, 'changed::coat', () => this._coat()],
            [this._settings, 'changed::yarn', () => this._visit && !this._settings.get_boolean('yarn') && this._recall()], [this._wallpaper, 'changed::picture-uri', eyes],
            [this._wallpaper, 'changed::picture-uri-dark', eyes],
            [Main.extensionManager, 'extension-state-changed', (_, {uuid}) => {
                if (uuid === 'deskwidgets@local')
                    eyes();
            }]].map(([source, name, act]) => [source, source.connect(name, act)]);
        if (wasLocked) {
            wasLocked = false;
            // asleep as you left it, until it has seen you
            this._set('away', 'Nobody here');
            this._after('wake', 3000, () => {
                this._set('away', null);
                this.tell('back');
            });
        }
        if (GLib.getenv('SHOT_OUT'))
            Object.assign(globalThis.__goocatTest = this, {_visitTest: () => this._visit?.guest});
    }

    // ── what others may ask of it ───────────────────────────────────────────

    /** Whether the cat shows this kind of thing right now, so that nobody else has to: 'coding', 'laptop' or 'you'. */
    minds(kind) {
        const awake = !['asleep', 'offline', 'hot', 'quiet'].some(state => this._mind.has(state));
        return awake && this._settings.get_boolean(kind) && (kind === 'you' ? this.cat.there : this.cat.available);
    }

    /** Whether it has just played for `event`: for whoever would show it otherwise. */
    showed(event) {
        return this._played?.event === event && Date.now() - this._played.at < 2000;
    }

    /** Something is being looked up, until told it is over. */
    busy(on) {
        this._set('busy', on ? 'Looking…' : null);
        if (on)
            this._after('busy', 12000, () => this.busy(false));
    }

    /** A cat of your own to stand somewhere. Yours to destroy. */
    make(unit, held = 'gone') {
        const figure = new Figure(unit, () => this.cat?.look);
        figure.hold(held);
        return figure;
    }

    /** A still picture of it asleep. */
    napping(unit) {
        const {look} = this.cat;
        return picture(() => ({...HOLDS.sleep, yaw: -0.35}), () => look, unit);
    }

    /** It leaves the bar; `then` runs once it is gone. `recall` is called should it have to stop. False when it cannot come. */
    lend(then, recall) {
        if (!['sit', 'alert', 'flat', 'nod'].includes(this._mind.hold) || !this.cat.leave(then))
            return false;
        this._guest = recall;
        return true;
    }

    /**
     * Comes out to play with a ball lying in `parent`: {x, y, r, held, still, room, push(vx, vy), tug(dx, dy)}. Returns the visit, whose
     * wake() says that the ball was thrown or taken, or null when the cat has something else to do.
     */
    play(parent, toy, unit, done) {
        if (!St.Settings.get().enable_animations || !this._settings.get_boolean('yarn'))
            return null;
        const visit = {wake: () => visit.of?.wake(), end: () => visit.of ? visit.of.destroy() : this.giveBack()};
        const finish = () => {
            this._visit = null;
            this.giveBack();
            done();
        };
        const came = this.lend(() => {
            visit.of = this._visit = new Visit(parent, toy, unit, () => this.cat?.look ?? LOOKS.ink, finish);
        }, () => visit.of ? visit.of.destroy() : finish());
        return came ? visit : null;
    }

    // whoever has it lets go, and it is home again whether they say so or not
    _recall() {
        const recall = this._guest;
        if (!recall)
            return;
        this._guest = null;
        recall();
        this.cat?.home();
    }

    giveBack() {
        this._guest = null;
        this.cat?.home();
    }

    // ── what it makes of things ─────────────────────────────────────────────

    _set(state, why) {
        if (!this._mind.set(state, why))
            return;
        this.cat.hold(this._mind.hold);
        if (['asleep', 'offline', 'hot', 'quiet'].includes(state) && why)
            this._recall();
        if (state === 'away' && !why)
            this._shown();
    }

    tell(event, what = {}) {
        if (['back', 'rest'].includes(event) && !this._settings.get_boolean('you'))
            return;
        const move = this._mind.tell(event, what);
        if (what.text)
            this._settings.set_string('history', JSON.stringify(this._mind.history));
        if (event === 'due')            // whatever else is going on: this was asked for
            this._bring(what);
        else if (move === 'watch')
            this._begin();
        else if (move && this.cat.play(move))
            this._played = {event, at: Date.now()};
    }

    _begin() {
        if (!this.cat.available)
            return;
        this._set('busy', 'Something has begun');
        this._after('busy', BRIEFLY * 1000, () => this.busy(false));
    }

    // Up to the island with it; if that cannot be seen now (a film, a call, nobody here), when it can.
    _bring(what) {
        if (this._mind.has('quiet') || this._mind.has('asleep') || !this._settings.get_boolean('reminders'))
            return;
        const wait = () => waiting.push({...what, at: what.at ?? Date.now()});
        const here = !this._mind.has('away') && this.cat.leave(() => {
            if (this.cat.hidden) {      // since it set out
                wait();
                return this.cat.home();
            }
            this._trip = new Trip({look: () => this.cat.look, text: this._private ? 'A card is due' : what.text, act: () => this._go(what.open), done: () => {
                this._trip = null;
                this.cat?.home();
            }});
        });
        if (!here)
            wait();
    }

    // the dashboard hides its cards on a shared screen, and so does the cat, should it be shown there at all
    get _private() {
        return other('deskwidgets@local')?.dashboard?.hidden === true;
    }

    _shown() {
        if (!waiting.length || this._mind.has('away'))
            return;
        this._after('bring', 1500, () => {
            const what = waiting.shift();
            if (what && Date.now() - what.at < 2 * 3600 * 1000)
                this._bring(what);
            else if (what)
                this._shown();
        });
    }

    _go(open) {
        if (open?.url)
            Gio.AppInfo.launch_default_for_uri(open.url, global.create_app_launch_context(0, -1));
        else if (open?.code)
            other('codepulse@local')?._button?.menu.open();
        else if (open?.board)
            this._board(open.board);
    }

    _board(name) {
        const dashboard = other('deskwidgets@local')?.dashboard;
        dashboard?.open();
        dashboard?.page(0);
        dashboard?.active?.board?.select(name);
    }

    // Ink or Snow: as chosen, else the one that goes with the theme
    _coat() {
        const chosen = this._settings.get_string('coat');
        this._own = LOOKS[chosen] ?? (isLight() ? LOOKS.snow : LOOKS.ink);
        Object.assign(this.cat.look, this._own);
        this._eyes();
    }

    async _eyes() {
        const looks = this._settings.get_boolean('wallpaper-eyes') ? other('deskwidgets@local')?.looks : null;
        const color = await looks?.accent?.().catch(() => null);
        if (!this.cat)
            return;
        // on a white face the wallpaper's colour has to be a dark one
        const wanted = /^#[0-9a-f]{6}$/i.test(color ?? '') ? color : null;
        this.cat.look.eye = wanted ? this._own === LOOKS.snow ? flipped(wanted) : wanted : this._own.eye;
        this.cat.figure?.redraw();
    }

    // ── its menu ────────────────────────────────────────────────────────────

    _open(source, low) {
        const {history, why} = this._mind, now = Date.now(), asleep = this._mind.has('asleep');
        const rows = history.slice(0, 5).map(({text, at, open}) => ({text: `${this._private ? 'Hidden on a shared screen' : text}  ·  ${ago(at, now)}`, act: () => this._go(open)}));
        this.menu?.destroy();
        this.menu = openMenu(source, low, [
            ...why ? [{text: why}] : [],
            {text: rows.length ? 'What happened?' : 'Nothing happened yet'},
            ...rows,
            null,
            {text: asleep ? 'Wake up' : 'Sleep for today', act: () => this._settings.set_int64('asleep-until', asleep ? 0 : tomorrow())},
            {text: 'Cat settings…', act: () => other('goo-shell@local')?.tools?.openSettings('home')},
        ], () => (this.menu = null));
    }

    _after(name, ms, fn) {
        this._timers ??= new Map();
        this._timers.has(name) && GLib.source_remove(this._timers.get(name));
        this._timers.set(name, GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            this._timers.delete(name);
            fn();
            return GLib.SOURCE_REMOVE;
        }));
    }

    disable() {
        if (!this.cat)
            return;
        // the user session only: at the lock screen it is turned off, which leaves no way to be seen there
        wasLocked = Main.sessionMode.isLocked;
        delete globalThis.__goocatTest;
        for (const id of this._timers?.values() ?? [])
            GLib.source_remove(id);
        this._timers = null;
        this._changed.forEach(([source, id]) => source.disconnect(id));
        this._changed = this._wallpaper = null;
        this._senses.destroy();
        this._recall();
        const cat = this.cat;
        cat.onAway = null;
        this.menu?.destroy();
        this._trip?.destroy();
        this.cat = null;
        cat.destroy(!wasLocked);
        this._senses = this._mind = this._settings = null;
    }
});

const tomorrow = () => {
    const now = new Date();
    return Math.floor(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 4) / 1000);
};
