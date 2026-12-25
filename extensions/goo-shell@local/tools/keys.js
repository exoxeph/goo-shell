// The live value of every listed shortcut, for the shell and the settings window alike.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {SHORTCUTS} from '../actions.js';

const UUIDS = {'goo-shell': 'goo-shell@local', deskwidgets: 'deskwidgets@local', isle: 'isle@zickrian.github.io',
    codepulse: 'codepulse@local', islehome: 'islehome@local', parasite: 'parasite@local',
    goocat: 'goocat@local'};

/** A schema's settings, from the system or from the add-on's own folder. null when it isn't there. */
export function settingsFor(schemaId) {
    const system = Gio.SettingsSchemaSource.get_default();
    let schema = system.lookup(schemaId, true);
    const uuid = UUIDS[schemaId.replace('org.gnome.shell.extensions.', '')];
    if (!schema && uuid) {
        for (const data of [GLib.get_user_data_dir(), ...GLib.get_system_data_dirs()]) {
            const dir = GLib.build_filenamev([data, 'gnome-shell', 'extensions', uuid, 'schemas']);
            if (!GLib.file_test(`${dir}/gschemas.compiled`, GLib.FileTest.EXISTS))
                continue;
            schema = Gio.SettingsSchemaSource.new_from_directory(dir, system, false).lookup(schemaId, true);
            break;
        }
    }
    return schema ? new Gio.Settings({settings_schema: schema}) : null;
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
