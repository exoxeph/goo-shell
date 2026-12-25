import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Soup from 'gi://Soup?version=3.0';
import * as Updates from './updates.js';
import {readable} from './colours.js';
import {MODES, plan} from './modes.js';
import {PARTS, pagesOf} from './pages/parts.js';
import {setAddon} from './pages/addons.js';
import {iconsRow} from './pages/desktop.js';
import {sharePage} from './pages/share.js';
import {shortcutsPage} from './pages/shortcuts.js';
import {settingsFor} from './tools/keys.js';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

const BUS = 'org.gnome.Shell.Extensions';
const PATH = '/org/gnome/Shell/Extensions';
const ACTIVE = 1;
const ERROR = 3;
const UNINSTALLED = 99;

const GROUPS = [
    ['Island & bar', [
        ['barstyles@local', 'Top bar styles', 'Choose how the top bar fits around the island', 'view-grid'],
        ['blobbar@local', 'Taskbar goo', 'Make the taskbar swell under the pointer', 'input-mouse'],
        ['barstats@local', 'Taskbar stats', 'Show processor, memory and network use', 'utilities-system-monitor'],
        ['notchlaunch@local', 'Super-key launcher', 'Press Super to open Vicinae from the island', 'system-search'],
        ['islehome@local', 'Isle Home control centre', 'Put quick controls and weather on the island', 'preferences-system'],
    ]],
    ['Goo motion', [
        ['parasite@local', 'Parasite', 'Add flowing motion to the desktop', 'preferences-desktop-effects', [
            ['menus', 'Menus', 'Grow menus out of their buttons', 'open-menu'],
            ['switcher', 'Alt+Tab and pickers', 'Hang the app switcher from the island', 'view-dual'],
            ['dialogs', 'Dialogs', 'Hang prompts from the island', 'dialog-question'],
            ['windows', 'Windows', 'Show goo as windows open and close', 'window-new'],
            ['island', 'Island drips', 'Drip goo as the island changes size', 'weather-showers'],
            ['reactions', 'Reactions', 'Reach, swallow and recoil as things happen', 'face-surprise'],
            ['taskbar', 'Living taskbar', 'Apps bud out of the taskbar and sink back in', 'view-app-grid'],
            ['speed', 'Goo speed', 'Everywhere. Light is fast, without strands, for slower computers', 'preferences-other', ['calm', 'normal', 'fast', 'light']],
            ['strength', 'Strength', 'For Reactions and Living taskbar', 'preferences-other', ['off', 'subtle', 'full']],
        ]],
    ]],
    ['Lock screen', [
        ['lockrice@local', 'Lock screen style', 'Show pixel rain and a custom clock', 'system-lock-screen'],
    ]],
    ['Desktop', [
        ['deskwidgets@local', 'Widgets & dashboard', 'Show cards and shortcuts on the desktop', 'user-desktop', [
            ['wifi-enabled', 'Wi-Fi', 'Show connection details and diagnostics', 'network-wireless'],
            ['updates-enabled', 'Updates', 'Show available software updates', 'software-update-available'],
        ]],
        ['goocat@local', 'Cat', 'It sits in the empty part of the bar and shows what is going on', 'face-smile', [
            ['laptop', 'Laptop', 'Heat, battery and Wi-Fi', 'computer'],
            ['coding', 'Code', 'Builds, reviews and pull requests', 'utilities-terminal'],
            ['reminders', 'Boards', 'Cards that are due, and cards you finish', 'object-select'],
            ['wallpaper-eyes', 'Eyes like the wallpaper', 'The wallpaper’s colour instead of white', 'preferences-desktop-wallpaper'],
            ['in-pictures', 'Show it in screenshots', 'It is also in recordings and shared screens then', 'camera-photo'],
        ]],
        ['codepulse@local', 'Code / GitHub', 'Check GitHub and local branches from the top bar', 'utilities-terminal'],
    ]],
    ['Also used (third-party)', [
        ['isle@zickrian.github.io', 'Isle', 'Show the interactive island in the top bar', 'view-continuous'],
        ['openbar@neuromorph', 'Open Bar', 'Customise panel and menu colours', 'applications-graphics'],
        ['modernclock@gnome-port', 'Modern Clock', 'Change how the clock looks', 'preferences-system-time'],
        ['unlockDialogBackground@sun.wxg@gmail.com', 'Unlock Dialog Background', 'Choose the background behind the unlock prompt', 'preferences-desktop-wallpaper'],
    ]],
];

