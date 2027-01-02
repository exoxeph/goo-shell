// Saving the setup to one file, loading one, and undoing that. What may be in a file is decided in
// share.js; this only reads and writes this computer's settings.
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {ADDONS, BARS, FORMAT, SETTINGS, clean, cleanPositions, cleanWidgets, mergeWidgets} from '../share.js';
import {settingsFor} from '../tools/keys.js';
import {ORIGINAL, SKINS, chosen} from '../tools/skins.js';
import {readText} from '../tools/text.js';

const DESK = 'deskwidgets@local';
const BAR = 'barstyles@local';
const schemaOf = name => settingsFor(`org.gnome.shell.extensions.${name}`);
const barFile = () => `${GLib.get_user_config_dir()}/barstyle`;
const dataDir = () => `${GLib.get_user_data_dir()}/goo-shell`;
export const backupPath = () => `${dataDir()}/before-load.json`;
const write = (path, data) => Gio.File.new_for_path(path).replace_contents(data, null, false,
    Gio.FileCreateFlags.PRIVATE | Gio.FileCreateFlags.REPLACE_DESTINATION, null);
const json = (text, fallback) => {
    try {
        const value = JSON.parse(text);
        return value && typeof value === 'object' ? value : fallback;
    } catch {
        return fallback;
    }
};

const background = () => new Gio.Settings({schema_id: 'org.gnome.desktop.background'});
function wallpaperPath() {
    const look = background();
    const uri = look.get_string('picture-uri-dark') || look.get_string('picture-uri');
    return uri ? Gio.File.new_for_uri(uri).get_path() : null;
}

// Drawn again as a plain picture: a photo's own notes (where it was taken) and its name stay behind.
function wallpaperData() {
    const path = wallpaperPath();
    if (!path)
        return null;
    const picture = GdkPixbuf.Pixbuf.new_from_file_at_scale(path, 3840, 3840, true).apply_embedded_orientation();
    const [, bytes] = picture.save_to_bufferv('jpeg', ['quality'], ['92']);
    return {type: 'jpg', data: GLib.base64_encode(bytes)};
}

/** The file's contents for this computer. `states` is {uuid: switched on}, for the add-ons installed. */
export function collect(states, withWallpaper = false) {
    const settings = {};
    for (const [name, allowed] of Object.entries(SETTINGS)) {
        const source = schemaOf(name);
        for (const key of Object.keys(allowed)) {
            if (source?.settings_schema.has_key(key))
                (settings[name] ??= {})[key] = source.get_value(key).deepUnpack();
        }
    }
    const desk = schemaOf('deskwidgets');
    const looks = json(desk?.get_string('wallpaper-looks') ?? '', {});
    const raw = {
        format: FORMAT, version: 1, addons: states, settings,
        widgets: cleanWidgets(json(desk?.get_string('widget-state') ?? '', {}).items),
        positions: cleanPositions(json(desk?.get_string('positions') ?? '', {})),
        bar: readText(barFile())?.trim(),
        colour: desk ? looks[wallpaperPath()]?.feel ?? 'auto' : null,
        look: desk?.settings_schema.has_key('widgets-skin') ? chosen(looks[wallpaperPath()] ?? {}) : null,
        wallpaper: withWallpaper ? wallpaperData() : null,
    };
    // through the same check as a file from someone else: nothing else can slip in
    const checked = clean(JSON.stringify(raw));
    return {format: FORMAT, version: 1, ...Object.fromEntries(Object.entries(checked).filter(([, v]) => v !== null))};
}

