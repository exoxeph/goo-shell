// SPDX-License-Identifier: GPL-3.0-or-later
// Where the desktop's own icons most likely are, so a new widget does not start on top of them. Ubuntu's and Zorin's icon
// add-ons (both DING) fill a grid from one corner, column by column, and do not tell anyone where an icon is.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {iconCells} from './positions.js';

const ICONS = {
    'ding@rastersoft.com': 'org.gnome.shell.extensions.ding',
    'zorin-desktop-icons@zorinos.com': 'org.gnome.shell.extensions.zorin-desktop-icons',
};

function count(settings) {
    let n = settings.get_boolean('show-home') + settings.get_boolean('show-trash');
    const path = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DESKTOP);
    if (!path)
        return n;
    const files = Gio.File.new_for_path(path).enumerate_children('standard::name,standard::is-hidden', 0, null);
    for (let info; (info = files.next_file(null));)
        n += !info.get_is_hidden();
    files.close(null);
    return n;
}

/** Rectangles inside an area of `width` × `height`, or none when there are no icons on the desktop. */
export function iconRects(width, height) {
    try {
        for (const [uuid, schema] of Object.entries(ICONS)) {
            const extension = Main.extensionManager.lookup(uuid);
            if (extension?.state !== 1)
                continue;
            const settings = extension.stateObj.getSettings(schema);
            return iconCells(width, height, count(settings), settings.get_string('icon-size'), settings.get_string('start-corner'));
        }
    } catch (e) {
        console.log(`deskwidgets: desktop icons not counted: ${e.message}`);
    }
    return [];
}