const PRESETS = [
    ['Everything on', null],
    ['Calm - no goo motion', ['parasite@local']],
    ['Battery saver', ['blobbar@local', 'deskwidgets@local', 'codepulse@local', 'goocat@local']],
];

function switchRow(title, subtitle, icon) {
    const row = new Adw.SwitchRow({
        title: GLib.markup_escape_text(title, -1), subtitle, sensitive: false,
    });
    row.add_prefix(new Gtk.Image({icon_name: icon + '-symbolic'}));
    return row;
}

function loadSettings(uuid, path) {
    if (!path)
        return null;
    try {
        const source = Gio.SettingsSchemaSource.new_from_directory(
            GLib.build_filenamev([path, 'schemas']), Gio.SettingsSchemaSource.get_default(), false);
        const schema = source.lookup('org.gnome.shell.extensions.' + uuid.split('@')[0], false);
        if (schema)
            return new Gio.Settings({settings_schema: schema});
    } catch (error) {
        console.warn(uuid + ' settings unavailable', error.message);
    }
    return null;
}

class Controller {
    constructor(window, first, top = () => []) {
        this.window = window;
        window.title = 'Goo Shell';
        const page = this.page = new Adw.PreferencesPage({name: 'home', title: 'Goo Shell',
            icon_name: 'preferences-system-symbolic'});
        window.add(page);
        page.add(first);
        this.entries = new Map();
        for (const group of top(this))
            page.add(group);
        this.cancel = new Gio.Cancellable();
        this.bus = Gio.DBus.session;

        this.presets = new Adw.PreferencesGroup({title: 'Presets', sensitive: false});
        page.add(this.presets);
        for (const [name, targets] of PRESETS) {
            const row = new Adw.ActionRow({title: name, activatable: true});
            row.add_suffix(new Gtk.Image({icon_name: 'go-next-symbolic'}));
            row.connect('activated', () => this.confirm(name, targets));
            this.presets.add(row);
        }
        for (const [title, features] of GROUPS) {
            const group = new Adw.PreferencesGroup({title: GLib.markup_escape_text(title, -1)});
            page.add(group);
            if (title === 'Desktop')
                this.desktop = group;
            for (const feature of features)
                this.addFeature(group, ...feature);
        }

        const signal = this.bus.signal_subscribe(BUS, BUS, 'ExtensionStateChanged',
            PATH, null, Gio.DBusSignalFlags.NONE, (_bus, _sender, _path, _iface, _name, params) => {
                const [uuid] = params.deepUnpack();
                const entry = this.entries.get(uuid);
                if (entry)
                    this.refresh(entry);
            });
        window.connect('close-request', () => {
            this.cancel.cancel();
            this.bus.signal_unsubscribe(signal);
            return false;
        });
        Promise.all(Array.from(this.entries.values(), entry => this.refresh(entry))).then(() => {
            if (!this.cancel.is_cancelled())
                this.presets.sensitive = true;
        });
    }

    call(method, uuid, cancel = this.cancel) {
        const args = method === 'OpenExtensionPrefs'
            ? new GLib.Variant('(ssa{sv})', [uuid, '', {}])
            : new GLib.Variant('(s)', [uuid]);
        return new Promise((resolve, reject) => {
            this.bus.call(BUS, PATH, BUS, method, args, null, Gio.DBusCallFlags.NONE,
                -1, cancel, (bus, result) => {
                    try {
                        resolve(bus.call_finish(result).recursiveUnpack()[0]);
                    } catch (error) {
                        reject(error);
                    }
                });
        });
    }

