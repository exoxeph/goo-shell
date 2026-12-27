// SPDX-License-Identifier: GPL-3.0-or-later
// A preview-sized copy of the wallpaper. Styling the gallery with the full picture made Shell decode it on every
// click, which froze the screen for a quarter of a second.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {cachePath, jpeg, load} from '../looks/picture.js';

const made = new Map();

export function smallWallpaper(path) {
    if (!path)
        return Promise.resolve(null);
    if (!made.has(path))
        made.set(path, make(path).catch(() => (made.delete(path), null)));
    return made.get(path);
}

async function make(path) {
    const out = cachePath(path, 'gallery-');
    GLib.file_set_contents(out, jpeg(await load(Gio.File.new_for_path(path), 1200, -1, null), '86'));
    return out;
}
