// SPDX-License-Identifier: GPL-3.0-or-later
// Pictures read away from the main loop, and the folder their small copies are kept in.
import GdkPixbuf from 'gi://GdkPixbuf';
import GLib from 'gi://GLib';
import {asyncCall} from '../notes/search.js';

export const CACHE = GLib.build_filenamev([GLib.get_user_cache_dir(), 'goo-looks']);

/** Where the copy made for `key` (a path, and a size if there are several) goes. */
export function cachePath(key, before = '') {
    GLib.mkdir_with_parents(CACHE, 0o700);
    return GLib.build_filenamev([CACHE, before + GLib.compute_checksum_for_string(GLib.ChecksumType.SHA1, key, -1) + '.jpg']);
}

/** The picture in `file` at `width` x `height` (-1: as its shape gives); `keep`: fitted inside them, its shape kept. */
export async function load(file, width, height, cancellable, {keep = true, priority = GLib.PRIORITY_LOW} = {}) {
    const stream = await asyncCall(file, 'read', cancellable, priority);
    try {
        return await new Promise((resolve, reject) => GdkPixbuf.Pixbuf.new_from_stream_at_scale_async(
            stream, width, height, keep, cancellable, (_, result) => {
                try {
                    resolve(GdkPixbuf.Pixbuf.new_from_stream_finish(result));
                } catch (e) {
                    reject(e);
                }
            }));
    } finally {
        stream.close(null);
    }
}

export const jpeg = (pixbuf, quality) => pixbuf.save_to_bufferv('jpeg', ['quality'], [quality])[1];
