// Switcher: Alt+Tab, Super+Tab and the keyboard-layout switcher hang from Isle's island as goo. GNOME still waits before
// showing its popup, so a fast Alt+Tab never flashes.
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as SwitcherPopup from 'resource:///org/gnome/shell/ui/switcherPopup.js';

import {Hang} from './hang.js';
import {mood} from './mood.js';

export class Switcher extends Hang {
    enable() {
        super.enable();
        if (typeof SwitcherPopup.SwitcherPopup !== 'function')
            throw new Error("GNOME's switcher is not where it used to be");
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
    }

    _attach(popup) {
        let last = 0;
        this._follow(popup, {
            box: () => popup._switcherList ?? null,
            // over the island (the goo is cut along its edge, so never covers it), under the popup
            place: canvas => Main.layoutManager.uiGroup.insert_child_below(canvas, popup),
            // GNOME shows it by setting its opacity after a short wait, and fades it out when you let go
            signal: 'notify::opacity',
            changed: state => {
                const rising = popup.opacity > last;
                last = popup.opacity;
                if (rising && !state.growth?.open) {
                    if (!mood.seize?.(popup))
                        this._open(state);
                } else if (!rising && state.growth?.open)
                    this._close(state);
            },
        });
    }
}
