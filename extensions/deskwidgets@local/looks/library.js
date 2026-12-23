// SPDX-License-Identifier: GPL-3.0-or-later
// The wallpapers the picker offers: the pictures in the chosen folders, each with a small preview and the colour it
// gives the desktop. Previews and colours are worked out once, off the main loop, and kept in ~/.cache/goo-looks.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GdkPixbuf from 'gi://GdkPixbuf';
import {expand} from '../notes/store.js';

Gio._promisify(Gio.File.prototype, 'enumerate_children_async');
Gio._promisify(Gio.FileEnumerator.prototype, 'next_files_async');
Gio._promisify(Gio.File.prototype, 'read_async');
Gio._promisify(Gio.File.prototype, 'query_info_async');
Gio._promisify(Gio.File.prototype, 'replace_contents_async');
Gio._promisify(GdkPixbuf.Pixbuf, 'new_from_stream_at_scale_async', 'new_from_stream_finish');

const PICTURE = /\.(jpe?g|png|webp|svg)$/i;
const THUMB = {width: 320, height: 200};
export const DEFAULT_ACCENT = '#8fd8f2';
const CACHE = GLib.build_filenamev([GLib.get_user_cache_dir(), 'goo-looks']);
const INDEX = GLib.build_filenamev([CACHE, 'index.json']);

const hex = rgb => '#' + rgb.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');

function hsl(h, s, l) {
    const k = n => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
    return [f(0) * 255, f(8) * 255, f(4) * 255];
}

/** The colour a picture gives the desktop: its strongest hue, made light enough to read on black. */
export function accentOf(pixbuf) {
    const pixels = pixbuf.get_pixels();
    const {width, height} = pixbuf;
    const stride = pixbuf.get_rowstride();
    const step = pixbuf.get_n_channels();
    const bins = new Array(24).fill(0);
    const sines = new Array(24).fill(0);
    const cosines = new Array(24).fill(0);
    let total = 0;
    for (let y = 0; y < height; y += 2) {
        for (let x = 0; x < width; x += 2) {
            const i = y * stride + x * step;
            const r = pixels[i] / 255, g = pixels[i + 1] / 255, b = pixels[i + 2] / 255;
            const max = Math.max(r, g, b), min = Math.min(r, g, b);
            const chroma = max - min;
            if (max < 0.18 || chroma < 0.08)
                continue;
            let h = max === r ? ((g - b) / chroma) % 6 : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
            h = (h * 60 + 360) % 360;
            // vivid, bright pixels count most: they are what the eye picks out
            const weight = (chroma / max) * max * chroma;
            const bin = Math.floor(h / 15) % 24;
            bins[bin] += weight;
            sines[bin] += Math.sin(h * Math.PI / 180) * weight;
            cosines[bin] += Math.cos(h * Math.PI / 180) * weight;
            total += weight;
        }
    }
    if (total < width * height * 0.002)
        return DEFAULT_ACCENT;
    // the strongest hue, smoothed with its neighbours so one noisy bin does not win
    let best = 0, score = -1;
    for (let i = 0; i < 24; i++) {
        const s = bins[i] + 0.5 * (bins[(i + 23) % 24] + bins[(i + 1) % 24]);
        if (s > score) {
            score = s;
            best = i;
        }
    }
    const hue = (Math.atan2(sines[best], cosines[best]) * 180 / Math.PI + 360) % 360;
    return hex(hsl(hue, 0.72, 0.74));
}

/** Pictures directly inside `folder` (a path, ~ allowed), newest first. Missing folders give nothing. */
async function pictures(folder, cancellable) {
    const dir = Gio.File.new_for_path(expand(folder));
    const found = [];
    try {
        const list = await dir.enumerate_children_async('standard::name,standard::type,time::modified',
            Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_LOW, cancellable);
        for (;;) {
            const infos = await list.next_files_async(64, GLib.PRIORITY_LOW, cancellable);
            if (!infos.length)
                break;
            for (const info of infos) {
                if (info.get_file_type() === Gio.FileType.REGULAR && PICTURE.test(info.get_name()))
                    found.push({path: dir.get_child(info.get_name()).get_path(), mtime: info.get_attribute_uint64('time::modified')});
            }
        }
        list.close(null);
    } catch (e) {
        if (!e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND) && !e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
            console.log('deskwidgets: wallpapers in ' + folder + ': ' + e.message);
    }
    return found.sort((a, b) => b.mtime - a.mtime);
}

