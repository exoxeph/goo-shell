// SPDX-License-Identifier: GPL-3.0-or-later
// What the cat notices. Every source is optional and only listened to: nothing here asks on a timer, except for the
// moments already known ahead (a card falling due, bedtime, the end of a nap). What is so already at the start is taken
// as known, since all this is set up anew at every unlock.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {diffBoards, reminders} from './boards.js';
import {Builds} from './builds.js';
import {Heat, degrees} from './heat.js';
import {Signals} from './signals.js';

const AWAY = 4 * 60 * 1000;                     // ms without a key or the pointer
const LONG = 90 * 60;                           // seconds at it without such a pause
const LOW = 20;                                 // percent
const LATE = [23.5, 5];                         // from, to, in hours
const SETTLE = 6;                               // seconds a network may be gone before it counts
const FRESH = 12 * 3600 * 1000;                 // a reminder older than this is not brought up any more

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

    /** `set(state, why)` and `tell(event, {text, open, due})` are the mind's; `settings` has a switch per group. */
    constructor(settings, {set, tell}) {
        Object.assign(this, {_settings: settings, _set: set, _tell: tell});
        for (const start of [this._battery, this._network, this._quiet, this._away, this._clock, this._nap])
            this._try(() => start.call(this));
        this._others = [
            ['barstats@local', 'laptop', ext => this._heat(ext)],
            ['codepulse@local', 'coding', ext => this._builds(ext)],
            ['deskwidgets@local', null, ext => this._boards(ext)],
        ];
        const bind = () => this._try(() => this._bind());
        this._signals.on(Main.extensionManager, 'extension-state-changed', (_, ext) => this._others.some(([uuid]) => uuid === ext.uuid) && bind());
        for (const key of ['laptop', 'coding', 'reminders'])
            this._signals.on(settings, `changed::${key}`, () => {
                if (key === 'laptop' && !settings.get_boolean(key))
                    ['hot', 'warm', 'low', 'offline'].forEach(state => set(state, null));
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
        for (const [uuid, group, start] of this._others) {
            const ext = !group || this._wants(group) ? lookup(uuid) : null, now = ext?.stateObj ?? null, old = this._bound.get(uuid);
            if (now === (old?.object ?? null))
                continue;
            this._try(() => old?.end?.());
            this._bound.delete(uuid);
            if (now)
                this._bound.set(uuid, {object: now, end: this._try(() => start(ext))});
        }
    }

    // ── the computer ────────────────────────────────────────────────────────

    _heat({stateObj}) {
        if (typeof stateObj.watchStats !== 'function')
            return null;
        const heat = new Heat();
        const show = is => {
            this._set('hot', is === 'hot' ? 'Too hot: melted until it cools down' : null);
            this._set('warm', is === 'cool' ? null : 'Warm in here');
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

    _battery() {
        let proxy = null, id = 0, plugged = null;
        this._ends.push(() => id && proxy.disconnect(id));
        const read = () => {
            const get = name => proxy.get_cached_property(name)?.deepUnpack();
            if (!get('IsPresent') || !this._wants('laptop'))
                return;
            const drains = get('State') === 2, percent = Math.round(get('Percentage'));
            this._set('low', drains && percent <= (this._low ? LOW + 3 : LOW) ? `Battery at ${percent}%` : null);
            this._low = drains && percent <= (this._low ? LOW + 3 : LOW);
            if (plugged === false && !drains)
                this._tell('plugged');
            plugged = !drains;
        };
        this._again.push(() => proxy && read());
        Gio.DBusProxy.new_for_bus(Gio.BusType.SYSTEM, Gio.DBusProxyFlags.DO_NOT_AUTO_START, null, 'org.freedesktop.UPower',
            '/org/freedesktop/UPower/devices/DisplayDevice', 'org.freedesktop.UPower.Device', this._cancel, (_, result) => {
                try {
                    proxy = Gio.DBusProxy.new_for_bus_finish(result);
                    id = proxy.connect('g-properties-changed', () => this._try(read));
                    read();
                } catch (e) {
                    if (!this._cancel.is_cancelled())
                        console.log(`goocat: no battery to feel: ${e.message}`);
                }
            });
    }

    _network() {
        const net = this._net ?? Gio.NetworkMonitor.get_default();
        let gone = false;
        const look = seconds => {
            const off = !net.get_network_available() && this._wants('laptop');
            if (off && !gone && !this._timers.has('network')) {
                this._after('network', seconds, () => {
                    gone = !net.get_network_available();
                    if (gone)
                        this._set('offline', 'No network');
                });
            } else if (!off) {
                this._stop('network');
                if (gone) {
                    this._set('offline', null);
                    this._tell('plugged');
                }
                gone = false;
            }
        };
        this._signals.on(net, 'network-changed', () => this._try(() => look(SETTLE)));
        this._again.push(() => look(SETTLE));
        look(20);       // right after logging in or waking up it is often not there yet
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
                this._tell('rest', {text: 'An hour and a half without a break'});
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

    _clock() {
        const look = () => {
            const now = new Date(), hour = now.getHours() + now.getMinutes() / 60, late = hour >= LATE[0] || hour < LATE[1];
            this._set('late', late ? 'It is late' : null);
            const next = late ? LATE[1] : LATE[0];
            this._after('clock', (((next - hour + 24) % 24) || 24) * 3600 + 30, look);
        };
        this._again.push(look);
        look();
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

    // ── your work ───────────────────────────────────────────────────────────

    _builds({stateObj}) {
        const engine = stateObj._engine;
        if (typeof engine?.connect !== 'function')
            return null;
        const builds = new Builds();
        let needs = null;
        const look = () => this._try(() => {
            if (!engine.everLoaded)
                return;
            for (const {event, ...what} of builds.read(engine.sections?.actions ?? []))
                this._tell(event, what);
            // a failed build is in this number too, and has been told already
            const now = (engine.sections?.inbox ?? []).concat(engine.sections?.pulls ?? []).filter(item => item.counts).length;
            if (needs !== null && now > needs)
                this._tell('needs', {text: now === 1 ? 'Something on GitHub needs you' : `${now} things on GitHub need you`, open: {code: true}});
            needs = now;
        });
        const id = engine.connect('changed', what => (what === 'all' || what === 'badge') && look());
        look();
        return () => engine.disconnect(id);
    }

    _boards(ext) {
        const root = ext.stateObj.dashboard?.root;
        if (!root)
            return null;
        const folder = Gio.File.new_for_path(`${root}/boards`), known = new Map(), pending = new Set();
        let monitor = null, kit = null, ended = false;
        const read = name => {
            try {
                const [, bytes] = folder.get_child(name).load_contents(null);
                return kit.parse(new TextDecoder().decode(bytes));
            } catch {
                return null;            // deleted, or halfway through being written
            }
        };
        const good = name => name.endsWith('.md') && !name.startsWith('.');
        const next = () => {
            this._stop('due');
            if (!this._wants('reminders'))
                return;
            const now = Date.now(), told = new Set(this._settings.get_strv('reminded'));
            const all = [...known].flatMap(([name, board]) => reminders(board, kit).map(each => ({...each, board: name.slice(0, -3)})));
            const ripe = all.filter(({key, at}) => at <= now && now - at < FRESH && !told.has(key));
            if (ripe.length) {
                // the list only has to hold what could still come up
                this._settings.set_strv('reminded', [...[...told].filter(key => all.some(each => each.key === key)), ...ripe.map(each => each.key)]);
                const [{title, board}] = ripe, more = ripe.length - 1;
                this._tell('due', {text: `Due: ${title}${more ? ` and ${more} more` : ''}`, open: {board}, due: true});
            }
            const later = Math.min(...all.map(({at}) => +at).filter(at => at > now));
            if (Number.isFinite(later))
                this._after('due', (later - now) / 1000 + 1, next);
        };
        const changed = () => {
            for (const name of [...pending]) {
                pending.delete(name);
                const before = known.get(name), after = read(name);
                if (!after) {
                    known.delete(name);
                    continue;
                }
                known.set(name, after);
                if (!before || !this._wants('coding'))
                    continue;
                const board = name.slice(0, -3);
                for (const {kind, title} of diffBoards(before, after, kit).slice(0, 3)) {
                    const text = {started: `Working on: ${title}`, finished: `Finished: ${title}`, cleared: `Everything on ${board} is done`}[kind];
                    this._tell(kind, {text, open: {board}});
                }
            }
            next();
        };
        this._again.push(next);
        Promise.all(['board', 'agents'].map(part => import(`file://${ext.path}/${part}/model.js`))).then(parts => {
            if (ended)
                return;
            kit = {...parts[0], ...parts[1]};
            const names = () => {
                const files = folder.query_exists(null) ? folder.enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null) : null, found = [];
                for (let info; (info = files?.next_file(null));)
                    good(info.get_name()) && found.push(info.get_name());
                files?.close(null);
                return found;
            };
            for (const name of names()) {
                const board = read(name);
                if (board)
                    known.set(name, board);
            }
            monitor = folder.monitor_directory(Gio.FileMonitorFlags.WATCH_MOVES, null);
            this._monitor = monitor;
            monitor.connect('changed', (_, file, other) => {
                // it is made with the first board, seconds before that is noticed: then only the folder itself is reported
                if (file.equal(folder))
                    names().forEach(name => pending.add(name));
                for (const each of [file, other]) {
                    if (each && good(each.get_basename()))
                        pending.add(each.get_basename());
                }
                if (pending.size)
                    this._after('boards', 1, changed);
            });
            next();
        }).catch(e => console.warn(`goocat: boards: ${e.message}`));
        return () => {
            ended = true;
            monitor?.cancel();
            this._again = this._again.filter(look => look !== next);
            this._stop('boards');
            this._stop('due');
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
