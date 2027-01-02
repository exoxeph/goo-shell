// SPDX-License-Identifier: GPL-3.0-or-later
// What the desktop wears now: the look of the wallpaper on screen and its colour, told once each time it is another. Several
// things change one after the other when the wallpaper does, and the colour may have to be read from the picture first.
import GLib from 'gi://GLib';
import {isLight} from '../dashboard/tone.js';
import {tokens} from './tokens.js';

export class Dress {
    /** {skin, pods, side, quiet, accent, light, colors: tokens.js, null in Original, glass: Smoke's picture, once there is one}; null until it is known. */
    now = null;
    /** Called when all that came with a wallpaper or a choice has been told, also when nothing of it was new. */
    settled = null;
    _told = new Set();
    _idle = 0;

    constructor(looks) {
        this._looks = looks;
        this._unwatch = looks.watch(() => this._soon());
        this._soon();
    }

    /** `fn(now)` at once and whenever it changes. Returns what ends that. */
    watch(fn) {
        this._told.add(fn);
        if (this.now)
            this._looks.guard(() => fn(this.now));
        return () => this._told.delete(fn);
    }

    _soon() {
        this._idle ||= GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._idle = 0;
            this._settle().catch(e => console.warn('deskwidgets: ' + e.message));
            return GLib.SOURCE_REMOVE;
        });
    }

    async _settle() {
        const run = this._run = {}, accent = await this._looks.accent();
        // changed again meanwhile: that one settles it
        if (run !== this._run || this._idle)
            return;
        const light = isLight(), {chosen} = this._looks;
        // Smoke's picture stays until the next one is there; no other look has one
        this.put({...chosen, accent, light, colors: tokens(chosen.skin, accent, light), ...chosen.skin === 'smoke' ? {} : {glass: null}});
        this.settled?.();
    }

    /** Some of it is another now. */
    put(some) {
        const next = {glass: null, ...this.now, ...some};
        if (JSON.stringify(next) === JSON.stringify(this.now))
            return;
        this.now = Object.freeze(next);
        for (const fn of [...this._told]) {
            // one of them changed it again and all were told that: what is left to say here is old
            if (this.now !== next)
                return;
            this._looks.guard(() => fn(next));
        }
    }

    destroy() {
        this._run = null;
        if (this._idle)
            GLib.Source.remove(this._idle);
        this._idle = 0;
        this._unwatch();
        this._told.clear();
    }
}
