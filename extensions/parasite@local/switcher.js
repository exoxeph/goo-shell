// Switcher: Alt+Tab, Super+Tab and the keyboard-layout switcher hang from Isle's island as goo. The body leaves the
// island's underside on curved shoulders and swells into the switcher's strip; letting go swallows it back up.
// GNOME's own popup runs untouched: it still waits before showing (fast Alt+Tab never flashes), takes the keys,
// fades out and destroys itself. This only hides the strip's grey box and draws the goo under it.
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as SwitcherPopup from 'resource:///org/gnome/shell/ui/switcherPopup.js';

import {Growth, islandRect, rectOf} from './growth.js';
import {Part} from './part.js';

const CLEAR = 'background-color: transparent; box-shadow: none; border-color: transparent;';

export class Switcher extends Part {
    enable() {
        super.enable();
        if (typeof SwitcherPopup.SwitcherPopup !== 'function')
            throw new Error("GNOME's switcher is not where it used to be");
        this._states = new Set();
        const group = Main.layoutManager.uiGroup;
        this._added = group.connect('child-added', (g, actor) => {
            if (actor instanceof SwitcherPopup.SwitcherPopup)
                this._guard(() => this._attach(actor));
        });
    }

    disable() {
        if (this._added)
            Main.layoutManager.uiGroup.disconnect(this._added);
        super.disable();
        for (const state of [...(this._states ?? [])])
            this._detach(state);
        this._states = null;
    }

    _items() {
        return this._states ?? [];
    }

    _attach(popup) {
        const state = {
            popup, growth: null, alive: true, lastOpacity: 0,
            anchor: () => islandRect(this._scale),
            target: () => (state.alive ? rectOf(popup._switcherList) : null),
            radius: () => {
                const list = state.alive ? popup._switcherList : null;
                return Math.max(16 * this._scale, list?.get_theme_node().get_border_radius(St.Corner.TOPLEFT) ?? 0);
            },
            after: ({grown}) => {
                const list = state.alive ? popup._switcherList : null;
                if (list && state.growth.open)
                    list.opacity = Math.round(255 * Math.max(0, Math.min(1, (grown - 0.8) / 0.2)));
            },
            done: () => this._detach(state),
        };
        state.ids = [
            // GNOME shows it by setting its opacity after a short wait, and fades it out when you let go
            popup.connect('notify::opacity', () => this._guard(() => this._opacity(state))),
            popup.connect('destroy', () => {
                state.alive = false;
                this._guard(() => this._close(state));
            }),
        ];
        this._states.add(state);
    }

    _opacity(state) {
        const {popup} = state;
        const now = popup.opacity;
        const rising = now > state.lastOpacity;
        state.lastOpacity = now;
        if (rising && now > 0 && !state.growth?.open)
            this._open(state);
        else if (!rising && state.growth?.open)
            this._close(state);
    }

    _open(state) {
        const list = state.popup._switcherList;
        const anchor = state.anchor();
        // an Alt+Esc cycler has no strip: nothing to grow
        if (!list || !anchor)
            return;
        if (!state.growth) {
            const group = Main.layoutManager.uiGroup;
            // over the island (the goo is cut along its edge, so never covers it), under the popup
            state.growth = new Growth({inside: false, place: canvas => group.insert_child_below(canvas, state.popup)});
            state.oldStyle = list.get_style();
            state.oldOpacity = list.opacity;
            list.set_style(`${state.oldStyle ?? ''} ${CLEAR}`);
        }
        list.opacity = 0;
        state.growth.grow(anchor, true);
        this._wake();
    }

    _close(state) {
        if (!state.growth) {
            if (!state.alive)
                this._detach(state);
            return;
        }
        state.growth.swallow();
        this._wake();
    }

    _detach(state) {
        if (!this._states?.has(state))
            return;
        // a destroyed popup has dropped its handlers already
        for (const id of state.alive ? state.ids ?? [] : [])
            state.popup.disconnect(id);
        // The switch can be turned off while Alt+Tab is still held.
        const list = state.alive ? state.popup._switcherList : null;
        if (list && state.oldOpacity !== undefined) {
            list.set_style(state.oldStyle ?? null);
            list.opacity = state.oldOpacity;
        }
        state.growth?.destroy();
        state.growth = null;
        this._states.delete(state);
    }
}