    toast(message) {
        if (!this.cancel.is_cancelled())
            this.window.add_toast(new Adw.Toast({title: GLib.markup_escape_text(message, -1)}));
    }

    addFeature(group, uuid, title, subtitle, icon, parts = []) {
        const row = switchRow(title, 'Checking…', icon);
        const gear = new Gtk.Button({
            icon_name: 'emblem-system-symbolic', tooltip_text: 'Open settings for ' + title,
            valign: Gtk.Align.CENTER, css_classes: ['flat'], visible: false,
        });
        gear.connect('clicked', () => {
            // Shell's preferences service only hosts one dialog at a time.
            this.call('OpenExtensionPrefs', uuid, null).catch(error => console.warn(error.message));
            this.window.close();
        });
        row.add_suffix(gear);
        group.add(row);
        const children = parts.filter(part => !part[4]).map(([key, label, hint, symbol]) => {
            const child = switchRow(label, hint, symbol);
            child.margin_start = 32;
            group.add(child);
            return {key, label, hint, row: child};
        });
        // a choice of a few words, not a switch
        const choices = parts.filter(part => part[4]).map(([key, label, hint, symbol, values]) => {
            const choice = new Adw.ComboRow({title: label, subtitle: hint, sensitive: false, margin_start: 32,
                model: Gtk.StringList.new(values.map(v => v[0].toUpperCase() + v.slice(1)))});
            choice.add_prefix(new Gtk.Image({icon_name: symbol + '-symbolic'}));
            group.add(choice);
            const part = {key, values, row: choice, settings: null};
            choice.connect('notify::selected', () => {
                const value = values[choice.selected];
                if (part.settings && value && part.settings.get_string(key) !== value)
                    part.settings.set_string(key, value);
            });
            return part;
        });
        const entry = {uuid, title, subtitle, row, gear, children, choices, revision: 0};
        this.entries.set(uuid, entry);
        row.connect('notify::active', () => {
            if (!entry.syncing && row.sensitive && row.active !== entry.active)
                this.toggle(entry, row.active);
        });
    }

    async refresh(entry) {
        const revision = ++entry.revision;
        let info;
        try {
            info = await this.call('GetExtensionInfo', entry.uuid);
        } catch (error) {
            if (!this.cancel.is_cancelled() && revision === entry.revision) {
                entry.row.subtitle = 'Could not reach GNOME Shell';
                entry.row.sensitive = false;
                for (const child of entry.children)
                    child.row.sensitive = false;
                console.warn(error.message);
            }
            return;
        }
        if (revision !== entry.revision || this.cancel.is_cancelled())
            return;

        const installed = Boolean(info.uuid) && info.state !== UNINSTALLED;
        // A failed extension may still be enabled. Allow switching it off.
        entry.active = installed && (info.state === ACTIVE ||
            (info.state === ERROR && Boolean(info.enabled)));
        entry.syncing = true;
        entry.row.active = entry.active;
        entry.syncing = false;
        entry.row.subtitle = !installed ? 'not installed' : info.state === ERROR
            ? '<span foreground="#e01b24">failed to load</span>' : entry.subtitle;
        entry.gear.visible = installed && Boolean(info.hasPrefs);
        entry.row.sensitive = installed && !entry.busy;

        if (!entry.children.length)
            return;
        const path = installed ? info.path : null;
        if (path !== entry.path || !entry.settings) {
            entry.path = path;
            entry.settings = loadSettings(entry.uuid, path);
            for (const choice of entry.choices) {
                choice.settings = null;
                if (!entry.settings?.settings_schema.has_key(choice.key))
                    continue;
                const show = () => (choice.row.selected = choice.values.indexOf(entry.settings.get_string(choice.key)));
                show();
                choice.settings = entry.settings;
                entry.settings.connect(`changed::${choice.key}`, show);
            }
            for (const child of entry.children) {
                if (child.bound)
                    Gio.Settings.unbind(child.row, 'active');
                child.bound = entry.settings?.settings_schema.has_key(child.key) ?? false;
                child.row.subtitle = child.bound ? child.hint : 'Settings unavailable';
                if (child.bound) {
                    entry.settings.bind(child.key, child.row, 'active',
                        Gio.SettingsBindFlags.NO_SENSITIVITY);
                } else {
                    child.row.active = false;
                }
            }
        }
        for (const choice of entry.choices)
            choice.row.sensitive = installed && info.state === ACTIVE && !!choice.settings;
        for (const child of entry.children) {
            child.row.sensitive = installed && info.state === ACTIVE && !entry.busy && child.bound &&
                entry.settings.is_writable(child.key);
        }
    }

