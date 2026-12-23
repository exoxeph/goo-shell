// SPDX-License-Identifier: GPL-3.0-or-later
// Wallpaper and feel: what the picker (opened from Isle and the grid menu) and Isle Home's card use. Changing the wallpaper floods it
// out of the island; the feel (accent colour) follows the wallpaper unless one is pinned.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Signals} from '../signals.js';
import {Library, DEFAULT_ACCENT} from './library.js';
import {applyFeel, valid} from './feel.js';
import {WaveTransition} from './wave.js';
import {Picker} from './picker.js';

const BACKGROUND = 'org.gnome.desktop.background';

export class Looks {
    constructor(settings, openPreferences) {
        this.settings = settings;
        this.openPreferences = openPreferences;
        this.library = new Library();
        this.wave = new WaveTransition();
        this.background = new Gio.Settings({schema_id: BACKGROUND});
        this.signals = new Signals();
        this.listeners = new Set();
        this.cancel = new Gio.Cancellable();
        this.picker = new Picker(this);
        Main.wm.addKeybinding('looks-toggle', settings, Meta.KeyBindingFlags.NONE, Shell.ActionMode.NORMAL,
            () => this.guard(() => this.picker.toggle()));
        this.signals.on(this.background, 'changed::picture-uri', () => this.changed());
        this.signals.on(this.background, 'changed::picture-uri-dark', () => this.changed());
        this.signals.on(settings, 'changed::looks-feel', () => this.changed());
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

    get feel() {
        const feel = this.settings.get_string('looks-feel');
        return valid(feel) ? feel.toLowerCase() : 'auto';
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
        return this.library.list(this.settings.get_strv('wallpaper-dirs'), this.current, this.cancel);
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

    /** Makes `path` the wallpaper: it floods out of the island, and the feel follows if it is on auto. */
    async apply(path) {
        if (!path || path === this.current)
            return;
        const look = await this.look(path);
        const uri = Gio.File.new_for_path(path).get_uri();
        this.wave.run(path, () => this.guard(() => {
            this.background.set_string('picture-uri', uri);
            this.background.set_string('picture-uri-dark', uri);
            if (this.feel === 'auto')
                applyFeel(look?.accent ?? DEFAULT_ACCENT);
        }));
    }

    /** 'auto', or a colour to pin. */
    async setFeel(value) {
        this.settings.set_string('looks-feel', value === 'auto' || !valid(value) ? 'auto' : value.toLowerCase());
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
        Main.wm.removeKeybinding('looks-toggle');
        this.cancel.cancel();
        this.signals.clear();
        this.listeners.clear();
        this.picker.destroy();
        this.wave.stop();
        this.library.destroy();
    }
}

