// Renaming, and moving to the Trash. The only two things pods ever do to a file, and only when asked.
// Nothing here deletes, overwrites or copies: if the Trash refuses a file, it stays where it is.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {badName} from './store.js';

for (const name of ['set_display_name_async', 'trash_async', 'query_info_async', 'enumerate_children_async'])
    Gio._promisify(Gio.File.prototype, name);
Gio._promisify(Gio.FileEnumerator.prototype, 'next_files_async');

const file = uri => Gio.File.new_for_uri(uri);
const pause = ms => new Promise(done => GLib.timeout_add(0, ms, () => {
    done();
    return GLib.SOURCE_REMOVE;
}));

// Home, Desktop, Documents and the like: other programs look for them by name.
export function isSpecial(uri) {
    const paths = [GLib.get_home_dir()];
    for (let i = 0; i < GLib.UserDirectory.N_DIRECTORIES; i++)
        paths.push(GLib.get_user_special_dir(i));
    return paths.some(path => path && Gio.File.new_for_path(path).equal(file(uri)));
}

/** The name to edit: the one on disk. */
export async function nameOf(uri) {
    const info = await file(uri).query_info_async('standard::edit-name,standard::type',
        Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, GLib.PRIORITY_DEFAULT, null);
    return {name: info.get_edit_name(), directory: info.get_file_type() === Gio.FileType.DIRECTORY};
}

/** Returns the new address. GIO refuses a name that is already taken. */
export async function rename(uri, name) {
    const wrong = badName(name);
    if (wrong) throw Error(wrong);
    try {
        return (await file(uri).set_display_name_async(name, GLib.PRIORITY_DEFAULT, null)).get_uri();
    } catch (e) {
        if (e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.EXISTS))
            throw Error('Something here already has that name.');
        throw e;
    }
}

// What the Trash holds that came from this place, as addresses inside the Trash.
async function trashed(path) {
    const root = file('trash:///');
    // a Trash that does not answer must not hold up anything
    const cancel = new Gio.Cancellable();
    const timer = GLib.timeout_add(0, 3000, () => {
        cancel.cancel();
        return GLib.SOURCE_CONTINUE;
    });
    try {
        return await inTrash(root, path, cancel);
    } finally {
        GLib.Source.remove(timer);
    }
}

async function inTrash(root, path, cancel) {
    const list = await root.enumerate_children_async('standard::name,trash::orig-path',
        Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, GLib.PRIORITY_DEFAULT, cancel);
    const out = [];
    for (let batch; (batch = await list.next_files_async(128, GLib.PRIORITY_DEFAULT, cancel)).length;) {
        for (const info of batch) {
            if (info.get_attribute_byte_string('trash::orig-path') === path)
                out.push(root.get_child(info.get_name()).get_uri());
        }
    }
    list.close(null);
    return out;
}

/**
 * Moves it to the Trash, or throws and leaves it alone. Returns its address in the Trash,
 * or null when that cannot be told for certain (then there is no Undo, only the Trash itself).
 */
export async function trash(uri) {
    const path = file(uri).get_path();
    const before = path ? await trashed(path).catch(() => null) : null;
    await file(uri).trash_async(GLib.PRIORITY_DEFAULT, null);
    try {
        for (let i = 0; before && i < 8; i++) {
            const fresh = (await trashed(path)).filter(t => !before.includes(t));
            if (fresh.length) return fresh.length === 1 ? fresh[0] : null;
            await pause(150);
        }
    } catch { /* it is in the Trash all the same */ }
    return null;
}

/** Back from the Trash to where it was. Never over something that is there now. */
export function restore(from, uri) {
    try {
        file(from).move(file(uri), Gio.FileCopyFlags.NOFOLLOW_SYMLINKS |
            Gio.FileCopyFlags.ALL_METADATA | Gio.FileCopyFlags.NO_FALLBACK_FOR_MOVE, null, null);
    } catch (e) {
        if (e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.EXISTS))
            throw Error('Something else has that name now. The file is still in the Trash.');
        throw e;
    }
}
