// SPDX-License-Identifier: GPL-3.0-or-later
// A preview-sized copy of the wallpaper. Styling the gallery with the full picture made Shell decode it on every
// click, which froze the screen for a quarter of a second.
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const made = new Map();

export function smallWallpaper(path) {
    if (!path)
        return Promise.resolve(null);
    if (!made.has(path))
        made.set(path, make(path).catch(() => (made.delete(path), null)));
    return made.get(path);
}

async function make(path) {
    const dir = GLib.build_filenamev([GLib.get_user_cache_dir(), 'goo-looks']);
    GLib.mkdir_with_parents(dir, 0o700);
    const out = GLib.build_filenamev([dir, 'gallery-' + GLib.compute_checksum_for_string(GLib.ChecksumType.SHA1, path, -1) + '.jpg']);
    const stream = await new Promise((resolve, reject) => Gio.File.new_for_path(path).read_async(GLib.PRIORITY_LOW, null,
        (file, result) => { try { resolve(file.read_finish(result)); } catch (e) { reject(e); } }));
    const pixbuf = await new Promise((resolve, reject) => GdkPixbuf.Pixbuf.new_from_stream_at_scale_async(stream, 1200, -1, true, null,
        (_, result) => { try { resolve(GdkPixbuf.Pixbuf.new_from_stream_finish(result)); } catch (e) { reject(e); } }));
    stream.close(null);
    const [, bytes] = pixbuf.save_to_bufferv('jpeg', ['quality'], ['86']);
    GLib.file_set_contents(out, bytes);
    return out;
}
