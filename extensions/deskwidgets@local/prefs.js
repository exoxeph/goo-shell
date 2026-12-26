// SPDX-License-Identifier: GPL-3.0-or-later
import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

export default class Preferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        wallpapers(window, settings);
        const page = new Adw.PreferencesPage({title: 'Widgets', icon_name: 'view-grid-symbolic'});
        window.add(page);
        const group = new Adw.PreferencesGroup();
        page.add(group);
        function toggle(key, title, subtitle = '') {
            const row = new Adw.SwitchRow({title, subtitle});
            group.add(row);
            settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
        }
        toggle('wifi-enabled', 'Wi-Fi doctor',
            'Signal, speed and a plain-words diagnosis of slow internet');
        toggle('updates-enabled', 'Updates',
            'How many system, Snap and Flatpak updates are waiting (installing stays with your system)');
        toggle('notify', 'Warn me when Wi-Fi goes bad');
        const target = new Adw.EntryRow({title: 'Internet test address', show_apply_button: true,
            text: settings.get_string('ping-target')});
        target.connect('apply', () => {
            const address = target.text.trim();
            if (/^[a-z0-9:][a-z0-9.:-]{0,252}$/i.test(address))
                settings.set_string('ping-target', address);
            target.text = settings.get_string('ping-target');
        });
        group.add(target);
        const reset = new Adw.ActionRow({title: 'Reset widget positions'});
        const button = new Gtk.Button({label: 'Reset', valign: Gtk.Align.CENTER});
        button.connect('clicked', () => settings.reset('positions'));
        reset.add_suffix(button);
        reset.activatable_widget = button;
        group.add(reset);
        dashboard(window, settings);
        connection(window, settings, this.path);
    }
}

// The folders the wallpaper picker shows
function wallpapers(window, settings) {
    const page = new Adw.PreferencesPage({title: 'Wallpaper', icon_name: 'preferences-desktop-wallpaper-symbolic'});
    window.add(page);
    const group = new Adw.PreferencesGroup({title: 'Wallpaper folders',
        description: 'The wallpaper picker (the wallpaper button in Isle, or Wallpaper &amp; feel in the grid menu) shows the pictures in these folders.'});
    page.add(group);
    const rows = [];
    function refresh() {
        for (const row of rows.splice(0))
            group.remove(row);
        for (const folder of settings.get_strv('wallpaper-dirs')) {
            const row = new Adw.ActionRow({title: folder});
            const remove = new Gtk.Button({icon_name: 'list-remove-symbolic', valign: Gtk.Align.CENTER,
                tooltip_text: 'Remove', css_classes: ['flat']});
            remove.connect('clicked', () =>
                settings.set_strv('wallpaper-dirs', settings.get_strv('wallpaper-dirs').filter(f => f !== folder)));
            row.add_suffix(remove);
            group.add(row);
            rows.push(row);
        }
        const add = new Adw.ActionRow({title: 'Add a folder…', activatable: true});
        add.add_prefix(new Gtk.Image({icon_name: 'list-add-symbolic'}));
        add.connect('activated', () => {
            const dialog = new Gtk.FileDialog({title: 'Choose a wallpaper folder'});
            dialog.select_folder(window, null, (source, result) => {
                try {
                    const path = source.select_folder_finish(result)?.get_path();
                    const home = GLib.get_home_dir();
                    const folder = path?.startsWith(home + '/') ? '~' + path.slice(home.length) : path;
                    const list = settings.get_strv('wallpaper-dirs');
                    if (folder && !list.includes(folder))
                        settings.set_strv('wallpaper-dirs', [...list, folder]);
                } catch {
                    // cancelled
                }
            });
        });
        group.add(add);
        rows.push(add);
    }
    const changed = settings.connect('changed::wallpaper-dirs', refresh);
    window.connect('close-request', () => {
        settings.disconnect(changed);
        return false;
    });
    refresh();
}

