// SPDX-License-Identifier: GPL-3.0-or-later
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import St from 'gi://St';

const flags = Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS;
const valid = /^[a-z][a-z0-9-]{0,47}$/;
export const widths = {small: 208, medium: 432, large: 432};

function read(file, limit) {
    const info = file.query_info('standard::type,standard::size', flags, null);
    if (info.get_file_type() !== Gio.FileType.REGULAR || info.get_size() > limit)
        throw Error('Expected a small regular file');
    return file.load_contents(null)[1];
}

export function describe(dir, builtin) {
    const raw = read(dir.get_child('widget.json'), 16384);
    const {api, id, name, icon, kind, sizes, settings = [], legacy} = JSON.parse(new TextDecoder().decode(raw));
    if (api !== 1 || id !== dir.get_basename() || !valid.test(id) ||
        typeof name !== 'string' || !name.trim() || name.length > 60 || typeof icon !== 'string' ||
        !/^[a-z0-9-]+$/.test(icon) || !['module', 'text'].includes(kind) ||
        !Array.isArray(sizes) || !sizes.length || sizes.length > 3 ||
        !sizes.every(s => typeof s === 'string' && Object.hasOwn(widths, s)) ||
        !Array.isArray(settings) || settings.length > 6 ||
        !settings.every(s => typeof s.key === 'string' && valid.test(s.key) &&
            ['boolean', 'string'].includes(s.type) && typeof s.default === s.type))
        throw Error('Invalid widget.json');
    const file = dir.get_child(kind === 'module' ? 'widget.js' : 'run');
    const hash = new GLib.Checksum(GLib.ChecksumType.SHA256);
    hash.update(raw);
    hash.update(read(file, 262144));
    return {id, name, icon, kind, sizes, settings, file, builtin, legacy: builtin && legacy,
        version: hash.get_string()};
}

export function discover(root, userRoot = null) {
    const entries = new Map();
    const user = userRoot ?? Gio.File.new_for_path(GLib.build_filenamev([GLib.get_user_data_dir(), 'goo-shell', 'widgets']));
    for (const dir of [root, user]) {
        let files;
        try {
            files = dir.enumerate_children('standard::name,standard::type', flags, null);
            for (let info; (info = files.next_file(null));) {
                const id = info.get_name();
                if (info.get_file_type() !== Gio.FileType.DIRECTORY || !valid.test(id) || entries.has(id))
                    continue;
                try {
                    entries.set(id, describe(dir.get_child(id), dir === root));
                } catch {
                    entries.set(id, {id, name: id, error: 'Check widget.json and the entry file.'});
                }
            }
        } catch (e) {
            if (!e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND))
                console.warn('Cannot read widget directory');
        } finally {
            files?.close(null);
        }
    }
    return entries;
}

// Built-ins carry their own line icons; other widgets name one from the icon theme.
export function iconFor(entry, size) {
    const own = entry.builtin && Gio.File.new_for_uri(import.meta.url).get_parent().get_parent()
        .resolve_relative_path('icons/widgets/' + entry.id + '-symbolic.svg');
    return new St.Icon({icon_size: size, ...(own && own.query_exists(null)
        ? {gicon: new Gio.FileIcon({file: own})} : {icon_name: entry.icon ?? 'dialog-warning-symbolic'})});
}
