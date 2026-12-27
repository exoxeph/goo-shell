// SPDX-License-Identifier: GPL-3.0-or-later
// A window of some other app, which writes down what is let go on it.  gjs -m catcher.js <file>
import Gdk from 'gi://Gdk?version=4.0';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';

const app = new Gtk.Application({application_id: 'org.example.Catcher'});
app.connect('activate', () => {
    const win = new Gtk.ApplicationWindow({application: app, title: 'Catcher', default_width: 400, default_height: 300, child: new Gtk.Label({label: 'Let go here'})});
    const drop = Gtk.DropTarget.new(Gdk.FileList.$gtype, Gdk.DragAction.COPY);
    drop.connect('drop', (_, list) => GLib.file_set_contents(ARGV[0], list.get_files().map(f => f.get_uri()).join('\n')));
    win.add_controller(drop);
    win.present();
});
app.run([]);
