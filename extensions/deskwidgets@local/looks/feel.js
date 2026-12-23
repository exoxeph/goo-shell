// SPDX-License-Identifier: GPL-3.0-or-later
// The "feel": one accent colour handed to every part that shows one. Modern Clock's clock, Open Bar's highlights and
// our lock screen (which reads ~/.config/goo-accent each time it is shown). Parts that are not installed are skipped.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export const ACCENT_FILE = GLib.build_filenamev([GLib.get_user_config_dir(), 'goo-accent']);
export const PRESETS = ['#8fd8f2', '#b89cf2', '#f2a65a', '#5ad1c4', '#ff8a65', '#c5e17a', '#f28fb5'];

export const rgb = color => [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
export const valid = color => /^#[0-9a-f]{6}$/i.test(color ?? '');

/** Another extension's settings, or null when it is not installed. */
function settingsOf(uuid, id) {
    const extension = Main.extensionManager.lookup(uuid);
    const dir = extension?.dir?.get_child('schemas');
    if (!dir?.query_exists(null))
        return null;
    try {
        const source = Gio.SettingsSchemaSource.new_from_directory(dir.get_path(),
            Gio.SettingsSchemaSource.get_default(), false);
        const schema = source.lookup(id, false);
        return schema ? new Gio.Settings({settings_schema: schema}) : null;
    } catch (e) {
        console.log('deskwidgets: ' + uuid + ' settings: ' + e.message);
        return null;
    }
}

function set(settings, key, value) {
    if (settings?.settings_schema.has_key(key) && !settings.get_value(key).equal(value))
        settings.set_value(key, value);
}

/** Gives every part the accent `color` (#rrggbb). */
export function applyFeel(color) {
    if (!valid(color))
        return;
    const [r, g, b] = rgb(color);
    const clock = settingsOf('modernclock@gnome-port', 'org.gnome.shell.extensions.modernclock');
    const css = new GLib.Variant('s', `rgba(${r},${g},${b},1)`);
    for (const key of ['date-color', 'time-color', 'weekday-color'])
        set(clock, key, css);
    const bar = settingsOf('openbar@neuromorph', 'org.gnome.shell.extensions.openbar');
    const unit = new GLib.Variant('as', [r, g, b].map(v => String(Math.round(v / 255 * 1000) / 1000)));
    for (const key of ['hcolor', 'mhcolor'])
        set(bar, key, unit);
    try {
        GLib.file_set_contents(ACCENT_FILE, color + '\n');
    } catch (e) {
        console.log('deskwidgets: ' + e.message);
    }
}
