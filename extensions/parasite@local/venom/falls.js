// SPDX-License-Identifier: GPL-3.0-or-later
// What other add-ons open from the island (the launcher, the widget gallery, the wallpaper picker, quick capture) comes the way
// a menu does. They open, place and close it themselves, and ask for the goo at each of the two (extension.js, `falls`).
import {islandRect} from '../growth.js';
import {Carry} from './carry.js';
import {dark, spilling} from './menus.js';
import {MENU} from './spill.js';

export class Falls extends spilling(Carry) {
    _kind = MENU;

    /** `box` has opened, or is about to go: whether the goo does that. corner: its corners, in logical pixels; black: it has no
     * ground of its own; done: called once it is open, or gone. */
    toggle(box, opening, options) {
        return this._guard(() => (opening ? this._open(box, options) : this._shut(box, options))) ?? false;
    }

    _open(box, {corner, black = false, done = null} = {}) {
        if (!this._able)
            return false;
        const state = this._opened(box, {box, corner, style: black ? dark(corner) : null, anchor: () => islandRect(this._scale)});
        state.done = done;
        return true;
    }

    _shut(box, {done = null} = {}) {
        const state = this._states.get(box);
        if (!state)
            return false;
        state.done = null;
        this._keep(state);
        if (this._closed(state))
            state.done = done;
        else
            done?.();       // nothing of it had shown
        return true;
    }

    _rest(state) {
        super._rest(state);
        if (this._states?.has(state.key))
            this._settled(state);
    }

    _forget(state) {
        super._forget(state);
        this._settled(state);
    }

    _settled(state) {
        const {done} = state;
        state.done = null;
        done?.();
    }
}
