import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {fileAt} from './store.js';

export function asyncCall(object, method, cancel, ...args) {
    return new Promise((resolve, reject) => {
        object[method + '_async'](...args, cancel, (source, result) => {
            try {
                resolve(source[method + '_finish'](result));
            } catch (e) {
                reject(e);
            }
        });
    });
}

export async function* children(dir, cancel) {
    const list = await asyncCall(dir, 'enumerate_children', cancel,
        'standard::name,standard::type', Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, GLib.PRIORITY_LOW);
    try {
        while (!cancel.is_cancelled()) {
            const batch = await asyncCall(list, 'next_files', cancel, 32, GLib.PRIORITY_LOW);
            if (!batch.length)
                break;
            yield* batch;
        }
    } finally {
        list.close(null);
    }
}

export async function search(root, query, cancel, found) {
    const dirs = [''];
    let count = 0;
    while (dirs.length && !cancel.is_cancelled()) {
        const prefix = dirs.shift();
        const folder = Gio.File.new_for_path(root + '/' + prefix);
        for await (const info of children(folder, cancel)) {
            const name = info.get_name();
            if (name.startsWith('.') || (!prefix && name === 'boards'))
                continue;
            const path = prefix + name;
            if (info.get_file_type() === Gio.FileType.DIRECTORY)
                dirs.push(path + '/');
            if (!path.endsWith('.md') || info.get_file_type() !== Gio.FileType.REGULAR)
                continue;
            if (++count > 500 || cancel.is_cancelled())
                return;
            try {
                const [, bytes] = await asyncCall(fileAt(root, path), 'load_contents', cancel);
                const text = new TextDecoder().decode(bytes);
                if (!cancel.is_cancelled() && (path + '\n' + text).toLowerCase().includes(query.toLowerCase()))
                    found(path);
            } catch {
                // An unreadable or concurrently removed file needn't stop the search.
            }
        }
    }
}
