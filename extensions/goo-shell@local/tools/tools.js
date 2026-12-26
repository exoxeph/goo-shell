// The island tools: cheat sheet, search, and what Goo adds to Isle's clipboard.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Accent} from './accent.js';
import {Bus} from './bus.js';
import {CheatSheet} from './cheatsheet.js';
import {Clips} from './clips.js';
import * as desk from './desk.js';
import {settingsFor} from './keys.js';
import * as launcher from './launcher.js';
import {News} from './news.js';
import {Tour} from './tour.js';
import {Welcome} from './welcome.js';
import {arrival} from '../arrival.js';
import {isNewer} from '../versions.js';
import {newsSince, turnsOn} from '../whatsnew.js';

// The lock screen switches add-ons off and on again: only the first time is a login.
let login = true;
// You asked to choose the parts yourself: no tour over the settings until the next login.
let choosing = false;

export class Tools {
    constructor(extension, settings) {
        this._extension = extension;
        this._settings = settings;
        this.clips = new Clips(settings);
        this.accent = new Accent(settings);
        this.welcome = new Welcome(settings, chosen => this._welcomed(chosen));
        this.tour = new Tour(() => {
            settings.set_boolean('tour-due', false);
            settings.set_boolean('cheatsheet-seen', true);
        });
        this.news = new News({tour: only => this._in(1, () => this.tour.open(only)),
            gallery: widget => this._gallery(widget)});
        this.sheet = new CheatSheet(id => this.run(id),
            row => this.openSettings(row.schema ? 'shortcuts' : 'system-shortcuts'));
        this._bus = new Bus(id => this._soon(id), (kind, name, item) => {
            if (Main.sessionMode.isLocked || !desk.has(kind, name))
                return false;
            desk.open(kind, name, item).catch(error => console.warn(`goo-shell: ${error.message}`));
            return true;
        });
        const {NORMAL, OVERVIEW} = Shell.ActionMode;
        for (const [id, where] of [['cheatsheet', NORMAL | OVERVIEW], ['clipboard', NORMAL]])
            Main.wm.addKeybinding(id, settings, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT, where, () => this.run(id));
        try {
            launcher.write();
        } catch (error) {
            console.warn(`goo-shell: no launcher commands: ${error.message}`);
        }
        this._later = 0;
        this._first = 0;
        this._arrive();
    }

    // At most one thing by itself, and not at once: the desktop should have settled first.
    _arrive() {
        const settings = this._settings, running = this._extension.metadata['version-name'], seen = settings.get_string('seen-version');
        const next = arrival({firstRun: settings.get_boolean('first-run'), tourDue: settings.get_boolean('tour-due') && !choosing, login, seen, running,
            sheetSeen: settings.get_boolean('cheatsheet-seen')});
        const first = login;
        login = false;
        const note = () => settings.set_string('seen-version', running);
        if (next === 'welcome') {
            this._in(6, () => this.welcome.open());
        } else if (next === 'tour') {
            this._in(8, () => this.tour.open());
        } else if (next === 'news') {
            const list = key => global.settings.get_strv(`${key}-extensions`);
            this._in(3, () => {
                turnsOn(newsSince(seen, running), {enabled: list('enabled'), disabled: list('disabled')})
                    .filter(uuid => Main.extensionManager.lookup(uuid)).forEach(uuid => Main.extensionManager.enableExtension(uuid));
                this._in(5, () => this.news.open(seen, running) && note());
            });
        } else {
            if (first && isNewer(running, seen) && next !== 'sheet')
                note();
            if (next === 'sheet')
                this._in(12, () => this.sheet.open() && settings.set_boolean('cheatsheet-seen', true));
        }
    }

    // The first-run choice was made: a look round, unless the settings were asked for, which it would cover.
    _welcomed(chosen) {
        const settings = this._settings;
        settings.set_string('seen-version', this._extension.metadata['version-name']);
        settings.set_boolean('tour-due', true);
        if (chosen)
            this._in(4, () => this.tour.open());
        else {
            choosing = true;
            this.openSettings('home');
        }
    }

