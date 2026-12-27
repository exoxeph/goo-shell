// What every part shares: one clock that runs only while some goo is moving, stepping aside on any error, and the
// test hooks (freeze at a point, or step frame by frame).
//
// A part keeps a list of items. An item is {growth, anchor(), target(), radius(), after(result), done()}:
// anchor/target give rectangles on screen (target only while open; null keeps the last), after() runs each frame
// with the growth's result (to fade contents, tint a button), done() once the body has been swallowed.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {mood} from './mood.js';

/** What hides a grey box whose place the goo takes. */
export const CLEAR = 'background-color: transparent; box-shadow: none; border-color: transparent;';

/** How opaque what the goo carries is: it shows once the body is most of the way there. */
export const opacityAt = grown => Math.round(255 * Math.max(0, Math.min(1, (grown - 0.8) / 0.2)));

export class Part {
    // nobody else's: a part may use the same words for its own
    #added = 0;
    #last = null;
    #onFail;
    #time = 0;

    constructor(name, onFail) {
        this.name = name;
        this.#onFail = onFail;
    }

    get _scale() {
        return St.ThemeContext.get_for_stage(global.stage).scale_factor;
    }

    enable() {
        this._group = Main.layoutManager.uiGroup;
        this.#time = 0;
        this._frozen = null;
        this._manual = false;
        this._clock = new Clutter.Timeline({actor: global.stage, duration: 1000, repeat_count: -1});
        this._clock.connect('new-frame', () => this._guard(() => this._frame()));
    }

    disable() {
        this._clock?.stop();
        this._clock = null;
        if (this.#added)
            this._group.disconnect(this.#added);
        this.#added = 0;
    }

    // `_watch` hears of all that lies on the top layer, now and later: Isle's island comes and goes
    _watchTop() {
        const group = this._group;
        const added = ['child-added', 'actor-added'].find(name => GObject.signal_lookup(name, group.constructor.$gtype));
        if (!added)
            throw new Error('Cannot watch the top layer');
        this.#added = group.connect(added, (_, actor) => this._guard(() => this._watch(actor)));
        for (const actor of group.get_children())
            this._watch(actor);
    }

    /** The items to draw: a Map's or a Set's, where a part keeps them. */
    _items() {
        return this._states?.values() ?? [];
    }

    // anything going wrong: this part steps aside, and Zorin's own version shows again
    _guard(fn) {
        try {
            return fn();
        } catch (e) {
            console.log(`parasite: ${this.name} stepped aside: ${e.message}\n${e.stack}`);
            this.#onFail?.(this);
            return undefined;
        }
    }

    _wake() {
        if (this._clock && !this._clock.is_playing() && this._frozen === null && !this._manual) {
            this.#last = GLib.get_monotonic_time();
            this._clock.start();
        }
    }

    // seconds of goo time since the last frame
    _tick(step) {
        const now = GLib.get_monotonic_time();
        const dt = step ?? Math.min(0.05, (now - (this.#last ?? now)) / 1e6) * mood.hurry;
        this.#last = now;
        return dt;
    }

    _frame(step) {
        const dt = this._tick(step);
        this.#time += dt;
        let busy = false;
        for (const item of [...this._items()]) {
            if (item.growth?.shown)
                busy = this._step(item, dt) || busy;
        }
        if (!busy)
            this._clock?.stop();
        return busy;
    }

    // one item's frame; returns whether it is still moving
    _step(item, dt) {
        const {growth} = item;
        const anchor = item.anchor();
        if (!anchor) {
            // nothing to grow from or go back into any more: put it away
            if (!growth.open) {
                growth.hide();
                item.done();
            }
            return growth.open;
        }
        const target = growth.open ? item.target() : null;
        const result = growth.step(dt, {anchor, target, radius: item.radius(), scale: this._scale, time: this.#time,
            frozen: this._frozen !== null});
        item.after(result);
        if (result.done) {
            growth.hide();
            item.done();
        }
        return result.moving;
    }

    // tests only: hold every shown body at `t` of the way to where it is going
    freeze(t) {
        this._frozen = t;
        this._clock?.stop();
        for (const item of this._items()) {
            if (!item.growth?.shown)
                continue;
            item.growth.freeze(t, item.anchor());
            this._step(item, 0);
        }
    }

    unfreeze() {
        this._frozen = null;
        for (const item of this._items()) {
            if (item.growth?.shown)
                item.growth.start = item.growth.rect.map(s => s.value);
        }
        this._wake();
    }

    // tests only: no clock; advance(dt) moves the goo by exactly one frame
    manual(on) {
        this._manual = on;
        if (on)
            this._clock?.stop();
        else
            this._wake();
    }

    advance(dt) {
        return this._frame(dt);
    }

    get shownCount() {
        return [...this._items()].filter(item => item.growth?.shown || item.growth?.canvas?.visible).length;
    }
}
