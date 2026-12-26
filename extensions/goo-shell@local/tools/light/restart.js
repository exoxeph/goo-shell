// Starts our add-ons again, as GNOME does around a lock: last one first off, then on again in order, since later ones may build on
// earlier ones. Each reads the theme as it starts.
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

let waiting = 0;

function run() {
    const manager = Main.extensionManager;
    const ours = manager._extensionOrder.map(uuid => manager.lookup(uuid))
        .filter(ext => ext?.uuid.endsWith('@local') && ext.state === 1 && ext.stateObj?.constructor);
    const each = (list, what) => list.forEach(ext => {
        try {
            ext.stateObj[what]();
        } catch (error) {
            manager.logExtensionError(ext.uuid, error);
        }
    });
    each(ours.toReversed(), 'disable');
    each(ours, 'enable');
}

/** Soon, and once however often it is asked for. It outlives the add-on that asks, which is restarted too. */
export function restartOurs() {
    if (waiting)
        return;
    // not at the lowest priority: moving goo would hold it up for seconds on a busy computer
    waiting = GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
        waiting = 0;
        if (!Main.sessionMode.isLocked)
            run();
        return GLib.SOURCE_REMOVE;
    });
}