    _in(seconds, work) {
        if (this._first)
            GLib.source_remove(this._first);
        this._first = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, seconds, () => {
            this._first = 0;
            // something is open already: after that
            if (Main.modalCount > 0)
                this._in(5, work);
            else
                work();
            return GLib.SOURCE_REMOVE;
        });
    }

    _gallery(widget) {
        const host = desk.widgets()?.stateObj?.widgets;
        host?.gallery.open();
        host?.gallery.select(widget);
    }

    // Asked from outside: give the launcher time to close and let go of the keyboard.
    _soon(id) {
        if (Main.sessionMode.isLocked)
            return false;
        if (this._later)
            GLib.source_remove(this._later);
        this._later = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
            this._later = 0;
            this.run(id);
            return GLib.SOURCE_REMOVE;
        });
        return true;
    }

    run(id) {
        const widgets = desk.widgets()?.stateObj;
        const actions = {
            'cheatsheet': () => this.sheet.toggle(),
            'clipboard': () => this.clips.show(),
            'search': () => this.search(),
            'new-note': () => desk.newNote().catch(error => console.warn(`goo-shell: ${error.message}`)),
            'dashboard': () => widgets?.dashboard.toggle(),
            'wallpaper': () => widgets?.looks?.picker.open(),
            'clip-pause': () => this._pause(true),
            'clip-resume': () => this._pause(false),
            'dark': () => this._dark(),
            'lock': () => Main.screenShield?.lock(true),
            'tour': () => this.tour.open(),
            'news': () => this.news.open('', this._extension.metadata['version-name']),
            'settings': () => this.openSettings('home'),
        };
        if (!Object.hasOwn(actions, id))
            return false;
        actions[id]();
        return true;
    }

    _pause(on) {
        const done = this.clips.pause(on);
        Main.notify('Goo Shell', !done ? 'This version of Isle cannot be paused from here'
            : on ? 'Clipboard history is paused for an hour' : 'Clipboard history is on again');
    }

    _dark() {
        const look = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        const dark = look.get_string('color-scheme') !== 'prefer-dark';
        look.set_string('color-scheme', dark ? 'prefer-dark' : 'default');
        // Zorin's apps follow the theme's name too.
        const theme = look.get_string('gtk-theme').match(/^(Zorin[A-Za-z]+)-(Light|Dark)$/);
        if (theme)
            look.set_string('gtk-theme', `${theme[1]}-${dark ? 'Dark' : 'Light'}`);
    }

    search() {
        if (!GLib.find_program_in_path('vicinae')) {
            Main.notify('Goo Shell', 'Search needs Vicinae, the launcher on the Super key');
            return;
        }
        const expand = path => path.replace(/^~(?=\/|$)/, () => GLib.get_home_dir());
        // Where the widgets are reading from right now.
        const notes = desk.widgets()?.stateObj.dashboard.root ??
            expand(settingsFor('org.gnome.shell.extensions.deskwidgets')?.get_string('notes-dir') ?? '');
        const folders = settingsFor('org.gnome.shell.extensions.codepulse')?.get_strv('repo-folders') ?? [];
        Gio.Subprocess.new(['gjs', '-m', `${this._extension.path}/search.js`, notes, ...folders.map(expand)],
            Gio.SubprocessFlags.NONE);
    }

    openSettings(page) {
        this._settings.set_string('open-page', page);
        // Already open: GNOME refuses a second window, and the open one has just turned to the page.
        Gio.DBus.session.call('org.gnome.Shell.Extensions', '/org/gnome/Shell/Extensions',
            'org.gnome.Shell.Extensions', 'OpenExtensionPrefs',
            new GLib.Variant('(ssa{sv})', [this._extension.uuid, '', {}]), null, Gio.DBusCallFlags.NONE, -1, null,
            (bus, result) => {
                try {
                    bus.call_finish(result);
                } catch {
                    // already open
                }
            });
    }

    destroy() {
        for (const key of ['cheatsheet', 'clipboard'])
            Main.wm.removeKeybinding(key);
        for (const id of [this._later, this._first]) {
            if (id)
                GLib.source_remove(id);
        }
        this._later = this._first = 0;
        this._bus.destroy();
        this.tour.destroy();
        this.news.destroy();
        this.sheet.destroy();
        this.welcome.destroy();
        this.accent.destroy();
        this.clips.destroy();
        // also run at every screen lock: the commands stay then
        if (!Main.sessionMode.isLocked)
            launcher.remove();
    }
}
