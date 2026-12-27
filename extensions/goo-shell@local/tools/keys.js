// The live value of every listed shortcut, for the shell and the settings window alike.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {SHORTCUTS} from '../actions.js';

/** Where an add-on is installed, or null. */
export function folderOf(uuid) {
    for (const data of [GLib.get_user_data_dir(), ...GLib.get_system_data_dirs()]) {
        const path = `${data}/gnome-shell/extensions/${uuid}`;
        if (GLib.file_test(`${path}/metadata.json`, GLib.FileTest.EXISTS))
            return path;
    }
    return null;
}

/** An add-on's settings from its own folder; null when it has none, or a damaged one. */
export function settingsIn(path, schemaId) {
    if (!path || !GLib.file_test(`${path}/schemas/gschemas.compiled`, GLib.FileTest.EXISTS))
        return null;
    try {
        const schema = Gio.SettingsSchemaSource.new_from_directory(`${path}/schemas`,
            Gio.SettingsSchemaSource.get_default(), false).lookup(schemaId, true);
        return schema ? new Gio.Settings({settings_schema: schema}) : null;
    } catch (error) {
        console.warn(`${path}: settings unavailable: ${error.message}`);
        return null;
    }
}

/** A schema's settings, from the system or from the add-on's own folder. null when it isn't there. */
export function settingsFor(schemaId) {
    const schema = Gio.SettingsSchemaSource.get_default().lookup(schemaId, true);
    if (schema)
        return new Gio.Settings({settings_schema: schema});
    const [, name] = schemaId.match(/^org\.gnome\.shell\.extensions\.(.+)$/) ?? [];
    return name ? settingsIn(folderOf(name === 'isle' ? 'isle@zickrian.github.io' : `${name}@local`), schemaId) : null;
}

function read(settings, key) {
    const value = settings.get_value(key);
    return value.get_type_string() === 'as' ? value.deepUnpack() : [String(value.deepUnpack())].filter(Boolean);
}

/** [{group, title, keys, schema, key, command}] for every shortcut this computer has, plus your own ones. */
export function shortcuts() {
    const rows = [];
    for (const [group, title, schema, key, command] of SHORTCUTS) {
        const settings = settingsFor(schema);
        if (!settings?.settings_schema.has_key(key))
            continue;
        const row = {group, title, schema, key, command, keys: read(settings, key).filter(k => k !== 'disabled')};
        // GNOME's notification key opens a page of the island while Isle is there.
        const isle = key === 'toggle-message-tray' && settingsFor('org.gnome.shell.extensions.isle');
        if (isle) {
            const opens = isle.get_string('super-v');
            if (opens === 'none')
                continue;
            row.group = 'Island';
            row.title = opens === 'isle' ? 'Clipboard history' : 'Calendar and notifications';
        }
        rows.push(row);
    }
    const media = settingsFor('org.gnome.settings-daemon.plugins.media-keys');
    const custom = 'org.gnome.settings-daemon.plugins.media-keys.custom-keybinding';
    for (const path of media?.get_strv('custom-keybindings') ?? []) {
        const one = new Gio.Settings({schema_id: custom, path});
        rows.push({group: 'Your own', title: one.get_string('name'), keys: [one.get_string('binding')].filter(Boolean)});
    }
    return rows;
}
