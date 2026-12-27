import Gtk from 'gi://Gtk?version=4.0';
import Gdk from 'gi://Gdk?version=4.0';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {append} from './log.js';

const log = GLib.getenv('SHOT_OUT') + '/log.txt';
const app = new Gtk.Application({flags: Gio.ApplicationFlags.NON_UNIQUE});
app.connect('activate', () => {
    const label = new Gtk.Label({label: 'Drop a file here'});
    const win = new Gtk.ApplicationWindow({application: app, title: 'Pods peer',
        default_width: 260, default_height: 150, child: label});
    const source = new Gtk.DragSource({actions: Gdk.DragAction.COPY});
    let first = true;
    source.connect('prepare', () => {
        const name = first ? 'notes.txt' : 'other file.txt';
        const uri = Gio.File.new_for_path(GLib.get_home_dir() + '/Downloads/' + name).get_uri();
        const bytes = new GLib.Bytes(new TextEncoder().encode(uri + '\r\n'));
        return Gdk.ContentProvider.new_for_bytes('text/uri-list', bytes);
    });
    source.connect('drag-end', () => { first = false; });
    label.add_controller(source);
    const target = Gtk.DropTarget.new(Gdk.FileList.$gtype, Gdk.DragAction.COPY);
    target.connect('drop', (_, list) => {
        const path = list.get_files()[0].get_path();
        append(log, 'received ' + path);
        label.set_label('Received ' + GLib.path_get_basename(path));
        return true;
    });
    label.add_controller(target);
    win.present();
});
app.run([]);
