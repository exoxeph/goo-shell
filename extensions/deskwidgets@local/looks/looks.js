// SPDX-License-Identifier: GPL-3.0-or-later
// Wallpaper and feel: what the picker (opened from Isle and the grid menu) and Isle Home's card use. Changing the wallpaper
// floods it out of the island. Each wallpaper keeps its own feel (accent colour: its picture's, or one pinned for it) and
// its own bar style; a wallpaper never given one gets its picture's colour and the default bar style (the one in use
// before any wallpaper had its own). How its widgets, pods and taskbar look is its own as well (skins.js, dress.js).
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Signals} from '../signals.js';
import {Library, DEFAULT_ACCENT} from './library.js';
import {applyFeel, valid} from './feel.js';
import {WaveTransition} from './wave.js';
import {OpenBarPalette} from './openbar.js';
import {Picker, barStyles} from './picker.js';
import {Dress} from './dress.js';
import {Glass} from './glass.js';
import {accepted, chosen} from './skins.js';

const BACKGROUND = 'org.gnome.desktop.background';
const BAR_FILE = GLib.build_filenamev([GLib.get_user_config_dir(), 'barstyle']);

function readBar() {
    try {
        return new TextDecoder().decode(GLib.file_get_contents(BAR_FILE)[1]).trim() || null;
    } catch {
        return null;
    }
}

export class Looks {
    constructor(settings, openPreferences) {
        this.settings = settings;
        this.openPreferences = openPreferences;
        this.library = new Library();
        this.wave = new WaveTransition();
        this.openBar = new OpenBarPalette();
        this.background = new Gio.Settings({schema_id: BACKGROUND});
        this.signals = new Signals();
        this.listeners = new Set();
        this.cancel = new Gio.Cancellable();
        this.picker = new Picker(this);
        Main.wm.addKeybinding('looks-toggle', settings, Meta.KeyBindingFlags.NONE, Shell.ActionMode.NORMAL,
            () => this.guard(() => this.picker.toggle()));
        this.signals.on(this.background, 'changed::picture-uri', () => this.guard(() => this._used()));
        this.signals.on(this.background, 'changed::picture-uri-dark', () => this.guard(() => this._used()));
        // re-read on every change, so looks set from outside (dconf, a restore) are not overwritten by an old copy
        this.signals.on(settings, 'changed::wallpaper-looks', () => this.guard(() => {
            const before = this.feel;
            this.saved = this._load();
            this.changed();
            if (this.feel !== before)
                this.accent().then(applyFeel).catch(e => console.warn('deskwidgets: ' + e.message));
        }));
        this.saved = this._load();
        // the bar style in use before any wallpaper had its own
        if (!this.saved.default?.bar && readBar()) {
            this.saved.default = {bar: readBar()};
            this._store();
        }
        this._used();
        this.dress = new Dress(this);
        this.glass = new Glass(this);
        // a bar style chosen anywhere (the picker, the grid menu) belongs to the wallpaper on screen
        this.bar = readBar();
        this.barMonitor = Gio.File.new_for_path(BAR_FILE).monitor_file(Gio.FileMonitorFlags.NONE, null);
        this.signals.on(this.barMonitor, 'changed', () => this.guard(() => this._barChanged()));
    }

    // every wallpaper that has been on screen stays in the picker, even one from outside its folders
    _used() {
        const path = this.current;
        const used = Array.isArray(this.saved.used) ? this.saved.used : [];
        if (path && !used.includes(path)) {
            this.saved.used = [path, ...used].slice(0, 40);
            this._store();
        } else {
            this.changed();
        }
    }

    _load() {
        try {
            const saved = JSON.parse(this.settings.get_string('wallpaper-looks'));
            return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
        } catch {
            return {};
        }
    }

    _store() {
        this.settings.set_string('wallpaper-looks', JSON.stringify(this.saved));
    }

    /** Saves `patch` ({feel}, {bar} or what skins.js has) as part of `path`'s own look. */
    remember(path, patch) {
        if (!path)
            return;
        this.saved[path] = {...this.saved[path], ...patch};
        this._store();
    }

    /** What `path` should look like: {feel: 'auto' or a colour, bar: a style or null (leave it), and what skins.js has}. */
    lookFor(path) {
        const own = (path && this.saved[path]) || {};
        return {
            feel: valid(own.feel) ? own.feel.toLowerCase() : 'auto',
            bar: own.bar ?? this.saved.default?.bar ?? null,
            ...chosen(own),
        };
    }