function dashboard(window, settings) {
    const page = new Adw.PreferencesPage({title: 'Dashboard', icon_name: 'view-paged-symbolic'});
    window.add(page);
    const general = new Adw.PreferencesGroup();
    page.add(general);
    function combo(group, title, labels, selected, apply) {
        const row = new Adw.ComboRow({title, model: Gtk.StringList.new(labels), selected});
        row.connect('notify::selected', () => apply(row.selected));
        group.add(row);
    }
    for (const [key, title, values, labels] of [
        ['widgets-place', 'Show widgets on', ['wallpaper', 'dashboard', 'both'], ['Wallpaper', 'Dashboard', 'Both']],
        ['share-privacy', 'Notes and cards during sharing', ['hide', 'show'], ['Hide', 'Show']],
    ])
        combo(general, title, labels, values.indexOf(settings.get_string(key)), i => settings.set_string(key, values[i]));
    const folder = new Adw.EntryRow({title: 'Notes folder', text: settings.get_string('notes-dir'), show_apply_button: true});
    folder.connect('apply', () => {
        if (folder.text.startsWith('~/') || GLib.path_is_absolute(folder.text))
            settings.set_string('notes-dir', folder.text);
        folder.text = settings.get_string('notes-dir');
    });
    general.add(folder);
    const shortcuts = new Adw.PreferencesGroup({title: 'Shortcuts',
        description: 'Use accelerator syntax such as &lt;Super&gt;b. Leave blank to disable.'});
    page.add(shortcuts);
    for (const [key, title] of [['dashboard-toggle', 'Open or close'], ['capture', 'Capture'],
        ['capture-clipboard', 'Preview clipboard']]) {
        const read = () => settings.get_strv(key)[0] ?? '';
        const row = new Adw.EntryRow({title, text: read(), show_apply_button: true});
        row.connect('apply', () => {
            const [valid, code, mods] = Gtk.accelerator_parse(row.text);
            const name = valid ? Gtk.accelerator_name(code, mods) : '';
            if (!row.text)
                settings.set_strv(key, []);
            else if (valid && mods && Gtk.accelerator_valid(code, mods) &&
                !['<Super>n', '<Super>grave', '<Super>Above_Tab'].includes(name))
                settings.set_strv(key, [name]);
            row.text = read();
        });
        shortcuts.add(row);
    }
    const displays = new Adw.PreferencesGroup({title: 'Opening page',
        description: 'Automatic opens Work on the primary display and Widgets on the others.'});
    page.add(displays);
    const monitors = Gdk.Display.get_default().get_monitors();
    const values = ['', 'work', 'widgets'];
    const pages = settings.get_value('monitor-pages').deepUnpack();
    for (let i = 0; i < monitors.get_n_items(); i++) {
        const name = monitors.get_item(i).get_connector();
        if (name)
            combo(displays, name, ['Automatic', 'Work', 'Widgets'], values.indexOf(pages[name] ?? ''), j => {
                if (j)
                    pages[name] = values[j];
                else
                    delete pages[name];
                settings.set_value('monitor-pages', new GLib.Variant('a{ss}', pages));
            });
    }
}

function connection(window, settings, path) {
    const page = new Adw.PreferencesPage({title: 'Connections', icon_name: 'network-server-symbolic'});
    const group = new Adw.PreferencesGroup({title: 'Notes and boards'});
    const row = new Adw.ActionRow({title: 'Notes MCP',
        subtitle: 'Allow Claude Code and Codex sessions to read and update Markdown notes and cards.'});
    const connect = new Gtk.Button({label: 'Connect notes to Claude Code & Codex', valign: Gtk.Align.CENTER});
    window.add(page);
    page.add(group);
    group.add(row);
    row.add_suffix(connect);
    connect.connect('clicked', () => {
        const root = settings.get_string('notes-dir').replace(/^~(?=\/|$)/, GLib.get_home_dir());
        const server = path + '/notes-mcp';
        const dialog = new Adw.MessageDialog({transient_for: window, heading: 'Connect notes to both CLIs?',
            body: 'First create timestamped .dashboard-*.bak copies beside ~/.claude.json and ~/.codex/config.toml.\n\n' +
                'Register in Claude Code user scope with\nclaude mcp add --scope user notes -- /usr/bin/node ' +
                GLib.shell_quote(server) + ' ' + GLib.shell_quote(root) +
                '\n\nAppend to Codex config only if the table is absent\n[mcp_servers.notes]\ncommand = "/usr/bin/node"\nargs = ' +
                JSON.stringify([server, root])});
        dialog.add_response('cancel', 'Cancel');
        dialog.add_response('connect', 'Back up and connect');
        dialog.set_default_response('cancel');
        dialog.connect('response', (_, response) => {
            if (response !== 'connect') return;
            connect.sensitive = false;
            try {
                const proc = Gio.Subprocess.new(['/bin/sh', path + '/notes-mcp-connect.sh', root],
                    Gio.SubprocessFlags.STDERR_SILENCE | Gio.SubprocessFlags.STDOUT_SILENCE);
                proc.wait_check_async(null, (p, result) => {
                    try {
                        p.wait_check_finish(result);
                        row.subtitle = 'Connection configured. Existing Codex entries were preserved.';
                    } catch {
                        row.subtitle = 'Connection incomplete. Check both configurations and their backups.';
                    }
                    connect.sensitive = true;
                });
            } catch {
                connect.sensitive = true;
                row.subtitle = 'Unable to start registration.';
            }
        });
        dialog.present();
    });
}
