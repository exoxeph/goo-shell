// SPDX-License-Identifier: GPL-3.0-or-later
// Smoke's glass: the wallpaper blurred and tinted once, small, and every card shows its own piece of it. A real blur behind
// each card would be drawn again all the time.
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {cachePath, jpeg, load} from './picture.js';
import {channels, dense} from './tokens.js';

const {BILINEAR} = GdkPixbuf.InterpType;
// as small as this the picture is a blur of its own; made larger in steps it is a smooth one
const SMALL = 60, STEPS = 3;

/** The brightest of `pixbuf`, as a colour. */
function brightest(pixbuf) {
    const pixels = pixbuf.get_pixels(), stride = pixbuf.get_rowstride(), step = pixbuf.get_n_channels();
    let best = [0, 0, 0], most = -1;
    for (let y = 0; y < pixbuf.height; y++) {
        for (let i = y * stride, end = i + pixbuf.width * step; i < end; i += step) {
            const light = pixels[i] * 0.21 + pixels[i + 1] * 0.72 + pixels[i + 2] * 0.07;
            if (light > most)
                [most, best] = [light, [pixels[i], pixels[i + 1], pixels[i + 2]]];
        }
    }
    return `rgb(${best})`;
}

async function bake(path, {width, height}, colors, target, cancellable) {
    const [, w, h] = GdkPixbuf.Pixbuf.get_file_info(path);
    if (!w || !h)
        throw Error('not a picture');
    const high = Math.round(SMALL * height / width), cover = Math.max(SMALL / w, high / h);
    const [wide, tall] = [Math.max(SMALL, Math.round(w * cover)), Math.max(high, Math.round(h * cover))];
    const whole = await load(Gio.File.new_for_path(path), wide, tall, cancellable, {keep: false});
    let picture = whole.new_subpixbuf((wide - SMALL) >> 1, (tall - high) >> 1, SMALL, high).copy();
    picture.saturate_and_pixelate(picture, 1.3, false);
    const [r, g, b, a] = channels(dense(colors, brightest(picture))).map(v => Math.round(v * 255));
    for (let i = 0; i < STEPS; i++)
        picture = picture.scale_simple(picture.width * 2, picture.height * 2, BILINEAR);
    const tint = GdkPixbuf.Pixbuf.new(GdkPixbuf.Colorspace.RGB, true, 8, picture.width, picture.height);
    tint.fill((r << 24 | g << 16 | b << 8 | a) >>> 0);
    tint.composite(picture, 0, 0, picture.width, picture.height, 0, 0, 1, 1, BILINEAR, 255);
    await Gio.File.new_for_path(target).replace_contents_async(jpeg(picture, '96'), null, false,
        Gio.FileCreateFlags.REPLACE_DESTINATION, cancellable);
}

export class Glass {
    /** Called when there is another picture, or none any more. */
    changed = null;
    _file = null;
    _small = null;

    constructor(looks) {
        this._looks = looks;
        // also a wallpaper that changes nothing else is another picture
        looks.dress.settled = () => this._look();
        this._monitors = Main.layoutManager.connect('monitors-changed', () => this._look());
    }

    /** The style of what shows the picture's piece at (x, y) on the stage; null when there is none. */
    piece(x, y) {
        const monitor = Main.layoutManager.primaryMonitor;
        if (!this._file || !monitor)
            return null;
        const s = St.ThemeContext.get_for_stage(global.stage).scale_factor, px = v => `${Math.round(v / s)}px`;
        return `background-image: url("file://${this._file}"); background-size: ${px(monitor.width)} ${px(monitor.height)}; background-position: ${px(monitor.x - x)} ${px(monitor.y - y)};`;
    }

    /** Whether the wallpaper is bright at this place on the stage; null when not known. */
    bright(x, y, width, height) {
        const monitor = Main.layoutManager.primaryMonitor, small = this._small;
        if (!small || !monitor)
            return null;
        const pixels = small.get_pixels(), stride = small.get_rowstride(), step = small.get_n_channels();
        const at = (v, all, many) => Math.min(many, Math.max(0, Math.round(v / all * many)));
        const [left, right] = [x - monitor.x, x - monitor.x + width].map(v => at(v, monitor.width, small.width));
        const [top, low] = [y - monitor.y, y - monitor.y + height].map(v => at(v, monitor.height, small.height));
        let sum = 0, count = 0;
        for (let row = top; row < low; row++) {
            for (let i = row * stride + left * step; i < row * stride + right * step; i += step, count++)
                sum += pixels[i] * 0.21 + pixels[i + 1] * 0.72 + pixels[i + 2] * 0.07;
        }
        return count ? sum / count > 140 : null;
    }

    async _look() {
        const {skin, accent, light, colors} = this._looks.dress.now ?? {}, path = this._looks.current, monitor = Main.layoutManager.primaryMonitor;
        const asked = JSON.stringify([skin, accent, light, path, monitor?.width, monitor?.height]);
        if (asked === this._asked)
            return;
        this._asked = asked;
        this._cancel?.cancel();
        const cancel = this._cancel = new Gio.Cancellable();
        let file = null, small = null;
        // shown any other way than filling the screen, a piece of it would be another than the one behind the card
        if (skin === 'smoke' && path && monitor && this._looks.background.get_string('picture-options') === 'zoom') {
            const target = cachePath([path, monitor.width, monitor.height, accent, light].join(':'), 'smoke-');
            try {
                if (!GLib.file_test(target, GLib.FileTest.EXISTS))
                    await bake(path, monitor, colors, target, cancel);
                const thumb = (await this._looks.look(path))?.thumb;
                small = thumb ? await load(Gio.File.new_for_path(thumb), SMALL, SMALL, cancel) : null;
                file = target;
            } catch (e) {
                if (!cancel.is_cancelled())
                    console.log('deskwidgets: no glass: ' + e.message);
            }
        }
        if (cancel.is_cancelled() || file === this._file)
            return;
        [this._file, this._small] = [file, small];
        this._looks.dress.put({glass: file});
        this.changed?.();
    }

    destroy() {
        this._cancel?.cancel();
        this._looks.dress.settled = null;
        Main.layoutManager.disconnect(this._monitors);
        this.changed = null;
    }
}
