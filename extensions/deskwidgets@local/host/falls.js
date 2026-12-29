// SPDX-License-Identifier: GPL-3.0-or-later
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

/** In Venom, parasite's goo opens and closes what hangs from the island (venom/falls.js there): whether it does. */
export function falls(box, opening, options) {
    const parasite = Main.extensionManager.lookup('parasite@local');
    return parasite?.state === 1 && !!parasite.stateObj.falls?.(box, opening, options);
}
