import Gtk from 'gi://Gtk?version=4.0';
import Gdk from 'gi://Gdk?version=4.0';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import {thumbnail} from './sources.js';
import {renameEntry, trashEntry} from './entries.js';
import {remove, add, pod, isFile, shorten} from './store.js';

export function button(label, action) {
    const b = new Gtk.Button({label});
    b.connect('clicked', action);
    return b;
}

export function line(label, style = 'sub') {
    return new Gtk.Label({label, xalign: 0, hexpand: true, css_classes: [style],
        ellipsize: Pango.EllipsizeMode.END, max_width_chars: 1, single_line_mode: true});
}

// one file as an icon over its name, or as a line with its size
function tile(lines) {
    if (lines) {
        const row = new Gtk.Box({spacing: 10, valign: Gtk.Align.CENTER, height_request: 20, css_classes: ['tile']});
        row.append(line('', 'filename'));
        row.append(new Gtk.Label({css_classes: ['sub'], xalign: 1}));
        return row;
    }
    const box = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 2,
        valign: Gtk.Align.CENTER, height_request: 66, css_classes: ['tile']});
    box.append(new Gtk.Image({pixel_size: 36}));
    // two lines, so a name can be read
    box.append(new Gtk.Label({css_classes: ['filename'], wrap: true, lines: 2,
        wrap_mode: Pango.WrapMode.WORD_CHAR, ellipsize: Pango.EllipsizeMode.END,
        justify: Gtk.Justification.CENTER, max_width_chars: 11, width_chars: 9}));
    return box;
}

/** What is in a pod, as icons or as `lines`: open, drag out, rename, trash. */
export function tiles(edge, {pod, items}, columns, lines = false) {
    const model = Gtk.StringList.new(items.map(item => item.uri));
    const selection = new Gtk.SingleSelection({model, autoselect: false, can_unselect: true});
    // nothing until you pick something: the Delete key acts on the selection
    selection.set_selected(Gtk.INVALID_LIST_POSITION);
    const selected = () => items[selection.get_selected()];
    const factory = new Gtk.SignalListItemFactory();
    factory.connect('setup', (_, cell) => {
        const shown = tile(lines);
        cell.set_child(shown);
        const drag = new Gtk.DragSource({actions: Gdk.DragAction.COPY});
        drag.connect('prepare', () => {
            const item = items[cell.get_position()];
            if (!item || item.missing) return null;
            const bytes = new GLib.Bytes(new TextEncoder().encode((item.dragUri || item.uri) + '\r\n'));
            return Gdk.ContentProvider.new_for_bytes('text/uri-list', bytes);
        });
        drag.connect('drag-begin', () => {
            edge.exporting = pod.id;
            const looks = new Gtk.WidgetPaintable({widget: shown});
            drag.set_icon(edge.lift ? looks.get_current_image() : looks, 25, 25);      // as it was, not faded like the one that stays
            edge.lift?.(shown, true);
        });
        drag.connect('drag-end', () => {
            edge.exporting = false;
            edge.lift?.(shown, false);
            edge.settle();
        });
        shown.add_controller(drag);
    });
    factory.connect('bind', (_, cell) => {
        const item = items[cell.get_position()];
        const shown = cell.get_child(), image = shown.get_first_child();
        shown.entry = {item, choose: () => selection.set_selected(cell.get_position())};
        shown.set_opacity(item.missing ? .4 : 1);
        shown.set_tooltip_text(item.name + (item.missing ? ' · Unavailable' : ''));
        if (lines) {
            image.set_label(item.name);
            shown.get_last_child().set_label(Number.isFinite(item.size) ? GLib.format_size(item.size) : '');
            return;
        }
        shown.get_last_child().set_label(shorten(item.name, 20));
        if (item.icon) image.set_from_gicon(item.icon);
        else image.set_from_icon_name('text-x-generic');
        if (item.thumbnail) {
            const cancel = shown.cancel = new Gio.Cancellable();
            thumbnail(item.thumbnail, cancel).then(texture => {
                if (!cancel.is_cancelled()) image.set_from_paintable(texture);
            }).catch(() => {}); // cache miss: keep the themed icon
        }
    });
    factory.connect('unbind', (_, cell) => cell.get_child().cancel?.cancel());
    const view = new Gtk.GridView({model: selection, factory, max_columns: columns, min_columns: columns,
        single_click_activate: false, vexpand: true});
    view.connect('activate', (_, i) => {
        if (items[i] && !items[i].missing) edge.launch(items[i].uri);
    });
    const keys = new Gtk.EventControllerKey();
    keys.connect('key-pressed', (_, key, code, state) => {
        const item = selected();
        const held = Gdk.ModifierType.SHIFT_MASK | Gdk.ModifierType.CONTROL_MASK |
            Gdk.ModifierType.ALT_MASK | Gdk.ModifierType.SUPER_MASK;
        if (!item || state & held) return false;
        if (key === Gdk.KEY_F2) renameEntry(edge, pod, item);
        else if (key === Gdk.KEY_Delete || key === Gdk.KEY_KP_Delete) trashEntry(edge, pod, item);
        else return false;
        return true;
    });
    view.add_controller(keys);
    return {view, selection, selected};
}

