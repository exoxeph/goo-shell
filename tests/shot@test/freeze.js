// SPDX-License-Identifier: GPL-3.0-or-later
// How long the whole desktop stands still when the wallpaper changes, with Open Bar reading each picture its own way
// and through deskwidgets' looks/openbar.js.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export async function freeze({note, wait}) {
    const check = (ok, name) => note((ok ? 'PASS ' : 'FAIL ') + name);
    const bar = Main.extensionManager.lookup('openbar@neuromorph')?.stateObj;
    if (!bar?._settings)
        return check(false, 'Open Bar is running');
    const background = new Gio.Settings({schema_id: 'org.gnome.desktop.background'});
    const folder = Gio.File.new_for_path('/usr/share/backgrounds');
    const files = folder.enumerate_children('standard::name', 0, null), walls = [];
    for (let info; (info = files.next_file(null));) {
        if (/\.(jpe?g|png)$/i.test(info.get_name()))
            walls.push(folder.get_child(info.get_name()).get_uri());
    }
    walls.sort();
    const measure = async uri => {
        let last = GLib.get_monotonic_time(), worst = 0;
        const timer = GLib.timeout_add(GLib.PRIORITY_HIGH, 5, () => {
            const now = GLib.get_monotonic_time();
            worst = Math.max(worst, now - last);
            last = now;
            return GLib.SOURCE_CONTINUE;
        });
        background.set_string('picture-uri', uri);
        background.set_string('picture-uri-dark', uri);
        await wait(5500); // Open Bar ignores changes for 5 s after one
        GLib.source_remove(timer);
        return Math.round(worst / 1000);
    };
    const colours = () => [...Array(12)].map((_, i) => bar._settings.get_strv(`palette${i + 1}`).join()).join(' ');
    await wait(2000);
    const ours = bar.backgroundPalette;
    check(Object.hasOwn(bar, 'backgroundPalette'), 'Open Bar gets the picture small');
    const now = [], before = [], seen = [];
    for (const uri of walls.slice(0, 4)) {
        now.push(await measure(uri));
        seen.push(colours());
    }
    check(new Set(seen).size === seen.length, 'every picture still gets its own palette');
    delete bar.backgroundPalette;
    for (const uri of walls.slice(0, 4))
        before.push(await measure(uri));
    // what is left when Open Bar does nothing at all: GNOME's own work, and the widgets'
    bar.backgroundPalette = () => {};
    const rest = [];
    for (const uri of walls.slice(0, 4))
        rest.push(await measure(uri));
    bar.backgroundPalette = ours;
    note(`still for at most, ms: Open Bar's way ${before.join(', ')}; now ${now.join(', ')}; without it ${rest.join(', ')}`);
    const middle = list => [...list].sort((a, b) => a - b)[1];
    check(middle(now) - middle(rest) < 60, 'Open Bar adds next to nothing');
    await Main.extensionManager.disableExtension('deskwidgets@local');
    await wait(1500);
    check(!Object.hasOwn(bar, 'backgroundPalette') && !Object.hasOwn(bar, 'updatePanelStyle'), 'switched off, Open Bar is as it was');
}
