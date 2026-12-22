// Activities: the search box hangs from Isle. The workspaces hang from the search box, so there
// isn't a second neck running through the first. GNOME still owns the grid, the previews and input.
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {Growth, grow, islandRect, rectOf} from './growth.js';
import {Part} from './part.js';

const CLEAR = 'background-color: transparent; box-shadow: none; border-color: transparent;';

export class Overview extends Part {
    enable() {
        super.enable();
        this._states = [];
        this._signals = [];
        const overview = Main.overview;
        const group = Main.layoutManager.overviewGroup;
        const page = overview?._overview;
        const controls = page?.controls;
        const entry = controls?.searchEntry;
        const strip = controls?._thumbnailsBox;
        if (!group?.insert_child_below || page?.get_parent() !== group ||
            !(entry instanceof St.Entry) || !controls.contains(entry) ||
            !(strip instanceof St.Widget) || strip.get_parent() !== controls ||
            typeof overview.visibleTarget !== 'boolean')
            throw new Error("GNOME's overview controls are not where they used to be");

        // Outside the box layout and the controls' own allocator, just under the whole page.
        const place = canvas => group.insert_child_below(canvas, page);
        this._search = this._attach(entry, place, () => islandRect(this._scale), 0);
        this._strip = this._attach(strip, place, () => {
            const body = this._search.growth;
            return body.shown ? body.rect.map(s => s.value) : islandRect(this._scale);
        }, 7);

        for (const signal of ['showing', 'shown', 'hiding', 'hidden']) {
            this._listen(overview, signal, () => {
                this._open = signal === 'showing' || signal === 'shown';
                if (signal === 'hidden')
                    this._reset();
                else
                    this._sync();
            });
        }
        this._open = overview.visibleTarget;
        this._sync();
    }

    disable() {
        for (const [object, id] of this._signals ?? [])
            object.disconnect(id);
        super.disable();
        this._reset();
        for (const state of this._items())
            state.growth.destroy();
        this._states = [];
    }

    _items() {
        return this._states ?? [];
    }

    _listen(object, signal, fn) {
        this._signals.push([object, object.connect(signal, () => this._guard(fn))]);
    }

    _attach(box, place, anchor, margin) {
        const state = {
            box, anchor, growth: new Growth({inside: false, place}),
            target: () => {
                const rect = rectOf(box);
                return rect && grow(rect, margin * this._scale);
            },
            radius: () => Math.max(16 * this._scale,
                box.get_theme_node().get_border_radius(St.Corner.TOPLEFT)),
            after: () => {},
            done: () => this._dress(state, false),
        };
        this._states.push(state);
        // Search and the app grid can take away just the strip. Changes of workspace count
        // and monitor size can move a settled body without opening Activities again.
        for (const prop of ['mapped', 'visible', 'opacity', 'allocation', 'scale-x', 'scale-y', 'translation-y'])
            this._listen(box, `notify::${prop}`, () => this._sync());
        return state;
    }

    _sync() {
        for (const state of this._states) {
            const {growth, box} = state;
            if (this._open && box.mapped && box.opacity > 0) {
                if (!growth.open) {
                    this._dress(state, true);
                    growth.grow(state.anchor(), true);
                }
            } else {
                growth.swallow();
            }
        }
        if (!this.shownCount)
            return;
        if (this._frozen !== null)
            this.freeze(this._frozen);
        else
            this._wake();
    }

    _step(state, dt) {
        // The whole layer goes away at 'hidden'. Draw the bodies back faster on the way up.
        return super._step(state, state.growth.open ? dt : dt * 2.4);
    }

    freeze(t) {
        // A test may have stopped the clock before GNOME gave either box its first allocation.
        for (const state of this._states) {
            if (state.growth.open)
                state.growth.target = state.target() ?? state.growth.target;
        }
        super.freeze(t);
    }

    _dress(state, on) {
        if (!!state.dressed === on)
            return;
        if (on) {
            state.oldStyle = state.box.get_style();
            state.box.set_style(`${state.oldStyle ?? ''} ${CLEAR}`);
        } else {
            state.box.set_style(state.oldStyle ?? null);
        }
        state.dressed = on;
    }

    _reset() {
        this._clock?.stop();
        for (const {growth, done} of this._items()) {
            growth.swallow();
            growth.hide();
            growth.target = growth.full = null;
            done();
        }
    }
}
