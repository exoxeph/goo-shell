// Desktop icons or desk pods: one switch. The switching itself lives with the pods (icons.js there):
// the new side is up and running before the old one goes, so there is never an empty desktop.
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import {folderOf} from './parts.js';

/** The row, or null when this computer has no desk pods. */
export async function iconsRow(window, toast) {
    const path = folderOf('deskpods@local');
    if (!path || !GLib.file_test(`${path}/icons.js`, GLib.FileTest.EXISTS))
        return null;
    const {connect, look, switchTo, ICONS, PODS} = await import(Gio.File.new_for_path(`${path}/icons.js`).get_uri());
    const gnome = connect(Gio, GLib);
    const row = new Adw.SwitchRow({title: 'Desktop icons', subtitle: 'Checking…', sensitive: false});
    row.add_prefix(new Gtk.Image({icon_name: 'user-desktop-symbolic'}));
    let busy = false, showing = false, closed = false, alone = false;
    const show = async () => {
        const now = look(await gnome.list(), gnome.off());
        if (busy || closed)
            return;
        // no icons on this desktop (Fedora, for one): then it is simply the switch for the pods
        alone = !now.icons;
        showing = true;
        row.title = alone ? 'Desk pods' : 'Desktop icons';
        row.active = alone ? now.podsOn : now.iconsOn;
        showing = false;
        row.sensitive = now.podsInstalled;
        row.subtitle = GLib.markup_escape_text(!now.podsInstalled ? 'Log out and back in to use desk pods'
            : alone ? 'Your desktop files, folders and apps in pods on the screen edge'
                : now.iconsOn && now.podsOn ? `${now.name(now.icons)} and desk pods are both on. Switch off for pods only`
                    : now.iconsOn ? `${now.name(now.icons)}. Switch off for desk pods instead`
                        : now.podsOn ? `Desk pods are on. Switch on for ${now.name(now.icons)} instead`
                            : `Icons and desk pods are both off. Switch on for ${now.name(now.icons)}`, -1);
    };
    const refresh = () => show().catch(error => {
        row.sensitive = false;
        row.subtitle = 'Could not reach GNOME Shell';
        console.warn(error.message);
    });
    row.connect('notify::active', async () => {
        if (showing || busy)
            return;
        busy = true; // the row stays usable, so the keyboard stays on it; a press meanwhile is undone below
        row.subtitle = 'Switching…';
        try {
            if (alone && !row.active)
                await gnome.set(PODS, false);
            else
                await switchTo(row.active && !alone ? 'icons' : 'pods', gnome);
        } catch (error) {
            toast(error.message);
        }
        busy = false;
        refresh();
    });
    const bus = Gio.DBus.session;
    const signal = bus.signal_subscribe('org.gnome.Shell.Extensions', 'org.gnome.Shell.Extensions',
        'ExtensionStateChanged', '/org/gnome/Shell/Extensions', null, Gio.DBusSignalFlags.NONE,
        (_bus, _sender, _path, _iface, _name, params) => {
            const uuid = params.get_child_value(0).unpack();
            if (uuid === PODS || ICONS.includes(uuid))
                refresh();
        });
    window.connect('close-request', () => {
        closed = true;
        bus.signal_unsubscribe(signal);
        return false;
    });
    refresh();
    return row;
}
