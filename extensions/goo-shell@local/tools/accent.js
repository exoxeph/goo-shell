// The wallpaper's accent for other apps: one switch each, all off until you turn them on. What was
// there before is saved and put back exactly. Only the accent; the shell itself stays black.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {readable, vscodeAdd, vscodeRemove, zorinTheme} from '../colours.js';

const TERMINAL = 'org.gnome.Terminal.Legacy.Profile';
const TERMINAL_KEYS = ['cursor-colors-set', 'cursor-background-color', 'cursor-foreground-color',
    'highlight-colors-set', 'highlight-background-color', 'highlight-foreground-color'];
const EMPTY = '{\n}\n';

const accentFile = () => `${GLib.get_user_config_dir()}/goo-accent`;
const vscodeFile = () => `${GLib.get_user_config_dir()}/Code/User/settings.json`;
const readFile = path => {
    try {
        return new TextDecoder('utf-8', {fatal: true}).decode(GLib.file_get_contents(path)[1]);
    } catch {
        return null;
    }
};
const schema = id => Gio.SettingsSchemaSource.get_default().lookup(id, true);

export class Accent {
    constructor(settings) {
        this._settings = settings;
        this._ids = ['gtk', 'terminal', 'vscode'].map(app =>
            settings.connect(`changed::accent-${app}`, () => this._sync(app)));
        this._monitor = Gio.File.new_for_path(accentFile()).monitor_file(Gio.FileMonitorFlags.NONE, null);
        this._watch = this._monitor.connect('changed', () => this._later());
        this._timer = 0;
        this._later();
    }

    _later() {
        if (this._timer)
            GLib.source_remove(this._timer);
        this._timer = GLib.timeout_add(GLib.PRIORITY_LOW, 400, () => {
            this._timer = 0;
            for (const app of ['gtk', 'terminal', 'vscode'])
                this._sync(app);
            return GLib.SOURCE_REMOVE;
        });
    }

    get _saved() {
        try {
            return JSON.parse(this._settings.get_string('accent-saved')) ?? {};
        } catch {
            return {};
        }
    }

    _keep(app, value) {
        const saved = this._saved;
        if (value === null)
            delete saved[app];
        else
            saved[app] = value;
        this._settings.set_string('accent-saved', JSON.stringify(saved));
    }

    _sync(app) {
        const on = this._settings.get_boolean(`accent-${app}`);
        const accent = readFile(accentFile())?.trim() ?? '';
        if (on && !/^#[0-9a-f]{6}$/i.test(accent))
            return;
        if (!on && !(app in this._saved))
            return;
        try {
            this[`_${app}`](on ? accent : null, this._saved[app]);
        } catch (error) {
            console.warn(`goo-shell: ${app} colours: ${error.message}`);
            if (on) {
                Main.notify('Goo Shell', error.message);
                this._settings.set_boolean(`accent-${app}`, false);
            }
        }
    }

    // Zorin only has a few colours for apps: the nearest one, in whichever of light or dark you use.
    _gtk(accent, saved) {
        const look = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        const current = look.get_string('gtk-theme');
        if (accent) {
            const theme = zorinTheme(current, accent);
            if (!theme)
                throw Error('App colours need one of Zorin’s own themes');
            if (saved === undefined)
                this._keep('gtk', current);
            if (theme !== current)
                look.set_string('gtk-theme', theme);
        } else {
            const mode = current.match(/-(Light|Dark)$/)?.[1];
            look.set_string('gtk-theme', mode ? saved.replace(/-(Light|Dark)$/, `-${mode}`) : saved);
            this._keep('gtk', null);
        }
    }

    _terminal(accent, saved) {
        if (!schema(TERMINAL) || !schema('org.gnome.Terminal.ProfilesList'))
            throw Error('Only GNOME Terminal can be coloured, and it is not installed');
        const uuid = saved?.uuid ??
            new Gio.Settings({schema_id: 'org.gnome.Terminal.ProfilesList'}).get_string('default');
        const profile = new Gio.Settings({schema_id: TERMINAL, path: `/org/gnome/terminal/legacy/profiles:/:${uuid}/`});
        const known = TERMINAL_KEYS.filter(k => profile.settings_schema.has_key(k));
        if (accent) {
            if (!saved) {
                this._keep('terminal', {uuid, values: Object.fromEntries(
                    known.map(k => [k, profile.get_user_value(k)?.print(true) ?? null]))});
            }
            const {colour, text} = readable(accent);
            for (const key of known) {
                if (key.endsWith('-set'))
                    profile.set_boolean(key, true);
                else
                    profile.set_string(key, key.includes('foreground') ? text : colour);
            }
        } else {
            for (const key of known) {
                const value = saved.values[key];
                if (value === null || value === undefined)
                    profile.reset(key);
                else
                    profile.set_value(key, GLib.Variant.parse(null, value, null, null));
            }
            this._keep('terminal', null);
        }
    }

    // Your file: only our own marked lines are added or taken out.
    _vscode(accent, saved) {
        const path = vscodeFile();
        const folder = GLib.path_get_dirname(path);
        if (!GLib.file_test(folder, GLib.FileTest.IS_DIR)) {
            if (accent)
                throw Error('VS Code’s settings folder was not found');
            this._keep('vscode', null);
            return;
        }
        if (GLib.file_test(path, GLib.FileTest.IS_SYMLINK))
            throw Error('VS Code’s settings file is a link, so it is left alone');
        const exists = GLib.file_test(path, GLib.FileTest.EXISTS);
        const text = exists ? readFile(path) : EMPTY;
        if (text === null)
            throw Error('Could not read VS Code’s settings');
        const write = next => Gio.File.new_for_path(path).replace_contents(new TextEncoder().encode(next), null,
            false, Gio.FileCreateFlags.NONE, null);
        if (accent) {
            const next = vscodeAdd(text, accent);
            if (!saved)
                this._keep('vscode', {created: !exists});
            if (next !== text)
                write(next);
        } else {
            const next = vscodeRemove(text);
            if (saved.created && next === EMPTY)
                GLib.unlink(path);
            else if (exists && next !== text)
                write(next);
            this._keep('vscode', null);
        }
    }

    // Disabled at every lock: colours stay, and are still undone by the switches.
    destroy() {
        for (const id of this._ids)
            this._settings.disconnect(id);
        this._monitor.disconnect(this._watch);
        this._monitor.cancel();
        if (this._timer)
            GLib.source_remove(this._timer);
        this._timer = 0;
    }
}
