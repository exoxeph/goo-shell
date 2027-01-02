// The wallpaper as Venom's goo mirrors it: a few colours, read again when it changes.
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';

import {SKY} from './look.js';
import {skyFrom} from './web.js';

/** What it mirrors when there is no picture. */
export const NIGHT = Array.from({length: SKY.width * SKY.height}, () => [0.10, 0.12, 0.17]).flat();

let shared = null, users = 0;

/** The one all parts look at: the wallpaper is a large file, and there are many parts. Each lets go of it with `release`. */
export function sky() {
    shared ??= new Sky();
    users++;
    return shared;
}

class Sky {
    constructor() {
        this.colours = NIGHT;
        this._cancel = new Gio.Cancellable();
        this._wall = new Gio.Settings({schema_id: 'org.gnome.desktop.background'});
        this._look = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        this._ids = [[this._wall, 'picture-uri'], [this._wall, 'picture-uri-dark'], [this._look, 'color-scheme']]
            .map(([settings, key]) => [settings, settings.connect(`changed::${key}`, () => this._read())]);
        this._read();
    }

    release() {
        if (--users)
            return;
        shared = null;
        this._cancel.cancel();
        for (const [settings, id] of this._ids)
            settings.disconnect(id);
    }

    async _read() {
        const last = this._last = {};
        const dark = this._look.get_string('color-scheme') === 'prefer-dark';
        const uri = this._wall.get_string(dark ? 'picture-uri-dark' : 'picture-uri');
        const colours = await coloursOf(Gio.File.new_for_uri(uri), this._cancel);
        if (this._last === last)
            this.colours = colours;
    }
}

/** A picture read at another size; `keep`: in its own shape, inside that size. */
export const load = (picture, width, height, keep, cancel) => new Promise((done, fail) => picture.read_async(0, cancel, (file, opened) => {
    try {
        GdkPixbuf.Pixbuf.new_from_stream_at_scale_async(file.read_finish(opened), width, height, keep, cancel, (_, read) => {
            try {
                done(GdkPixbuf.Pixbuf.new_from_stream_finish(read));
            } catch (e) {
                fail(e);
            }
        });
    } catch (e) {
        fail(e);
    }
}));

/** The few colours of a picture; NIGHT where there is none, or a slideshow. */
export async function coloursOf(picture, cancel) {
    try {
        const small = await load(picture, SKY.width, SKY.height, false, cancel);
        return skyFrom({bytes: small.get_pixels(), width: SKY.width, height: SKY.height, stride: small.rowstride, channels: small.n_channels});
    } catch {
        return NIGHT;
    }
}
