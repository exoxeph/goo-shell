// SPDX-License-Identifier: GPL-3.0-or-later
// A real pointer on the buttons of every panel. GNOME 51 cancels a button whose press is claimed by an actor behind it,
// which emit('clicked') in the other checks never shows.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export async function clicks({wait, note, shot}) {
    let failed = 0;
    const check = (ok, name) => {
        failed += ok ? 0 : 1;
        note(`${ok ? 'OK' : 'FAIL'} ${name}`);
    };
    const buttons = (root, found = []) => {
        if (root.mapped && root.visible && root instanceof St.Button && root.reactive)
            found.push(root);
        for (const child of root.get_children())
            buttons(child, found);
        return found;
    };
    // The test pointer starts at 0,0, in the hot corner
    new Gio.Settings({schema_id: 'org.gnome.desktop.interface'}).set_boolean('enable-hot-corners', false);
    const seat = (Clutter.get_default_backend?.() ?? global.stage.get_context().get_backend()).get_default_seat();
    const pointer = seat.create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const now = () => GLib.get_monotonic_time();
    const click = async (panel, button) => {
        const name = button?.label || button?.accessible_name || 'button';
        if (!button)
            return check(false, `${panel}: has a button to click`);
        let hits = 0;
        const id = button.connect('clicked', () => hits++);
        const gone = button.connect('destroy', () => {
            button = null; // its own handler may take it away before ours is told
            hits = 1;
        });
        const [x, y] = button.get_transformed_position(), [w, h] = button.get_transformed_size();
        pointer.notify_absolute_motion(now(), x + w / 2, y + h / 2);
        await wait(250);
        pointer.notify_button(now(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
        await wait(60);
        pointer.notify_button(now(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
        await wait(700);
        check(hits === 1, `${panel}: "${name}" (${hits})`);
        button?.disconnect(id);
        button?.disconnect(gone);
    };
    const labelled = (root, text) => buttons(root).find(b => `${b.label ?? ''} ${b.accessible_name ?? ''}`.includes(text));
    try {
        await wait(9000);
        Main.overview.hide();
        await wait(1500);
        const lookup = uuid => Main.extensionManager.lookup(uuid).stateObj;
        pointer.notify_absolute_motion(now(), 600, 600);
        await wait(2500); // GNOME 51 ignores a new device at first
        const {dashboard, looks, widgets: {gallery}} = lookup('deskwidgets@local');
        const kit = lookup('goo-shell@local').tools;

        dashboard.open();
        await wait(2500);
        const screen = dashboard.active ?? dashboard.screens[0];
        for (const name of ['Widgets', 'Work', '+ Add card'])
            await click('dashboard', labelled(screen.actor, name));
        await shot('clicks-dashboard');
        const crosses = () => buttons(screen.actor).filter(b => b.label === '×');
        await click('new card', crosses()[0]);
        check(crosses().length === 1, 'new card: × closes it');
        await click('dashboard', crosses()[0]);
        await wait(1200);
        check(!dashboard.opened, 'dashboard: × closes it');
        if (dashboard.opened)
            dashboard.close();
        await wait(1200);

        looks.picker.open();
        await wait(2500);
        await shot('clicks-wallpapers');
        await click('wallpapers', labelled(looks.picker.overlay, 'Same widgets everywhere'));
        await click('wallpapers', buttons(looks.picker.overlay).find(b => b.has_style_class_name('lk-swatch')));
        await click('wallpapers', buttons(looks.picker.overlay).find(b => b.has_style_class_name('lk-card')));
        looks.picker.close();
        await wait(1500);

        gallery.open('today');
        await wait(2500);
        await shot('clicks-gallery');
        await click('gallery', labelled(gallery.root, 'Close'));
        await wait(1200);
        check(!gallery.root, 'gallery: Close closes it');
        gallery.close(true);
        await wait(500);

        kit.run('cheatsheet');
        await wait(1200);
        await click('shortcuts', buttons(kit.sheet._actor).find(b => b.has_style_class_name('goo-key')));
        check(!kit.sheet._actor, 'shortcuts: choosing a key moves on');
    } catch (e) {
        failed++;
        note(`FAIL ${e.message}\n${e.stack}`);
    }
    note(failed ? `FAILED ${failed}` : 'ALL OK');
}
