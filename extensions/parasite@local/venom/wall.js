// SPDX-License-Identifier: GPL-3.0-or-later
// The wallpaper, small and therefore soft, for goo one sees through: on the graphics card, as it lies on the main screen.
import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import Gio from 'gi://Gio';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {load} from './sky.js';

const SMALL = 192;          // as wide

let shared = null;

/** The one for all parts; `fn()` whenever it is another. Returns {texture, or null; release()}. */
export function wall(fn) {
    shared ??= new Wall();
    const mine = shared;
    mine.told.add(fn);
    return {
        get texture() { return mine.texture; },
        release() {
            mine.told.delete(fn);
            if (!mine.told.size)
                mine.destroy();
        },
    };
}

class Wall {
    texture = null;
    told = new Set();

    constructor() {
        this._cancel = new Gio.Cancellable();
        this._wall = new Gio.Settings({schema_id: 'org.gnome.desktop.background'});
        this._look = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        const read = () => this._read().catch(e => e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED) || console.log(`parasite: no picture for the glass: ${e.message}`));
        this._wall.connectObject('changed::picture-uri', read, 'changed::picture-uri-dark', read, this);
        this._look.connectObject('changed::color-scheme', read, this);
        Main.layoutManager.connectObject('monitors-changed', read, this);
        read();
    }

    async _read() {
        const run = this._run = {}, dark = this._look.get_string('color-scheme') === 'prefer-dark';
        const file = Gio.File.new_for_uri(this._wall.get_string(dark ? 'picture-uri-dark' : 'picture-uri'));
        const small = await load(file, SMALL, SMALL, true, this._cancel).catch(e => {
            this._put(run, null);
            throw e;
        });
        const {width, height} = Main.layoutManager.primaryMonitor ?? {width: 16, height: 10};
        // what GNOME shows of it: zoomed, from the middle
        const wide = Math.min(small.width, Math.round(small.height * width / height)), high = Math.min(small.height, Math.round(small.width * height / width));
        const cut = small.new_subpixbuf((small.width - wide) >> 1, (small.height - high) >> 1, wide, high).copy();
        const context = (global.stage.context?.get_backend() ?? Clutter.get_default_backend()).get_cogl_context();
        this._put(run, Cogl.Texture2D.new_from_data(context, wide, high, cut.has_alpha ? Cogl.PixelFormat.RGBA_8888 : Cogl.PixelFormat.RGB_888, cut.rowstride, cut.get_pixels()));
    }

    _put(run, texture) {
        if (run !== this._run)
            return;
        this.texture = texture;
        for (const fn of [...this.told])
            fn();
    }

    destroy() {
        this._run = null;
        this._cancel.cancel();
        [this._wall, this._look, Main.layoutManager].forEach(each => each.disconnectObject(this));
        shared = null;
    }
}