    _barChanged() {
        const mode = readBar();
        if (!mode || mode === this.bar)
            return;
        this.bar = mode;
        // the change we made ourselves when switching wallpapers is not a choice for the new one
        if (this._settingBar === mode) {
            this._settingBar = null;
            return;
        }
        this.remember(this.current, {bar: mode});
    }

    guard(fn) {
        try {
            return fn();
        } catch (e) {
            console.error('deskwidgets looks: ' + (e.stack ?? e));
            return undefined;
        }
    }

    /** The wallpaper now on the screen, as a path (null if it is not a local file). */
    get current() {
        const dark = this.background.get_string('picture-uri-dark');
        const uri = dark || this.background.get_string('picture-uri');
        try {
            return uri ? Gio.File.new_for_uri(uri).get_path() : null;
        } catch {
            return null;
        }
    }

    /** The current wallpaper's feel: 'auto' (its picture's colour) or the colour pinned for it. */
    get feel() {
        return this.lookFor(this.current).feel;
    }

    /** {skin, pods, side, quiet} of the current wallpaper. */
    get chosen() {
        return chosen(this.saved[this.current] ?? {});
    }

    /** Gives the current wallpaper what of `patch` ({skin, pods, side, quiet}) makes sense. */
    setLook(patch) {
        this.remember(this.current, accepted(patch));
    }

    /** Calls `fn()` whenever the wallpaper or the feel changes; returns a function that stops it. */
    watch(fn) {
        this.listeners.add(fn);
        return () => this.listeners.delete(fn);
    }

    changed() {
        for (const fn of [...this.listeners])
            this.guard(fn);
    }

    /** Every wallpaper on offer: [{path, folder}], the current one included. */
    list() {
        const used = Array.isArray(this.saved.used) ? this.saved.used : [];
        return this.library.list(this.settings.get_strv('wallpaper-dirs'), this.current, this.cancel, used);
    }

    /** {thumb, accent} for `path`, or null. */
    async look(path) {
        try {
            return await this.library.look(path, this.cancel);
        } catch (e) {
            if (!e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                console.log('deskwidgets: ' + path + ': ' + e.message);
            return null;
        }
    }

    /** The accent the desktop has now: the pinned one, or the current wallpaper's. */
    async accent() {
        if (this.feel !== 'auto')
            return this.feel;
        const path = this.current;
        return (path && (await this.look(path))?.accent) || DEFAULT_ACCENT;
    }

    /** Makes `path` the wallpaper: it floods out of the island, bringing its own feel and bar style. */
    async apply(path) {
        if (!path || path === this.current)
            return;
        const look = await this.look(path);
        const uri = Gio.File.new_for_path(path).get_uri();
        this.wave.run(path, () => this.guard(() => {
            const want = this.lookFor(path);
            this.background.set_string('picture-uri', uri);
            this.background.set_string('picture-uri-dark', uri);
            applyFeel(want.feel === 'auto' ? look?.accent ?? DEFAULT_ACCENT : want.feel);
            const bar = barStyles();
            if (want.bar && bar && bar.mode !== want.bar && bar.styles.some(([id]) => id === want.bar)) {
                this._settingBar = want.bar;
                bar.select(want.bar);
            }
        }));
    }

    /** The current wallpaper's feel: 'auto' (its picture's colour), or a colour to pin for it. */
    async setFeel(value) {
        this.remember(this.current, {feel: value === 'auto' || !valid(value) ? 'auto' : value.toLowerCase()});
        applyFeel(await this.accent());
    }

    /** The next (+1) or previous (-1) wallpaper. */
    async step(direction) {
        const all = await this.list();
        if (!all.length)
            return;
        const at = all.findIndex(each => each.path === this.current);
        await this.apply(all[(at + direction + all.length) % all.length].path);
    }

    async shuffle() {
        const all = (await this.list()).filter(each => each.path !== this.current);
        if (all.length)
            await this.apply(all[Math.floor(Math.random() * all.length)].path);
    }

    destroy() {
        this.glass.destroy();
        this.dress.destroy();
        this.openBar.destroy();
        Main.wm.removeKeybinding('looks-toggle');
        this.cancel.cancel();
        this.signals.clear();
        this.barMonitor?.cancel();
        this.barMonitor = null;
        this.listeners.clear();
        this.picker.destroy();
        this.wave.stop();
        this.library.destroy();
    }
}

