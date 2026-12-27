import Gtk from 'gi://Gtk?version=4.0';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {isFree} from './free.js';
import {button, line} from './grid.js';
import {connect, switchTo} from './icons.js';
import {add, filters, isApp, isFile, pod} from './store.js';

const box = () => new Gtk.Box({orientation: Gtk.Orientation.VERTICAL,
    spacing: 8, valign: Gtk.Align.CENTER});

function row(...children) {
    const out = new Gtk.Box({spacing: 6, homogeneous: true});
    for (const child of children) out.append(child);
    return out;
}

export function editor(edge, current, page = 'actions') {
    const cancel = () => edge.dismiss();
    const finish = p => current ? edge.replace(p, true) : edge.create(p);
    const screen = (name, ...children) => {
        const content = box();
        const head = new Gtk.Box({spacing: 8});
        head.append(line(name, 'title'));
        head.append(button('Cancel', cancel));
        content.append(head);
        for (const child of children) content.append(child);
        edge.content(content);
    };
    function namePod(p) {
        const entry = new Gtk.Entry({text: p.name, placeholder_text: 'Name', max_length: 80});
        const submit = () => {
            const name = entry.get_text().trim();
            if (name) finish({...p, name});
        };
        entry.connect('activate', submit);
        screen(current ? 'Rename pod' : 'Name your pod', entry,
            button(current ? 'Save' : 'Create', submit));
        edge.focus = entry;
        entry.grab_focus();
        entry.select_region(0, -1);
    }

    function chooseFolder(done) {
        const dialog = new Gtk.FileChooserNative({title: 'Choose a folder',
            action: Gtk.FileChooserAction.SELECT_FOLDER, modal: true, transient_for: edge.win,
            create_folders: false, accept_label: 'Choose'});
        edge.dialog = dialog;
        dialog.connect('response', (_, response) => {
            const choice = response === Gtk.ResponseType.ACCEPT ? dialog.get_file() : null;
            edge.dialog = null;
            dialog.destroy();
            if (choice && isFile(choice.get_uri())) done(choice);
            else if (choice) screen('Unsupported location', button('Choose folder', () => chooseFolder(done)));
            else cancel();
        });
        dialog.show();
    }

    function kind() {
        const make = (type, name, uri) => {
            const p = pod(current?.id ?? GLib.uuid_string_random(), type, current?.name ?? name, uri);
            if (!current) namePod(p);
            else if (current.kind === type && type !== 'folder') contents(current);
            else contents(p);
        };
        screen(current ? 'Choose contents' : 'New pod',
            button('Folder', () => chooseFolder(f => make('folder', f.get_basename(), f.get_uri()))),
            button('Collection', () => make('collection', 'Collection')),
            button('Recent', () => make('recent', 'Recent')));
    }

    function contents(p) {
        const change = button('Change kind', kind);
        const save = button('Save', () => finish(p));
        const foot = row(change, save);
        const warning = current.kind === 'collection' && p.kind !== current.kind
            ? 'Saving replaces the list of references. Your files stay where they are.' : '';
        if (p.kind === 'folder') {
            const order = Gtk.DropDown.new_from_strings(['Newest first', 'Name']);
            const filter = Gtk.DropDown.new_from_strings(filters);
            order.set_selected(p.sort === 'name' ? 1 : 0);
            filter.set_selected(filters.indexOf(p.filter));
            order.connect('notify::selected', () => { p.sort = order.selected ? 'name' : 'newest'; });
            filter.connect('notify::selected', () => { p.filter = filters[filter.selected]; });
            screen('Folder', line(warning || Gio.File.new_for_uri(p.uri).get_parse_name()),
                button('Choose folder', () => chooseFolder(f => contents({...p, uri: f.get_uri()}))),
                row(order, filter), foot);
        } else if (p.kind === 'collection') {
            const apps = Gio.AppInfo.get_all().filter(a => a.should_show() && isApp('app:' + a.get_id()))
                .sort((a, b) => a.get_display_name().localeCompare(b.get_display_name()));
            const picker = Gtk.DropDown.new_from_strings(apps.map(a => a.get_display_name()));
            picker.set_enable_search(true);
            // long app names are cut short, or they push the buttons off the pod
            const names = new Gtk.SignalListItemFactory();
            names.connect('setup', (_, cell) => cell.set_child(line('', 'filename')));
            names.connect('bind', (_, cell) => cell.get_child().set_label(cell.get_item().get_string()));
            picker.set_factory(names);
            const addApp = button('Add app', () => {
                const app = apps[picker.selected];
                if (app) contents(add(p, ['app:' + app.get_id()]));
            });
            screen('Collection', line(p.items.length + (p.items.length === 1 ? ' item' : ' items') + ' · Drop files on the pod to add more'),
                row(picker, addApp), foot);
        } else {
            screen('Recent', line(warning || 'Shows recently used files. Read only.'), foot);
        }
    }

    // Zorin's (or another) desktop icons instead of all the pods.
    function icons() {
        const status = line('Turns every pod off and your desktop icons on. Files and pods are kept.');
        const go = button('Use desktop icons', () => {
            go.set_sensitive(false);
            status.set_label('Switching…');
            // when it works, this program is ended by it
            switchTo('icons', connect(Gio, GLib)).catch(e => {
                status.set_label(e.message);
                go.set_sensitive(true);
            });
        });
        screen('Use desktop icons?', status, line('Pods come back in Goo Shell settings, under Desktop.'), go);
    }

    if (!current) return kind();
    if (page === 'name') return namePod(current);
    const i = edge.pods.indexOf(current);
    const shift = to => edge.reorder(i, to);
    const up = button('Move up', () => shift(i - 1));
    const down = button('Move down', () => shift(i + 1));
    up.set_sensitive(i > 0);
    down.set_sensitive(i < edge.pods.length - 1);
    screen(current.name || 'Unnamed pod', row(button('Rename', () => namePod(current)),
        button('Change contents', () => contents({...current}))), row(up, down),
    button('Remove pod', () => screen('Remove ' + (current.name || 'this pod') + '?',
        line('Your files stay where they are.'),
        button('Remove pod', () => edge.deletePod(current)))),
    button('Use desktop icons instead', icons));
}

// The first run: the desktop has just been sorted. Keep it, or change it.
export function welcome(edge, answered) {
    const sorted = edge.pods.filter(p => p.takes);
    // in Venom they may all have been pulled off the edge by now: then they were seen
    const first = edge.fences ? sorted.find(p => !isFree(p)) : sorted[0];
    if (!first) return answered();
    const count = sorted.reduce((n, p) => n + p.items.length, 0);
    edge.expand(first.id, true);
    const content = box();
    content.append(line(`Sorted ${count} desktop item${count === 1 ? '' : 's'}`, 'title'));
    content.append(line(`Into ${sorted.length} unnamed pod${sorted.length === 1 ? '' : 's'}. No file was moved.`));
    content.append(line('Right-click a pod to name or change it.'));
    content.append(line('Drag entries from one pod to another.'));
    content.append(row(button('Customise', () => {
        answered();
        editor(edge, edge.pods.find(p => p.id === first.id), 'name');
    }), button('Keep as it is', () => {
        answered();
        edge.dismiss();
    })));
    edge.content(content);
}