/** What loading `file` (already through clean()) would change here: [{text, part, apply}]. */
export function changes(file, states, setAddon, names) {
    const list = [];
    for (const [uuid, on] of Object.entries(file.addons)) {
        if (uuid in states && states[uuid] !== on && ADDONS.includes(uuid))
            list.push({text: `Switch ${on ? 'on' : 'off'} ${names[uuid] ?? uuid}`, addon: uuid, on, apply: () => setAddon(uuid, on)});
    }
    for (const [name, values] of Object.entries(file.settings)) {
        const source = schemaOf(name);
        for (const [key, value] of Object.entries(values)) {
            if (!source?.settings_schema.has_key(key))
                continue;
            const type = source.settings_schema.get_key(key).get_value_type().dup_string();
            let variant;
            try {
                variant = new GLib.Variant(type, value);
            } catch {
                continue;
            }
            if (!source.settings_schema.get_key(key).range_check(variant) || source.get_value(key).equal(variant))
                continue;
            list.push({text: `${key.replaceAll('-', ' ')} (${name}) → ${Array.isArray(value) ? value.join(', ') || 'none' : value}`,
                schema: name, key, apply: () => source.set_value(key, variant)});
        }
    }
    const desk = schemaOf('deskwidgets');
    const state = json(desk?.get_string('widget-state') ?? '', {});
    const mine = Array.isArray(state.items) ? state.items : [];
    if (desk && file.widgets && JSON.stringify(cleanWidgets(mine)) !== JSON.stringify(file.widgets)) {
        // your own widgets (not part of Goo Shell) and everything you approved stay as they are
        const own = mine.filter(w => !cleanWidgets([w]).length);
        list.push({text: `Desktop widgets: ${file.widgets.map(w => w.type).join(', ') || 'none'}`, schema: 'deskwidgets',
            key: 'widget-state', restart: DESK, apply: () => desk.set_string('widget-state', JSON.stringify(
                {approvals: state.approvals ?? {}, items: [...mergeWidgets(mine.filter(w => !own.includes(w)), file.widgets), ...own]}))});
    }
    // where they sit belongs to a look: a file from before there were any has Original's
    const dressed = desk?.settings_schema.has_key('widgets-skin');
    const skin = file.look?.skin ?? ORIGINAL, worn = dressed ? desk.get_string('widgets-skin') : skin;
    const here = json(desk?.get_string('positions') ?? '', {}), away = dressed ? json(desk.get_string('widgets-places'), {}) : {};
    const places = skin === worn ? here : away[skin] ?? {};
    if (desk && file.positions && Object.entries(file.positions).some(([k, v]) => places[k]?.x !== v.x || places[k]?.y !== v.y)) {
        list.push({text: 'Where the widgets sit (moved back on screen if yours is smaller)', schema: 'deskwidgets',
            key: 'positions', also: skin === worn ? [] : ['widgets-skin', 'widgets-places'], restart: DESK, apply: () => {
                desk.set_string('positions', JSON.stringify({...places, ...file.positions}));
                if (skin === worn)
                    return;
                const {[skin]: _, ...others} = away;
                desk.set_string('widgets-skin', skin);
                desk.set_string('widgets-places', JSON.stringify({...others, [worn]: here}));
            }});
    }
    if (file.bar && BARS.includes(file.bar) && readText(barFile())?.trim() !== file.bar) {
        list.push({text: `Top bar shape: ${file.bar}`, bar: true, restart: BAR,
            apply: () => write(barFile(), new TextEncoder().encode(`${file.bar}\n`))});
    }
    let picture = wallpaperPath();
    if (file.wallpaper) {
        const bytes = GLib.base64_decode(file.wallpaper.data);
        const folder = `${GLib.get_user_data_dir()}/backgrounds`;
        picture = `${folder}/goo-shared-${GLib.compute_checksum_for_data(GLib.ChecksumType.SHA256, bytes).slice(0, 12)}.${file.wallpaper.type}`;
        if (picture !== wallpaperPath()) {
            list.push({text: 'Change the wallpaper to the one in the file', wallpaper: true, apply: () => {
                GLib.mkdir_with_parents(folder, 0o700);
                write(picture, bytes);
                const uri = Gio.File.new_for_path(picture).get_uri();
                const look = background();
                look.set_string('picture-uri', uri);
                look.set_string('picture-uri-dark', uri);
            }});
        }
    }
    // Widgets from the file belong to the wallpaper from the file, not to the one being left.
    const widgetKeys = ['widget-state', 'positions', 'wifi-enabled', 'updates-enabled'];
    if (desk?.settings_schema.has_key('widgets-owner') && desk.get_string('widgets-owner') !== '*' &&
        list.some(c => c.wallpaper) && list.some(c => c.key && widgetKeys.includes(c.key))) {
        list.push({text: 'Keep these widgets with that wallpaper', schema: 'deskwidgets', key: 'widgets-owner',
            restart: DESK, apply: () => desk.set_string('widgets-owner', picture)});
    }
    const looks = json(desk?.get_string('wallpaper-looks') ?? '', {});
    if (desk && file.colour && picture && (looks[picture]?.feel ?? 'auto') !== file.colour) {
        list.push({text: `Accent colour: ${file.colour === 'auto' ? 'from the wallpaper' : file.colour}`,
            schema: 'deskwidgets', key: 'wallpaper-looks', apply: () => {
                const now = json(desk.get_string('wallpaper-looks'), {});
                now[picture] = {...now[picture], feel: file.colour};
                desk.set_string('wallpaper-looks', JSON.stringify(now));
            }});
    }
    const own = chosen(looks[picture] ?? {});
    if (dressed && file.look && picture && Object.entries(file.look).some(([key, value]) => own[key] !== value)) {
        list.push({text: `Look of the desktop: ${SKINS.find(([id]) => id === (file.look.skin ?? own.skin))[1]}`,
            schema: 'deskwidgets', key: 'wallpaper-looks', apply: () => {
                const now = json(desk.get_string('wallpaper-looks'), {});
                now[picture] = {...now[picture], ...file.look};
                desk.set_string('wallpaper-looks', JSON.stringify(now));
            }});
    }
    return list;
}

