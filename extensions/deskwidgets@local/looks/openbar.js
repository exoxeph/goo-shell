// SPDX-License-Identifier: GPL-3.0-or-later
// Open Bar works out a palette from every new wallpaper while the whole desktop waits: a million pixels, 0.5 to 2.5 s.
// This gives it the same picture small, loaded in the background. Its files are not touched, and if it ever changes
// shape it is left alone.
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Signals} from '../signals.js';

const UUID = 'openbar@neuromorph';
const WIDTH = 120;

function small(uri, cancel) {
    return new Promise((resolve, reject) => {
        Gio.File.new_for_uri(uri).read_async(0, cancel, (file, opened) => {
            try {
                const stream = file.read_finish(opened);
                GdkPixbuf.Pixbuf.new_from_stream_at_scale_async(stream, WIDTH, -1, true, cancel, (_, done) => {
                    try {
                        resolve(GdkPixbuf.Pixbuf.new_from_stream_finish(done));
                    } catch (e) {
                        reject(e);
                    }
                });
            } catch (e) {
                reject(e);
            }
        });
    });
}

// Open Bar's own rules: 12 colours, most used first; see-through, pure white and pure black pixels do not count.
export function palette(picture, quantize) {
    const pixels = picture.get_pixels(), step = picture.n_channels, row = picture.rowstride;
    const colours = [];
    for (let y = 0; y < picture.height; y++) {
        for (let x = 0; x < picture.width; x++) {
            const i = y * row + x * step;
            const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
            if ((step < 4 || pixels[i + 3] >= 125) && !(r > 250 && g > 250 && b > 250) && !(r < 5 && g < 5 && b < 5))
                colours.push([r, g, b]);
        }
    }
    const map = colours.length ? quantize(colours, 12) : null;
    if (!map)
        return [null, null];
    const counts = map.colorCounts();
    const found = map.palette().map((colour, i) => [colour, counts[i]]).sort((a, b) => b[1] - a[1]);
    return [found.map(f => f[0]), found.map(f => f[1])];
}

export class OpenBarPalette {
    constructor() {
        this._signals = new Signals();
        this._signals.on(Main.extensionManager, 'extension-state-changed', (_, extension) => {
            if (extension.uuid === UUID)
                this._attach();
        });
        this._attach();
    }

    _attach() {
        const bar = Main.extensionManager.lookup(UUID)?.stateObj;
        if (!bar || bar === this._bar)
            return;
        this._release();
        if (['backgroundPalette', 'getPaletteFromImage', 'updatePanelStyle'].some(name => typeof bar[name] !== 'function') ||
            !bar._settings?.settings_schema.has_key('dark-bguri') || !GLib.file_test(`${bar.path}/quantize.js`, GLib.FileTest.EXISTS))
            return;
        this._bar = bar;
        const own = bar.backgroundPalette;
        this._ours = () => {
            this._cancel?.cancel();
            const cancel = this._cancel = new Gio.Cancellable();
            this._work(bar, own, cancel).catch(e => {
                if (!cancel.is_cancelled())
                    console.warn(`deskwidgets: Open Bar's palette was left as it is: ${e.message}`);
            });
        };
        bar.backgroundPalette = this._ours;
    }

    async _work(bar, own, cancel) {
        const uris = [...new Set(['dark-bguri', 'light-bguri'].map(key => bar._settings.get_string(key)))]
            .filter(uri => uri && !/\.xml$/i.test(uri));
        const {quantize} = await import(`file://${bar.path}/quantize.js`);
        const pictures = new Map(await Promise.all(uris.map(async uri => [uri, await small(uri, cancel)])));
        if (cancel.is_cancelled() || !bar._settings)
            return;
        // It saves some 40 numbers one by one, each its own trip to the settings store, and restyles the whole bar for 13
        // of them that no style uses. Here they are saved together. Its automatic themes read back what was just
        // saved, so with one of those on it saves its own way.
        const settings = bar._settings;
        const themed = settings.get_boolean('autotheme-refresh') &&
            ['autotheme-dark', 'autotheme-light'].some(key => settings.get_string(key) !== 'Select Theme');
        const batch = themed ? settings : new Gio.Settings({settings_schema: settings.settings_schema});
        if (!themed)
            batch.delay();
        const self = Object.create(bar, {
            _settings: {value: batch},
            getPaletteFromImage: {value: uri => pictures.has(uri) ? palette(pictures.get(uri), quantize) : [null, null]},
        });
        bar.updatePanelStyle = function (from, key, ...rest) {
            if (!/^(count\d+|bg-change)$/.test(key))
                Object.getPrototypeOf(bar).updatePanelStyle.call(bar, from, key, ...rest);
        };
        try {
            own.call(self);
            if (!themed)
                batch.apply();
        } finally {
            delete bar.updatePanelStyle;
        }
    }

    _release() {
        this._cancel?.cancel();
        this._cancel = null;
        if (this._bar && this._bar.backgroundPalette === this._ours)
            delete this._bar.backgroundPalette;
        this._bar = this._ours = null;
    }

    destroy() {
        this._signals.clear();
        this._release();
    }
}
