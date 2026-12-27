// SPDX-License-Identifier: GPL-3.0-or-later
// What the cat notices. Every source is optional and only listened to: nothing here asks on a timer, except for the
// moments already known ahead (a card falling due, the end of a nap). What is so already at the start is taken
// as known, since all this is set up anew at every unlock.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Heat, degrees} from './heat.js';
import {Signals} from './signals.js';
import {Watch} from './watch.js';

const AWAY = 4 * 60 * 1000;                     // ms without a key or the pointer
const LONG = 90 * 60;                           // seconds at it without such a pause

const lookup = uuid => {
    const ext = Main.extensionManager.lookup(uuid);
    return ext?.state === 1 ? ext : null;
};

export class Senses {
    _signals = new Signals();
    _timers = new Map();
    _ends = [];
    _bound = new Map();
    _cancel = new Gio.Cancellable();

    /** `set(state, why)` and `tell(event, {text, open})` are the mind's; `settings` has a switch per group. */
    constructor(settings, {set, tell}) {
        Object.assign(this, {_settings: settings, _set: set, _tell: tell});
        for (const start of [this._quiet, this._away, this._nap])
            this._try(() => start.call(this));
        this._others = [
            ['barstats@local', ['laptop'], ext => this._heat(ext)],
            ['deskwidgets@local', ['reminders'], ext => this._boards(ext)],
        ];
        const bind = () => this._try(() => this._bind());
        this._signals.on(Main.extensionManager, 'extension-state-changed', (_, ext) => this._others.some(([uuid]) => uuid === ext.uuid) && bind());
        for (const key of ['laptop', 'reminders', 'you'])
            this._signals.on(settings, `changed::${key}`, () => {
                this._again.forEach(look => this._try(look));
                bind();
            });
        bind();
    }

    _again = [];

    // one source gone wrong leaves the others working
    _try(fn) {
        try {
            return fn();
        } catch (e) {
            console.warn(`goocat: ${e.message}`);
            return undefined;
        }
    }

    _wants(group) {
        return this._settings.get_boolean(group);
    }

    // one timer per name; setting it again replaces it
    _after(name, seconds, fn) {
        this._stop(name);
        this._timers.set(name, GLib.timeout_add_seconds(GLib.PRIORITY_LOW, Math.max(1, Math.min(seconds, 86400)), () => {
            this._timers.delete(name);
            this._try(fn);
            return GLib.SOURCE_REMOVE;
        }));
    }

    _stop(name) {
        const id = this._timers.get(name);
        if (id)
            GLib.source_remove(id);
        this._timers.delete(name);
    }

    // the other add-ons, as they come and go
    _bind() {
        for (const [uuid, groups, start] of this._others) {
            const ext = groups.some(group => this._wants(group)) ? lookup(uuid) : null, now = ext?.stateObj ?? null, old = this._bound.get(uuid);
            if (now === (old?.object ?? null))
                continue;
            this._try(() => old?.end?.());
            this._bound.delete(uuid);
            if (now)
                this._bound.set(uuid, {object: now, end: this._try(() => start(ext))});
        }
    }

    // let go of one and take it up afresh
    _unbind(uuid) {
        const old = this._bound.get(uuid);
        this._bound.delete(uuid);
        this._try(() => old?.end?.());
        this._bind();
    }

    // ── the computer ────────────────────────────────────────────────────────

    _heat({stateObj}) {
        if (typeof stateObj.watchStats !== 'function')
            return null;
        const heat = new Heat();
        const show = is => {
            this._set('hot', is === 'hot' ? 'Too hot to move' : null);
        };
        const end = stateObj.watchStats(stats => {
            const was = heat.is;
            if (heat.read(degrees(stats?.temperature)) !== was)
                show(heat.is);
        });
        return () => {
            end();
            show('cool');
        };
    }

    // ── you ─────────────────────────────────────────────────────────────────

    _quiet() {
        const settings = new Gio.Settings({schema_id: 'org.gnome.desktop.notifications'});
        const look = () => this._set('quiet', settings.get_boolean('show-banners') ? null : 'Do Not Disturb is on');
        this._signals.on(settings, 'changed::show-banners', look);
        look();
    }

    _away() {
        const monitor = global.backend.get_core_idle_monitor();
        let since = Date.now(), active = 0;
        const rest = () => this._after('rest', LONG, () => {
            // the timer stands still while the computer sleeps, the clock does not
            if (Date.now() - since < LONG * 1500)
                this._tell('rest');
            since = Date.now();
            rest();
        });
        const left = () => {
            if (active)
                return;
            this._stop('rest');
            this._set('away', 'Nobody here');
            active = monitor.add_user_active_watch(() => this._try(() => {
                active = 0;
                since = Date.now();
                rest();
                this._set('away', null);
                this._tell('back');
                this._again.forEach(look => this._try(look));
            }));
        };
        const idle = monitor.add_idle_watch(AWAY, () => this._try(left));
        this._ends.push(() => {
            monitor.remove_watch(idle);
            if (active)
                monitor.remove_watch(active);
        });
        rest();
    }

    _nap() {
        const look = () => {
            const left = this._settings.get_int64('asleep-until') - Date.now() / 1000;
            this._set('asleep', left > 0 ? 'Sleeping for today' : null);
            if (left > 0)
                this._after('nap', left + 1, look);
            else
                this._stop('nap');
        };
        this._signals.on(this._settings, 'changed::asleep-until', look);
        this._again.push(look);
        look();
    }

    // ── your cards ──────────────────────────────────────────────────────────

    _boards(ext) {
        const {root, settings} = ext.stateObj.dashboard ?? {};
        if (!root)
            return null;
        const watch = new Watch(ext, root, {settings: this._settings, tell: this._tell,
            after: (...a) => this._after(...a), stop: name => this._stop(name)});
        const again = () => watch.remind(), signals = new Signals();
        this._again.push(again);
        // another notes folder: the dashboard has changed over by the time this is heard
        signals.on(settings, 'changed::notes-dir', () => this._after('folder', 1, () => this._unbind(ext.uuid)));
        return () => {
            signals.clear();
            watch.destroy();
            this._stop('folder');
            this._again = this._again.filter(look => look !== again);
        };
    }

    destroy() {
        this._cancel.cancel();
        this._signals.clear();
        for (const {end} of this._bound.values())
            this._try(() => end?.());
        this._bound.clear();
        for (const end of this._ends)
            this._try(end);
        for (const name of [...this._timers.keys()])
            this._stop(name);
        this._again = [];
    }
}
