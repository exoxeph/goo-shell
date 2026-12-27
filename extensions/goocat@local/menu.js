// SPDX-License-Identifier: GPL-3.0-or-later
// Right click on the cat: what it is up to, a bed for it, and how to have it quiet.
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

/** Opens a menu on `source`. `rows`: [{text, act}], a row without `act` is only read, null draws a line.
 *  `gone` is told when the menu no longer exists. */
export function openMenu(source, low, rows, gone) {
    const menu = new PopupMenu.PopupMenu(source, 0.5, low ? St.Side.BOTTOM : St.Side.TOP);
    Main.uiGroup.add_child(menu.actor);
    menu.actor.hide();
    const manager = new PopupMenu.PopupMenuManager(source);
    manager.addMenu(menu);
    for (const row of rows) {
        if (!row) {
            menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        } else if (row.act) {
            menu.addAction(row.text, row.act);
        } else {
            menu.addMenuItem(new PopupMenu.PopupMenuItem(row.text, {reactive: false, can_focus: false}));
        }
    }
    // away once it has finished closing, whatever draws that
    let later = 0;
    menu.connect('menu-closed', () => {
        later ||= GLib.timeout_add(GLib.PRIORITY_DEFAULT, 700, () => {
            later = 0;
            menu.destroy();
            return GLib.SOURCE_REMOVE;
        });
    });
    menu.connect('destroy', () => {
        if (later)
            GLib.source_remove(later);
        later = 0;
        gone();
    });
    menu.open();
    return menu;
}