    async toggle(entry, active) {
        entry.busy = true;
        entry.row.sensitive = false;
        for (const child of entry.children)
            child.row.sensitive = false;
        try {
            if (!await this.call(active ? 'EnableExtension' : 'DisableExtension', entry.uuid))
                this.toast('Could not change ' + entry.title);
        } catch (error) {
            this.toast(error.message);
        } finally {
            entry.busy = false;
            if (!this.cancel.is_cancelled())
                await this.refresh(entry);
        }
    }

    confirm(name, targets) {
        const enable = targets === null;
        const changes = [];
        for (const entry of this.entries.values()) {
            if (!entry.row.sensitive || !(enable ? entry.uuid.endsWith('@local') : targets.includes(entry.uuid)))
                continue;
            if (entry.active !== enable)
                changes.push({entry, label: entry.title});
            if (enable) {
                for (const child of entry.children) {
                    if (child.bound && !child.row.active && entry.settings.is_writable(child.key))
                        changes.push({entry, child, label: entry.title + ' — ' + child.label});
                }
            }
        }
        const dialog = new Adw.MessageDialog({
            transient_for: this.window, modal: true, heading: name,
            body: changes.length
                ? (enable ? 'Turn on\n' : 'Turn off\n') + changes.map(c => '• ' + c.label).join('\n')
                : 'No changes needed.',
        });
        dialog.add_response('cancel', changes.length ? 'Cancel' : 'Close');
        dialog.close_response = 'cancel';
        if (changes.length) {
            dialog.add_response('apply', 'Apply');
            dialog.set_response_appearance('apply', Adw.ResponseAppearance.SUGGESTED);
        }
        dialog.connect('response', async (_dialog, response) => {
            if (response !== 'apply')
                return;
            this.presets.sensitive = false;
            for (const {entry, child} of changes) {
                if (this.cancel.is_cancelled())
                    return;
                if (!entry.row.sensitive)
                    continue;
                if (child) {
                    if (!child.bound || !entry.settings.set_boolean(child.key, true))
                        this.toast('Could not change ' + child.label);
                } else if (entry.active !== enable) {
                    await this.toggle(entry, enable);
                }
            }
            if (!this.cancel.is_cancelled())
                this.presets.sensitive = true;
        });
        dialog.present();
    }
}

