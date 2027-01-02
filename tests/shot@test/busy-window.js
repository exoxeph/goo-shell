#!/usr/bin/env -S gjs -m
// A window that draws something new in every frame, as an app with a spinner or a video does. What the desktop does for each of
// those frames is what it costs in use (cost.js).
import Gtk from 'gi://Gtk?version=4.0';
import GLib from 'gi://GLib';

Gtk.init();
const loop = new GLib.MainLoop(null, false);
// 'whole': all of the window is new each time, as with a video
const whole = ARGV.includes('whole'), place = whole ? Gtk.Align.FILL : Gtk.Align.CENTER;
const area = new Gtk.DrawingArea({width_request: 60, height_request: 60, halign: place, valign: place});
let turn = 0;
area.set_draw_func((_, cr) => {
    if (whole) {
        cr.setSourceRGB(0.5 + Math.sin(turn) / 4, 0.4, 0.4);
        cr.paint();
    }
    cr.arc(30, 30, 20, turn, turn + 4);
    cr.stroke();
    cr.$dispose();
});
area.add_tick_callback(() => {
    turn += 0.1;
    area.queue_draw();
    return true;
});
const window = new Gtk.Window({title: 'Busy window', default_width: 900, default_height: 600, child: area});
if (ARGV.includes('maximized'))
    window.maximize();
window.present();
loop.run();
