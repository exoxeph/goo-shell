// Dialogs: power off / restart / log out, the admin password prompt, Alt+F2 and GNOME's other dialogs hang from
// Isle's island as goo, like Alt+Tab. The goo is drawn under GNOME's dimming, so it and the island dim together.
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';

import {Hang} from './hang.js';
import {mood} from './mood.js';

export class Dialogs extends Hang {
    enable() {
        super.enable();
        const group = Main.layoutManager.modalDialogGroup;
        if (typeof ModalDialog.ModalDialog !== 'function' || !ModalDialog.State || !group)
            throw new Error("GNOME's dialogs are not where they used to be");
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
    }

    _attach(dialog) {
        const group = Main.layoutManager.modalDialogGroup;
        // gone again before we got to look at it
        if (!group.get_children().includes(dialog))
            return;
        // the box GNOME draws the dialog in; anything else in this group is left alone
        const box = dialog instanceof ModalDialog.ModalDialog ? dialog.dialogLayout?._dialog : null;
        if (!box || this._states.has(dialog))
            return;
        let last = null;
        const changed = state => {
            const {OPENING, OPENED} = ModalDialog.State;
            const showing = dialog.state === OPENING || dialog.state === OPENED;
            if (dialog.state === last)
                return;
            last = dialog.state;
            if (mood.hung?.(dialog, box, showing))
                return;
            if (showing && !state.growth?.open)
                this._open(state);
            else if (!showing && state.growth?.open)
                this._close(state);
        };
        changed(this._follow(dialog, {
            box: () => box,
            // under the dialogs (and their dimming), over the island. Not inside the dialogs' own group: that one
            // stretches and centres whatever is put in it.
            place: canvas => group.get_parent().insert_child_below(canvas, group),
            signal: 'notify::state', changed,
        }));
    }
}