function updatesGroup(window, settings, version) {
    const group = new Adw.PreferencesGroup({title: 'Updates'});
    const row = new Adw.ActionRow({title: `Goo Shell ${version}`});
    const check = new Gtk.Button({label: 'Check now', valign: Gtk.Align.CENTER});
    const copy = new Gtk.Button({label: 'Copy update command', valign: Gtk.Align.CENTER,
        css_classes: ['suggested-action']});
    row.add_suffix(check);
    row.add_suffix(copy);
    group.add(row);
    const session = new Soup.Session({timeout: 15});
    const show = () => {
        const latest = settings.get_string('latest-version');
        const newer = Updates.isNewer(latest, version);
        copy.visible = newer;
        row.subtitle = newer ? `${latest} is out. Run the command in a terminal, then log out and back in.`
            : settings.get_int64('last-checked') ? 'Up to date' : 'Not checked yet';
    };
    check.connect('clicked', () => {
        check.sensitive = false;
        row.subtitle = 'Checking…';
        Updates.check(settings, session).then(show)
            .catch(() => (row.subtitle = 'Could not reach GitHub'))
            .finally(() => (check.sensitive = true));
    });
    copy.connect('clicked', () => {
        Gdk.Display.get_default().get_clipboard().set(Updates.COMMAND);
        window.add_toast(new Adw.Toast({title: 'Copied'}));
    });
    const auto = new Adw.SwitchRow({title: 'Tell me about updates',
        subtitle: 'Asks GitHub for the latest release number once a day'});
    for (const [id, title, subtitle] of [['tour', 'Show me round', 'A short tour of what is on your screen'],
        ['news', 'What is new', 'What this version brought']]) {
        const again = new Adw.ActionRow({title, subtitle, activatable: true});
        again.add_suffix(new Gtk.Image({icon_name: 'go-next-symbolic'}));
        again.connect('activated', () => {
            // out of the way first
            window.close();
            Gio.DBus.session.call('org.gnome.Shell', '/org/gnome/Shell/Extensions/GooShell', 'org.gnome.Shell.Extensions.GooShell', 'Run', new GLib.Variant('(s)', [id]), null, Gio.DBusCallFlags.NONE, -1, null, null);
        });
        group.add(again);
    }
    settings.bind('check-updates', auto, 'active', Gio.SettingsBindFlags.DEFAULT);
    group.add(auto);
    show();
    return group;
}

// Everyday or Developer: what changes is listed before anything does.
function modeGroup(controller, settings) {
    const group = new Adw.PreferencesGroup({title: 'How you use this computer'});
    const ticks = {};
    const show = () => {
        for (const [mode, tick] of Object.entries(ticks))
            tick.visible = settings.get_string('mode') === mode;
    };
    for (const [mode, {title, line}] of Object.entries(MODES)) {
        const row = new Adw.ActionRow({title, subtitle: line, activatable: true});
        ticks[mode] = new Gtk.Image({icon_name: 'object-select-symbolic'});
        row.add_suffix(ticks[mode]);
        row.connect('activated', () => {
            const {on, off, hidden} = plan(mode);
            const entries = [...controller.entries.values()].filter(e => e.row.sensitive &&
                (on.includes(e.uuid) && !e.active || off.includes(e.uuid) && e.active));
            const dialog = new Adw.MessageDialog({transient_for: controller.window, modal: true, heading: title,
                body: [...entries.map(e => `• Switch ${e.active ? 'off' : 'on'} ${e.title}`),
                    hidden.length ? '• Hide the GitHub and System widgets' : '• Show the GitHub and System widgets',
                    '', 'Your notes, tokens and widget layout are kept.'].join('\n')});
            dialog.add_response('cancel', 'Cancel');
            dialog.add_response('apply', 'Apply');
            dialog.close_response = 'cancel';
            dialog.set_response_appearance('apply', Adw.ResponseAppearance.SUGGESTED);
            dialog.connect('response', async (_, response) => {
                if (response !== 'apply')
                    return;
                settingsFor('org.gnome.shell.extensions.deskwidgets')?.set_strv('hidden-widgets', hidden);
                settings.set_string('mode', mode);
                for (const entry of entries)
                    await controller.toggle(entry, !entry.active);
            });
            dialog.present();
        });
        group.add(row);
    }
    const changed = settings.connect('changed::mode', show);
    controller.window.connect('close-request', () => {
        settings.disconnect(changed);
        return false;
    });
    show();
    return group;
}