// A part that keeps its settings in memory is stopped while they are written, and started again.
async function around(restarts, states, setAddon, work) {
    const running = [...new Set(restarts)].filter(uuid => states[uuid]);
    try {
        for (const uuid of running)
            await setAddon(uuid, false);
        await work();
    } finally {
        Gio.Settings.sync();
        for (const uuid of running)
            await setAddon(uuid, true);
    }
}

/** Applies a list from changes(), after writing down what each one replaces. */
export async function apply(list, states, setAddon) {
    const backup = {keys: [], addons: {}, restarts: []};
    for (const change of list) {
        if (change.addon) {
            backup.addons[change.addon] = states[change.addon];
        } else if (change.schema) {
            for (const key of [change.key, ...change.also ?? []])
                backup.keys.push([change.schema, key, schemaOf(change.schema).get_user_value(key)?.print(true) ?? null]);
        } else if (change.bar) {
            backup.bar = readText(barFile());
        } else if (change.wallpaper) {
            const look = background();
            backup.background = [look.get_string('picture-uri'), look.get_string('picture-uri-dark')];
        }
        if (change.restart)
            backup.restarts.push(change.restart);
    }
    GLib.mkdir_with_parents(dataDir(), 0o700);
    write(backupPath(), new TextEncoder().encode(JSON.stringify(backup)));
    await around(backup.restarts, states, setAddon, async () => {
        for (const change of list.filter(c => !c.addon))
            change.apply();
    });
    for (const change of list.filter(c => c.addon))
        await change.apply();
}

export const canUndo = () => GLib.file_test(backupPath(), GLib.FileTest.EXISTS);

/** Puts back what the last load replaced. */
export async function undo(states, setAddon) {
    const backup = json(readText(backupPath()) ?? '', null);
    if (!backup)
        throw Error('There is nothing to undo');
    for (const [uuid, on] of Object.entries(backup.addons ?? {})) {
        if (ADDONS.includes(uuid)) {
            await setAddon(uuid, on);
            states[uuid] = on;
        }
    }
    await around(backup.restarts ?? [], states, setAddon, async () => {
        for (const [name, key, value] of backup.keys ?? []) {
            const source = schemaOf(name);
            if (value === null)
                source?.reset(key);
            else
                source?.set_value(key, GLib.Variant.parse(null, value, null, null));
        }
        if ('bar' in backup) {
            if (backup.bar === null)
                GLib.unlink(barFile());
            else
                write(barFile(), new TextEncoder().encode(backup.bar));
        }
        if (backup.background) {
            const look = background();
            look.set_string('picture-uri', backup.background[0]);
            look.set_string('picture-uri-dark', backup.background[1]);
        }
    });
    GLib.unlink(backupPath());
}
