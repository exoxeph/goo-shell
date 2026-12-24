// A picture at full size over everything, on the monitor you are on. Click or Escape puts it away.
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

/** `picture` is the one in the note: it carries the file and its pixel size. Gone when that is gone. */
export function showFull(picture) {
    const monitor = Main.layoutManager.currentMonitor;
    const [width, height] = picture.full;
    const fit = Math.min(1, monitor.width * 0.94 / width, monitor.height * 0.9 / height);
    const [w, h] = [Math.round(width * fit), Math.round(height * fit)];
    const cover = new St.Widget({style_class: 'md-full', reactive: true, can_focus: true,
        accessible_name: 'Full picture, Escape closes', x: monitor.x, y: monitor.y,
        width: monitor.width, height: monitor.height});
    cover.add_child(new St.Widget({style: picture.style, width: w, height: h,
        x: Math.round((monitor.width - w) / 2), y: Math.round((monitor.height - h) / 2)}));
    Main.uiGroup.add_child(cover);
    Main.uiGroup.set_child_above_sibling(cover, null);
    const grab = Main.pushModal(cover);
    cover.grab_key_focus();
    let closed = false;
    const close = () => {
        if (closed) return;
        closed = true;
        picture.disconnect(gone);
        Main.sessionMode.disconnect(locked);
        Main.popModal(grab);
        cover.destroy();
    };
    const gone = picture.connect('destroy', close);
    const locked = Main.sessionMode.connect('updated', close);
    cover.connect('button-release-event', () => {
        close();
        return Clutter.EVENT_STOP;
    });
    cover.connect('key-press-event', (_, event) => {
        if (event.get_key_symbol() === Clutter.KEY_Escape) close();
        return Clutter.EVENT_STOP;
    });
    return close;
}
