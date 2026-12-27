// What you can do to one entry inside an open pod: its right-click menu, F2 and Delete.
import Gtk from 'gi://Gtk?version=4.0';
import Gdk from 'gi://Gdk?version=4.0';
import {button, line} from './grid.js';
import {isApp, putBack, remove, renamed, stem, takeOut} from './store.js';
import {isSpecial, nameOf, rename, restore, trash} from './files.js';

// Why this entry cannot be renamed or trashed, or null when it can.
function refusal(pod, item, renaming) {
    if (pod.kind === 'recent') return 'Recent only shows files. Change them in their own folder.';
    if (isApp(item.uri)) return 'An installed app is only a reference here. Use Remove from pod.';
    if (!item.exists) return 'This file is not available.';
    if (isSpecial(item.uri)) return 'Your desktop needs this folder, so it stays as it is.';
    if (renaming && item.launcher) return 'A launcher shows the name written inside it, so it is not renamed here.';
    return null;
}

export function entryMenu(edge, pod, item, x, y) {
    const box = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 2});
    const popover = new Gtk.Popover({child: box, has_arrow: false, halign: Gtk.Align.START});
    const entry = (label, action) => {
        const b = button(label, () => {
            popover.popdown();
            action();
        });
        b.get_child().set_xalign(0);
        box.append(b);
    };
    if (!item.missing) entry('Open', () => edge.launch(item.uri));
    if (!refusal(pod, item, true)) entry('Rename', () => renameEntry(edge, pod, item));
    if (!refusal(pod, item)) entry('Move to Trash', () => trashEntry(edge, pod, item));
    if (pod.kind === 'collection') {
        if (box.get_first_child()) box.append(new Gtk.Separator());
        entry('Remove from pod, keep file', () => {
            const now = edge.pods.find(p => p.id === pod.id);
            if (now) edge.replace(remove(now, item.uri));
        });
    }
    const why = refusal(pod, item, true);
    if (why) {
        box.append(new Gtk.Label({label: why, wrap: true, xalign: 0, max_width_chars: 26,
            css_classes: ['sub'], margin_start: 10, margin_end: 10, margin_bottom: 4}));
    }
    const at = new Gdk.Rectangle();
    at.x = x;
    at.y = y;
    at.width = at.height = 1;
    edge.showMenu(popover, at);
}

export async function renameEntry(edge, pod, item) {
    const id = pod.id;
    const why = refusal(pod, item, true);
    if (why) return edge.say(id, why);
    let now;
    try {
        now = await nameOf(item.uri);
    } catch (e) {
        return edge.say(id, e.message);
    }
    if (edge.active !== id || edge.editing || edge.working) return;
    const box = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 8, valign: Gtk.Align.CENTER});
    const head = new Gtk.Box({spacing: 8});
    const field = new Gtk.Entry({text: now.name, placeholder_text: 'Name'});
    const status = line('');
    const back = () => {
        edge.editing = false;
        edge.renew(id);
    };
    const save = async () => {
        const name = field.get_text().trim();
        if (edge.working) return;
        if (name === now.name) return back();
        edge.working = true;
        let to;
        try {
            to = await rename(item.uri, name);
            // in the same turn as the answer, before the desktop is looked at again
            if (!edge.follow((pods, seen) => renamed(pods, seen, item.uri, to))) return;
        } catch (e) {
            status.set_label(e.message);
            return;
        } finally {
            edge.working = false;
        }
        if (edge.back === back) back();
        else edge.renew(id);
    };
    field.connect('activate', save);
    head.append(line(now.directory ? 'Rename folder' : 'Rename file', 'title'));
    head.append(button('Cancel', back));
    for (const child of [head, field, status, button('Save', save)]) box.append(child);
    edge.editing = true;
    edge.content(box);
    edge.back = back;
    field.grab_focus_without_selecting();
    field.select_region(0, stem(now.name, now.directory));
}

export async function trashEntry(edge, pod, item) {
    const id = pod.id;
    const why = refusal(pod, item);
    if (why) return edge.say(id, why);
    if (edge.working) return;
    edge.working = true;
    let from, spots, seen;
    try {
        from = await trash(item.uri);
        edge.follow((pods, known) => {
            const out = takeOut(pods, item.uri);
            spots = out.spots;
            seen = known?.includes(item.uri);
            return {pods: out.pods, seen: known?.filter(u => u !== item.uri)};
        });
    } catch (e) {
        return edge.say(id, 'Not moved, and not deleted. ' + e.message);
    } finally {
        edge.working = false;
    }
    edge.say(id, `“${item.name}” is in the Trash.` + (from ? '' : ' Files can restore it.'), from && (() => {
        if (edge.working) return;
        try {
            restore(from, item.uri);
        } catch (e) {
            return edge.say(id, 'Not restored. ' + e.message);
        }
        edge.follow((pods, known) => ({pods: putBack(pods, spots, item.uri),
            seen: seen ? [...known, item.uri] : known}));
        edge.say(id, `“${item.name}” is back.`);
    }));
}