// The wallpaper's colour in other apps: each off until switched on.
function coloursGroup(window, settings) {
    let accent = null;
    try {
        const [, bytes] = GLib.file_get_contents(`${GLib.get_user_config_dir()}/goo-accent`);
        const text = new TextDecoder().decode(bytes).trim();
        if (/^#[0-9a-f]{6}$/i.test(text))
            accent = readable(text).colour;
    } catch {
        // no colour chosen yet
    }
    const group = new Adw.PreferencesGroup({title: 'Match apps to the wallpaper',
        description: 'Only the accent colour. The shell stays black. Switching one off puts back what was there.'});
    if (accent) {
        const swatch = new Gtk.DrawingArea({content_width: 64, content_height: 20, valign: Gtk.Align.CENTER});
        const [r, g, b] = [1, 3, 5].map(i => parseInt(accent.slice(i, i + 2), 16) / 255);
        swatch.set_draw_func((_, cr, width, height) => {
            cr.setSourceRGB(r, g, b);
            cr.arc(height / 2, height / 2, height / 2, Math.PI / 2, 3 * Math.PI / 2);
            cr.arc(width - height / 2, height / 2, height / 2, -Math.PI / 2, Math.PI / 2);
            cr.fill();
            cr.$dispose();
        });
        const row = new Adw.ActionRow({title: 'The colour now', subtitle: accent});
        row.add_suffix(swatch);
        group.add(row);
    }
    for (const [key, title, subtitle] of [
        ['accent-gtk', 'GNOME apps', 'The nearest of Zorin’s own theme colours'],
        ['accent-terminal', 'Terminal', 'Cursor and selection in GNOME Terminal'],
        ['accent-vscode', 'VS Code', 'Buttons, cursor and highlights; only its own lines in your settings file'],
    ]) {
        const row = new Adw.SwitchRow({title, subtitle});
        settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
        group.add(row);
    }
    return group;
}

export default class GooPreferences extends ExtensionPreferences {
    async fillPreferencesWindow(window) {
        const settings = this.getSettings(Updates.SCHEMA);
        const controller = new Controller(window, updatesGroup(window, settings,
            Updates.installedVersion(this.dir, this.metadata['version-name'])),
        me => [modeGroup(me, settings), coloursGroup(window, settings)]);
        // GNOME's add-on windows come with search switched off
        window.search_enabled = true;
        try {
            const row = await iconsRow(window, message => controller.toast(message));
            if (row)
                controller.desktop.add(row);
        } catch (error) {
            console.warn(`goo-shell: no desktop icons switch: ${error.message}`);
        }
        window.add(shortcutsPage(window));
        for (const [uuid, name, title, icon] of PARTS) {
            try {
                const pages = await pagesOf(uuid, window);
                // one page carries the name the rest of Goo Shell opens it by
                const main = pages.find(page => page.title === title) ?? pages[0];
                pages.forEach(page => {
                    if (page === main)
                        page.name = name;
                    page.title = pages.length > 1 ? page.title || title : title;
                    page.icon_name ||= icon;
                    window.add(page);
                });
            } catch (error) {
                console.warn(`goo-shell: ${uuid} settings could not be shown here: ${error.message}`);
            }
        }
        window.add(sharePage({window, names: Object.fromEntries([...controller.entries.values()].map(e => [e.uuid, e.title])),
            toast: message => controller.toast(message),
            states: async () => {
                const states = {};
                for (const uuid of controller.entries.keys()) {
                    const info = await controller.call('GetExtensionInfo', uuid);
                    if (info.uuid && info.state !== UNINSTALLED)
                        states[uuid] = info.state === ACTIVE;
                }
                return states;
            },
            setAddon}));
        // after the parts, which each ask for their own size
        window.set_default_size(900, 780);

        const go = () => {
            const page = settings.get_string('open-page');
            if (page) {
                // a page that is not there (GNOME's own shortcuts) lands on the list of them all
                window.set_visible_page_name(page === 'system-shortcuts' ? 'shortcuts' : page);
                settings.set_string('open-page', '');
            }
        };
        const opened = settings.connect('changed::open-page', go);
        window.connect('close-request', () => {
            settings.disconnect(opened);
            return false;
        });
        go();
    }
}
