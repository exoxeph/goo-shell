// SPDX-License-Identifier: GPL-3.0-or-later
// One gear for two sets of settings. Isle's header gear keeps its place; clicking it asks which you
// want. Without Goo Shell it opens Isle's settings directly, as before.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const find = (actor, test) => test(actor) ? actor
    : actor.get_children().reduce((found, child) => found ?? find(child, test), null);

/** Returns a function that puts Isle's own gear back. */
export function oneGear(view, controller) {
    const theirs = find(view, a => a instanceof St.Button && a.accessible_name === 'Settings' &&
        a.has_style_class_name('isle-header-settings') && a.child instanceof St.Icon);
    if (!theirs)
        return () => {};
    const goo = () => {
        const extension = Main.extensionManager.lookup('goo-shell@local');
        return extension?.state === 1 ? extension.stateObj : null;
    };
    const gear = new St.Button({style_class: theirs.style_class, can_focus: true, accessible_name: 'Settings',
        y_align: Clutter.ActorAlign.CENTER,
        child: new St.Icon({gicon: theirs.child.gicon, icon_size: theirs.child.icon_size, opacity: theirs.child.opacity})});
    const choices = new St.BoxLayout({style_class: 'ih-choices', visible: false, y_align: Clutter.ActorAlign.CENTER});
    let later = 0;
    // GNOME shows one add-on settings window at a time, so an open one has to go first.
    const open = run => {
        controller.collapse();
        const windows = global.get_window_actors().map(a => a.meta_window)
            .filter(w => w.get_wm_class()?.includes('org.gnome.Shell.Extensions'));
        windows.forEach(w => w.delete(global.get_current_time()));
        if (later)
            GLib.source_remove(later);
        later = GLib.timeout_add(GLib.PRIORITY_DEFAULT, windows.length ? 600 : 1, () => {
            later = 0;
            run();
            return GLib.SOURCE_REMOVE;
        });
    };
    const reset = () => {
        choices.hide();
        gear.show();
    };
    for (const [title, hint, run] of [['Island', 'Isle settings', () => view.emit('settings-requested')],
        ['Goo Shell', 'Goo Shell settings', () => goo()?.openPreferences()]]) {
        const button = new St.Button({style_class: 'ih-choice', label: title, accessible_name: hint, can_focus: true});
        button.connect('clicked', () => open(run));
        choices.add_child(button);
    }
    gear.connect('clicked', () => {
        if (!goo()) {
            open(() => view.emit('settings-requested'));
            return;
        }
        gear.hide();
        choices.show();
    });
    const parent = theirs.get_parent();
    parent.insert_child_above(gear, theirs);
    parent.insert_child_above(choices, gear);
    theirs.hide();
    const closed = view.connect('notify::mapped', () => view.mapped || reset());
    return () => {
        if (later)
            GLib.source_remove(later);
        later = 0;
        view.disconnect(closed);
        gear.destroy();
        choices.destroy();
        theirs.show();
    };
}
