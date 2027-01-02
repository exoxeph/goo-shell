import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

export const ISLE = 'isle@zickrian.github.io';
const backup = GLib.build_filenamev([GLib.get_user_config_dir(), 'barstyle-bezel.json']);

// Isle only moves the shoulders down for a fully black bar. Inside the bar the
// closed island would disappear into it. Leave depth and the user's gap alone.
const wanted = {
    'top-bar-color': true,
    'top-bar-opacity': 100,
    'top-bar-style': 'black',
    'top-bar-black-with-windows': true,
    'island-in-top-bar': false,
    'island-theme': 'black',
};

// Use a separate settings object so delay() never affects Isle. This also
// works before Isle has started, when recovering after a shell restart.
function settings() {
    const dir = GLib.build_filenamev([GLib.get_user_data_dir(), 'gnome-shell', 'extensions', ISLE, 'schemas']);
    const source = Gio.SettingsSchemaSource.new_from_directory(dir, Gio.SettingsSchemaSource.get_default(), false);
    const schema = source.lookup('org.gnome.shell.extensions.isle', false);
    for (const [key, value] of Object.entries(wanted)) {
        const type = {boolean: 'b', number: 'i', string: 's'}[typeof value];
        if (!schema?.has_key(key) || schema.get_key(key).get_value_type().dup_string() !== type ||
            !schema.get_key(key).range_check(new GLib.Variant(type, value)))
            throw new Error(`Unsupported Isle setting ${key}`);
    }
    if (!schema.has_key('island-shape') || schema.get_key('island-shape').get_value_type().dup_string() !== 's')
        throw new Error('Missing Isle shape setting');
    return new Gio.Settings({settings_schema: schema});
}

function write(prefs, values) {
    prefs.delay();
    for (const key of Object.keys(wanted)) {
        const value = values[key];
        if (value !== null && typeof value !== typeof wanted[key])
            throw new Error(`Invalid saved value for ${key}`);
        if ((prefs.get_user_value(key)?.unpack() ?? null) === value)
            continue;
        if (!prefs.is_writable(key))
            throw new Error(`Isle setting ${key} is locked`);
        if (value === null)
            prefs.reset(key);
        else if (!prefs.set_value(key, new GLib.Variant(prefs.get_value(key).get_type_string(), value)))
            throw new Error(`Cannot set ${key}`);
    }
    prefs.apply();
    Gio.Settings.sync();
}

export function enter() {
    const prefs = settings();
    if (prefs.get_string('island-shape') !== 'notch')
        throw new Error('Bezel needs Isle’s notch shape');
    // after a lock, or a shell that went down, they are still ours: what was there before has been kept
    if (!GLib.file_test(backup, GLib.FileTest.EXISTS)) {
        const saved = Object.fromEntries(Object.keys(wanted).map(key => [key, prefs.get_user_value(key)?.unpack() ?? null]));
        GLib.file_set_contents(backup, JSON.stringify(saved));
    }
    write(prefs, wanted);
}

export function restore() {
    if (!GLib.file_test(backup, GLib.FileTest.EXISTS))
        return;
    const saved = JSON.parse(new TextDecoder().decode(GLib.file_get_contents(backup)[1]));
    const prefs = settings();
    // The first version of the backup left this switch alone.
    if (!Object.hasOwn(saved, 'top-bar-black-with-windows'))
        saved['top-bar-black-with-windows'] = prefs.get_user_value('top-bar-black-with-windows')?.unpack() ?? null;
    write(prefs, saved);
    if (GLib.unlink(backup) !== 0)
        throw new Error('Cannot remove restored Isle settings');
}
