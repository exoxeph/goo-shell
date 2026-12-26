// SPDX-License-Identifier: GPL-3.0-or-later
// The wallpaper picker of the desktop widgets add-on (deskwidgets@local), when that is running.
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export const looks = () => Main.extensionManager.lookup('deskwidgets@local')?.stateObj?.looks ?? null;

/** Opens the picker, which pours out of the island, once Isle has closed (`collapse`) and let go of the keyboard. */
export function openPicker(collapse) {
    collapse?.();
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
        try {
            looks()?.picker.open();
        } catch (error) {
            console.warn('islehome: wallpaper picker unavailable (' + error.message + ')');
        }
        return GLib.SOURCE_REMOVE;
    });
}