/** What happened to a file, and Undo; null when there is nothing to tell. */
export function noticeBar(edge, pod) {
    const {notice} = edge;
    if (notice?.id !== pod.id || Date.now() >= notice.until) return null;
    const bar = new Gtk.Box({spacing: 8});
    const text = line(notice.text);
    text.set_tooltip_text(notice.text);
    if (!notice.undo || edge.lift) {
        // an error is read whole, and so is anything in Venom's narrow pods
        text.set_single_line_mode(false);
        text.set_wrap(true);
        text.set_lines(notice.undo ? 2 : 3);
    }
    bar.append(text);
    if (notice.undo) bar.append(button('Undo', () => {
        edge.notice = null;
        notice.undo();
    }));
    return bar;
}

export function grid(edge, source) {
    const {pod, items, count, error} = source;
    const folder = pod.kind === 'folder';
    const collection = pod.kind === 'collection';
    const box = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 4});
    const header = new Gtk.Box({spacing: 8});
    const title = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, hexpand: true});
    const order = pod.sort === 'name' ? 'Name' : 'Newest first';
    const subtitle = folder ? order + (pod.filter === 'All' ? '' : ' · ' + pod.filter) :
        collection ? 'Collection · Drop files to add references' : 'Recent · Read only';
    const summary = count > items.length ? 'First 500 of ' + count : String(count ?? '…');
    const status = line(error || summary + ' · ' + subtitle);
    title.append(pod.name ? line(pod.name, 'title') :
        button('Name this pod', () => edge.rename(pod)));
    title.append(status);
    header.append(title);
    box.append(header);
    const {view, selection, selected} = tiles(edge, source, edge.lines ? 1 : 4, edge.lines);
    if (folder) header.append(button('Open folder', () => edge.launch(pod.uri)));
    if (collection) {
        const del = button('Remove from pod', () => {
            if (selected()) edge.replace(remove(pod, selected().uri));
        });
        del.set_visible(false);
        selection.connect('selection-changed', () => del.set_visible(!!selected()));
        header.append(del);
    }
    header.append(button('×', () => edge.dismiss()));

    if (items.length) {
        box.append(new Gtk.ScrolledWindow({child: view, vexpand: true,
            hscrollbar_policy: Gtk.PolicyType.NEVER}));
    } else {
        const empty = line(error ? 'Unavailable' : count == null ? 'Loading…' :
            collection ? 'Drop a file here or add an app from Change contents.' : 'No items');
        empty.set_xalign(.5);
        empty.set_vexpand(true);
        box.append(empty);
    }
    const notice = noticeBar(edge, pod);
    if (notice) box.append(notice);
    else if (folder) box.append(line('Folder drops are off. Use a collection to keep references.'));
    return box;
}

// COPY is the non-destructive DnD negotiation action. A successful drop
// commits only the incoming URIs to the pod document.
export function fileTarget(edge, later, stop) {
    const copy = Gdk.DragAction.COPY;
    const drop = Gtk.DropTarget.new(Gdk.FileList.$gtype, copy);
    const over = (_, x, y) => {
        const row = edge.hit(x, y);
        if (!row || row.id === edge.exporting) {
            edge.endDrop();
            return 0;
        }
        edge.activity();
        if (row.ridge) {
            edge.dwell = stop(edge.dwell);
            edge.drag = null;
            edge.roll(row.ridge);
            return copy;
        }
        edge.rolling = stop(edge.rolling);
        if (edge.drag?.id !== row.id) {
            edge.dwell = stop(edge.dwell);
            // Keep the source tile alive through an internal drag.
            if (!edge.exporting && row.id !== '+' && edge.active !== row.id)
                edge.dwell = later(600, () => {
                    edge.dwell = 0;
                    edge.expand(row.id);
                });
        }
        edge.drag = {id: row.id, x, y};
        edge.draw();
        return copy;
    };
    drop.connect('enter', over);
    drop.connect('motion', over);
    drop.connect('leave', () => edge.endDrop());
    drop.connect('drop', (_, list, x, y) => {
        const r = edge.hit(x, y);
        edge.endDrop();
        if (!r || r.ridge || edge.exporting === r.id) return false;
        const files = list.get_files();
        const uris = files.map(f => f.get_uri());
        if (!uris.length || !uris.every(isFile)) return false;
        if (r.id === '+') {
            const id = GLib.uuid_string_random();
            if (files.length === 1 && files[0].query_file_type(0, null) === Gio.FileType.DIRECTORY)
                return edge.create(pod(id, 'folder', files[0].get_basename(), uris[0]));
            return edge.create(add(pod(id, 'collection', 'Collection'), uris));
        }
        const p = edge.pods[r.i];
        if (p.kind !== 'collection') {
            if (edge.active !== p.id || edge.editing) edge.expand(p.id);
            return false;
        }
        // from one collection to another: the entry moves (the file never does)
        const from = edge.pods.find(q => q.id === edge.exporting);
        const moved = from?.kind === 'collection';
        if (!edge.commit(edge.pods.map(q => q.id === p.id ? add(p, uris) :
            moved && q.id === from.id ? uris.reduce(remove, q) : q))) return false;
        const state = edge.states.get(p.id);
        state.receive(x, y);
        for (const neighbor of [edge.pods[r.i - 1], edge.pods[r.i + 1]]) {
            const s = edge.states.get(neighbor?.id);
            if (s) s.w.speed = 310;
        }
        edge.draw();
        return true;
    });
    return drop;
}
