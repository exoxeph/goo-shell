// Dialogs: power off / restart / log out, the admin password prompt, Alt+F2 and GNOME's other dialogs hang from
// Isle's island as goo, like Alt+Tab. GNOME's own dialog runs untouched (its dimming, keys, fade and destroy); this
// hides the dialog box's grey background and draws the goo under the dimming, so the goo and the island dim together.
// The goo is not part of the dialog, so it is still swallowed back up after GNOME has destroyed the dialog.
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';

import {Growth, islandRect, rectOf} from './growth.js';
import {Part} from './part.js';

const CLEAR = 'background-color: transparent; box-shadow: none; border-color: transparent;';

export class Dialogs extends Part {
    enable() {
        super.enable();
        const group = Main.layoutManager.modalDialogGroup;
        if (typeof ModalDialog.ModalDialog !== 'function' || !ModalDialog.State || !group)
            throw new Error("GNOME's dialogs are not where they used to be");
        this._states = new Map();
        // a dialog adds itself to the screen before it has built its box: look at it once it has finished
        this._pending = new Set();
        this._added = group.connect('child-added', (g, actor) => {
            const id = GLib.idle_add(GLib.PRIORITY_HIGH, () => {
                this._pending.delete(id);
                this._guard(() => this._attach(actor));
                return GLib.SOURCE_REMOVE;
            });
            this._pending.add(id);
        });
        for (const actor of group.get_children())
            this._guard(() => this._attach(actor));
    }

    disable() {
        if (this._added)
            Main.layoutManager.modalDialogGroup.disconnect(this._added);
        for (const id of this._pending ?? [])
            GLib.source_remove(id);
        this._pending = null;
        super.disable();
        for (const state of [...(this._states?.values() ?? [])])
            this._detach(state);
        this._states = null;
    }

    _items() {
        return this._states?.values() ?? [];
    }

    _attach(dialog) {
        // gone again before we got to look at it
        if (!Main.layoutManager.modalDialogGroup.get_children().includes(dialog))
            return;
        // the box GNOME draws the dialog in; anything else in this group is left alone
        const box = dialog instanceof ModalDialog.ModalDialog ? dialog.dialogLayout?._dialog : null;
        if (!box || this._states.has(dialog))
            return;
        const state = {
            dialog, box, growth: null, alive: true, dressed: false,
            anchor: () => islandRect(this._scale),
            target: () => (state.alive ? rectOf(box) : null),
            radius: () => Math.max(16 * this._scale,
                state.alive ? box.get_theme_node().get_border_radius(St.Corner.TOPLEFT) : 0),
            after: ({grown}) => {
                if (state.alive && state.growth.open)
                    box.opacity = Math.round(255 * Math.max(0, Math.min(1, (grown - 0.8) / 0.2)));
            },
            // a dialog kept for next time (Alt+F2) keeps its goo ready; a destroyed one is let go of
            done: () => {
                if (state.alive)
                    this._dress(state, false);
                else
                    this._detach(state);
            },
        };
        state.ids = [
            dialog.connect('notify::state', () => this._guard(() => this._changed(state))),
            dialog.connect('destroy', () => {
                state.alive = false;
                this._guard(() => this._close(state));
            }),
        ];
        this._states.set(dialog, state);
        this._changed(state);
    }

    _changed(state) {
        const now = state.dialog.state;
        const {OPENING, OPENED} = ModalDialog.State;
        if ((now === OPENING || now === OPENED) && !state.growth?.open)
            this._open(state);
        else if (now !== OPENING && now !== OPENED && state.growth?.open)
            this._close(state);
    }

    _open(state) {
        const anchor = state.anchor();
        if (!anchor)
            return;
        if (!state.growth) {
            // under the dialogs (and their dimming), over the island, the goo cut along the island's edge. Not inside
            // the dialogs' own group: that one stretches and centres whatever is put in it.
            const dialogs = Main.layoutManager.modalDialogGroup;
            state.growth = new Growth({inside: false, place: canvas => dialogs.get_parent().insert_child_below(canvas, dialogs)});
        }
        this._dress(state, true);
        state.box.opacity = 0;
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

    // the dialog box's own grey background hidden (the goo is its background now) or given back
    _dress(state, on) {
        if (on === state.dressed || !state.alive)
            return;
        if (on) {
            state.oldStyle = state.box.get_style();
            state.box.set_style(`${state.oldStyle ?? ''} ${CLEAR}`);
        } else {
            state.box.set_style(state.oldStyle ?? null);
            state.box.opacity = 255;
        }
        state.dressed = on;
    }

    _detach(state) {
        if (!this._states?.has(state.dialog))
            return;
        this._dress(state, false);
        // a destroyed dialog has dropped its handlers already
        for (const id of state.alive ? state.ids : [])
            state.dialog.disconnect(id);
        state.growth?.destroy();
        state.growth = null;
        this._states.delete(state.dialog);
    }
}