export class Library {
    constructor() {
        this.index = {};
        try {
            this.index = JSON.parse(new TextDecoder().decode(GLib.file_get_contents(INDEX)[1]));
        } catch {
            // nothing cached yet
        }
        this._saving = 0;
    }

    /** [{path, folder}] for every picture in `folders`, plus `current` first and the pictures in `used` (wallpapers
     * chosen before, wherever they live) that still exist. */
    async list(folders, current, cancellable, used = []) {
        const seen = new Set();
        const out = [];
        for (const folder of folders) {
            for (const each of await pictures(folder, cancellable)) {
                if (!seen.has(each.path)) {
                    seen.add(each.path);
                    out.push({...each, folder});
                }
            }
        }
        for (const path of used) {
            if (path && !seen.has(path) && GLib.file_test(path, GLib.FileTest.EXISTS)) {
                seen.add(path);
                out.push({path, folder: null, mtime: 0});
            }
        }
        // photos before drawn (SVG) ones, which are mostly plain colours; the wallpaper on screen first of all
        const drawn = each => /\.svg$/i.test(each.path) ? 1 : 0;
        const sorted = out.map((each, i) => [each, i]).sort(([a, i], [b, j]) => drawn(a) - drawn(b) || i - j)
            .map(([each]) => each);
        const at = sorted.findIndex(each => each.path === current);
        if (at > 0)
            sorted.unshift(...sorted.splice(at, 1));
        else if (at < 0 && current && GLib.file_test(current, GLib.FileTest.EXISTS))
            sorted.unshift({path: current, folder: null, mtime: 0});
        return sorted;
    }

    /** {thumb, accent} for one picture: from the cache, or made now (async). */
    async look(path, cancellable) {
        let mtime = 0;
        try {
            const info = await Gio.File.new_for_path(path).query_info_async('time::modified',
                Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_LOW, cancellable);
            mtime = info.get_attribute_uint64('time::modified');
        } catch {
            return null;
        }
        const known = this.index[path];
        if (known && known.mtime === mtime && GLib.file_test(known.thumb, GLib.FileTest.EXISTS))
            return known;
        const stream = await Gio.File.new_for_path(path).read_async(GLib.PRIORITY_LOW, cancellable);
        let pixbuf;
        try {
            pixbuf = await GdkPixbuf.Pixbuf.new_from_stream_at_scale_async(stream, THUMB.width * 2, THUMB.height * 2, true, cancellable);
        } finally {
            stream.close(null);
        }
        // crop to the card's shape, so the preview fills it the way the wallpaper fills the screen
        const scale = Math.max(THUMB.width / pixbuf.width, THUMB.height / pixbuf.height);
        const card = GdkPixbuf.Pixbuf.new(GdkPixbuf.Colorspace.RGB, false, 8, THUMB.width, THUMB.height);
        pixbuf.composite(card, 0, 0, THUMB.width, THUMB.height,
            (THUMB.width - pixbuf.width * scale) / 2, (THUMB.height - pixbuf.height * scale) / 2,
            scale, scale, GdkPixbuf.InterpType.BILINEAR, 255);
        GLib.mkdir_with_parents(CACHE, 0o700);
        const thumb = GLib.build_filenamev([CACHE, GLib.compute_checksum_for_string(GLib.ChecksumType.SHA1, path, -1) + '.jpg']);
        const [, bytes] = card.save_to_bufferv('jpeg', ['quality'], ['86']);
        await Gio.File.new_for_path(thumb).replace_contents_async(bytes, null, false,
            Gio.FileCreateFlags.REPLACE_DESTINATION, cancellable);
        const entry = {mtime, thumb, accent: accentOf(card)};
        this.index[path] = entry;
        this._save();
        return entry;
    }

    _save() {
        if (this._saving)
            return;
        this._saving = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, 2, () => {
            this._saving = 0;
            try {
                GLib.mkdir_with_parents(CACHE, 0o700);
                GLib.file_set_contents(INDEX, JSON.stringify(this.index));
            } catch (e) {
                console.log('deskwidgets: wallpaper cache: ' + e.message);
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    destroy() {
        if (this._saving) {
            GLib.Source.remove(this._saving);
            this._saving = 0;
            try {
                GLib.file_set_contents(INDEX, JSON.stringify(this.index));
            } catch {
                // the cache is only a speed-up
            }
        }
    }
}
