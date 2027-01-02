// SPDX-License-Identifier: GPL-3.0-or-later
// Putting the widgets in order (arrange.js), taking that back, and having them step aside for a while. Nothing of it is a mode or is
// kept: an arrangement writes places as dragging does, and what stepped aside is back after a lock.
import {load} from '../looks/picture.js';
import {ORIGINAL} from '../looks/skins.js';
import {arrange, calmest} from './arrange.js';
import {sizeOf} from './sizes.js';
import Gio from 'gi://Gio';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export class Order {
    /** How many found no room the last time. */
    left = 0;
    away = false;

    constructor(host) {
        this.host = host;
        this.cancel = new Gio.Cancellable();
    }

    get _clock() {
        return [...this.host.live.values()].find(({item}) => item.type === 'clock')?.item;
    }

    /** Whether a plan makes sense now. */
    fits(plan) {
        return plan !== 'big' || !!this._clock;
    }

    /** Whether there is anything on the desktop to put in order. */
    get useful() {
        return !this.host.grid.docked && this.host.live.size > 0;
    }

    async run(plan) {
        const {host} = this, {looks} = host.extension, path = looks.current;
        const calm = plan === 'big' ? await this._calm(looks, path) : null;
        if (!host.ready || host.changing || looks.current !== path || !this.useful)
            return;
        this.tidy(false);
        const {items, area} = host.grid.measure(), {preferences: prefs} = host;
        // its name is what it promises; Original's cards are as high as their content, which nobody knows beforehand
        const clock = plan === 'big' && prefs.get_string('widgets-skin') !== ORIGINAL && this._clock, small = clock && clock.size !== 'large' ? clock.size : null;
        if (small)
            Object.assign(items.find(({id}) => id === clock.id), sizeOf('clock', 'large'));
        const {places, left} = arrange(plan, items, area, calm), before = prefs.get_string('positions');
        const after = JSON.stringify({...JSON.parse(before || '{}'), ...places});
        host.grid.glide();
        prefs.set_string('positions', after);
        if (small && places[clock.id])
            host.change(clock.id, 'large', clock.settings);
        this.left = left.length;
        this._last = {before, after, clock: small && places[clock.id] ? [clock.id, small] : null};
    }

    /** The last arrangement can be taken back for as long as nothing was moved since. */
    get undoable() {
        return !!this._last && this._last.after === this.host.preferences.get_string('positions');
    }

    undo() {
        if (!this.undoable)
            return;
        const {host, _last: {before, clock}} = this;
        this._last = null;
        this.left = 0;
        host.grid.glide();
        host.preferences.set_string('positions', before);
        const item = clock && host.items.get(clock[0]);
        if (item)
            host.change(item.id, clock[1], item.settings);
    }

    /** All but a big clock and what the cat sits on step aside, or come back. */
    tidy(away = !this.away) {
        if (away === this.away)
            return;
        this.away = away;
        const cat = Main.extensionManager.lookup('goocat@local')?.stateObj?.seat;
        this.host.grid.tidy(away ? ({id, card}) => id === cat || card.type === 'clock' && card.size === 'large' : null);
    }

    // where the wallpaper is quiet
    async _calm(looks, path) {
        try {
            const pixbuf = await load(Gio.File.new_for_path((await looks.look(path)).thumb), 160, 100, this.cancel);
            return calmest({pixels: pixbuf.get_pixels(), width: pixbuf.width, height: pixbuf.height, rowstride: pixbuf.rowstride, channels: pixbuf.n_channels});
        } catch {
            return 'center';
        }
    }

    destroy() {
        this.cancel.cancel();
    }
}
