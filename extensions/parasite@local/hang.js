// Goo that hangs from Isle's island behind a box GNOME draws: the app switcher's strip, a dialog. The body leaves the
// island's underside on curved shoulders and swells into the box; closing swallows it back up. GNOME's own popup runs
// untouched (its keys, fades and destroy): this only hides the box's grey background while the goo is there. The goo is
// not part of the popup, so it is still swallowed back up after GNOME has destroyed that.
import St from 'gi://St';

import {Growth, islandRect, rectOf} from './growth.js';
import {mood} from './mood.js';
import {CLEAR, Part, opacityAt} from './part.js';

export class Hang extends Part {
    enable() {
        super.enable();
        this._states = new Map();
    }

    disable() {
        super.disable();
        for (const state of [...this._items()])
            this._detach(state);
        this._states = null;
    }

    /** Follows `popup`: `box()` is what it draws in (or null), `place(canvas)` where the goo goes, and `signal` tells of
     * a change that `changed(state)` answers with _open or _close. */
    _follow(popup, {box, place, signal, changed}) {
        const state = {
            popup, place, growth: null, alive: true, dressed: false,
            box: () => (state.alive ? box() : null),
            anchor: () => islandRect(this._scale),
            target: () => rectOf(state.box()),
            radius: () => Math.max(16 * this._scale, state.box()?.get_theme_node().get_border_radius(St.Corner.TOPLEFT) ?? 0),
            after: ({grown}) => {
                if (state.box() && state.growth.open)
                    state.box().opacity = opacityAt(grown);
            },
            // one kept for next time (Alt+F2) keeps its goo ready; a destroyed one is let go of
            done: () => (state.alive ? this._dress(state, false) : this._detach(state)),
        };
        state.ids = [
            popup.connect(signal, () => this._guard(() => changed(state))),
            popup.connect('destroy', () => {
                state.alive = false;
                this._guard(() => this._close(state));
            }),
        ];
        this._states.set(popup, state);
        return state;
    }

    _open(state) {
        const anchor = state.anchor();
        // an Alt+Esc cycler has no strip: nothing to grow
        if (!anchor || !state.box())
            return;
        state.growth ??= new Growth({inside: false, place: state.place, mood});
        this._dress(state, true);
        state.box().opacity = 0;
        state.growth.grow(anchor, true);
        this._wake();
    }

    _close(state) {
        if (state.growth?.shown) {
            state.growth.swallow();
            this._wake();
        } else if (!state.alive) {
            this._detach(state);
        }
    }

    // the box's own grey background hidden (the goo is its background now) or given back
    _dress(state, on) {
        const box = state.box();
        if (on === state.dressed || !box)
            return;
        if (on)
            state.old = [box.get_style(), box.opacity];
        box.set_style(on ? `${state.old[0] ?? ''} ${CLEAR}` : state.old[0] ?? null);
        if (!on)
            box.opacity = state.old[1];
        state.dressed = on;
    }

    _detach(state) {
        if (!this._states?.delete(state.popup))
            return;
        this._dress(state, false);
        // a destroyed one has dropped its handlers already
        for (const id of state.alive ? state.ids : [])
            state.popup.disconnect(id);
        state.growth?.destroy();
        state.growth = null;
    }
}
