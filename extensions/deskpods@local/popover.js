// What the strip (window.js) and a pod in its own window (fence.js) do alike: something in a moment, and a menu.
import GLib from 'gi://GLib';

export const later = (ms, fn) => GLib.timeout_add(0, ms, () => {
    fn();
    return GLib.SOURCE_REMOVE;
});
export const stop = timer => {
    if (timer)
        GLib.Source.remove(timer);
    return 0;
};

/** Opens `popover` over `host.win`, instead of the menu that is there. `closed()`: it went, and no other took its place. `where`: for tests, Edge's own. */
export function popUp(host, popover, at, closed, where) {
    host.menu?.popdown();
    host.menu = popover;
    popover.set_parent(host.win.get_child());
    popover.set_pointing_to(at);
    popover.connect('closed', () => {
        // it may be closing because of a click on one of its buttons: let that finish first
        later(0, () => popover.unparent());
        if (host.menu !== popover)
            return;
        host.menu = null;
        closed();
    });
    popover.popup();
    if (where) {
        later(300, () => {
            const surface = popover.get_surface();
            where(popover, surface.get_position_x(), surface.get_position_y());
        });
    }
}
