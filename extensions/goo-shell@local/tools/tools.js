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
import {Welcome} from './welcome.js';

export class Tools {
    constructor(extension, settings) {
        this._extension = extension;
        this._settings = settings;
        this.clips = new Clips(settings);
        this.accent = new Accent(settings);
        this.welcome = new Welcome(settings, () => this.openSettings('home'), () => this._showSheetOnce(2));
        this.sheet = new CheatSheet(id => this.run(id), row => this.change(row));
        this._bus = new Bus(id => this._soon(id), (kind, name, item) => {
            if (Main.sessionMode.isLocked || !desk.has(kind, name))
                return false;
            desk.open(kind, name, item).catch(error => console.warn(`goo-shell: ${error.message}`));
            return true;
        });
        for (const [key, id] of [['cheatsheet', 'cheatsheet'], ['clipboard', 'clipboard']]) {
            Main.wm.addKeybinding(key, settings, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
                key === 'cheatsheet' ? Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW : Shell.ActionMode.NORMAL,
                () => this.run(id));
        }
        try {
            launcher.write();
        } catch (error) {
            console.warn(`goo-shell: no launcher commands: ${error.message}`);
        }
        this._later = 0;
        this._first = 0;
        // Not at once: the desktop should have settled first.
        if (settings.get_boolean('first-run')) {
            this._first = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, 6, () => {
                this._first = 0;
                this.welcome.open();
                return GLib.SOURCE_REMOVE;
            });
        } else {
            this._showSheetOnce(12);
        }
    }

    // The cheat sheet, once after installing.
    _showSheetOnce(seconds) {
        if (this._first || this._settings.get_boolean('cheatsheet-seen'))
            return;
        this._first = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, seconds, () => {
            this._first = 0;
            if (this.sheet.open())
                this._settings.set_boolean('cheatsheet-seen', true);
            return GLib.SOURCE_REMOVE;
        });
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

    change(row) {
        this.openSettings(row.schema ? 'shortcuts' : 'system-shortcuts');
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
        this.sheet.destroy();
        this.welcome.destroy();
        this.accent.destroy();
        this.clips.destroy();
        // also run at every screen lock: the commands stay then
        if (!Main.sessionMode.isLocked)
            launcher.remove();
    }
}
