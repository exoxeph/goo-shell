// What the mouse and the keys do at the edge, where the pods stick out (window.js).
import Gdk from 'gi://Gdk?version=4.0';
import Gtk from 'gi://Gtk?version=4.0';
import {entryMenu} from './entries.js';
import {pitch} from './folds.js';
import {fileTarget} from './grid.js';
import {later, stop} from './popover.js';

export function controls(edge, widget) {
    const capture = controller => {
        controller.set_propagation_phase(Gtk.PropagationPhase.CAPTURE);
        widget.add_controller(controller);
    };
    const motion = new Gtk.EventControllerMotion();
    const hover = row => {
        edge.activity();
        const id = row?.id;
        if (id !== edge.hot) {
            edge.hot = id;
            widget.set_tooltip_text(row?.ridge || row?.cut ? row.name : null);
            edge.draw();
        }
    };
    for (const signal of ['enter', 'motion'])
        motion.connect(signal, (_, x, y) => hover(edge.hit(x, y)));
    motion.connect('leave', () => hover(null));
    capture(motion);

    const keys = new Gtk.EventControllerKey();
    keys.connect('key-pressed', (_, key) => {
        if (key !== Gdk.KEY_Escape) return false;
        // one step back: the menu, then a rename, then the pod
        if (edge.menu || edge.back) {
            edge.menu ? edge.menu.popdown() : edge.back();
            return true;
        }
        edge.press = null;
        edge.endDrop();
        edge.dismiss();
        return true;
    });
    keys.set_propagation_phase(Gtk.PropagationPhase.CAPTURE);
    edge.win.add_controller(keys);
    const wheel = new Gtk.EventControllerScroll({flags: Gtk.EventControllerScrollFlags.VERTICAL});
    wheel.connect('scroll', (_, dx, dy) => {
        if (edge.active && edge.hot === edge.active) return false;
        const smooth = wheel.get_unit() === Gdk.ScrollUnit.SURFACE;
        edge.scroll(smooth ? dy / (edge.slim?.pitch ?? pitch) : Math.sign(dy), smooth);
        return true;
    });
    capture(wheel);

    const menu = new Gtk.GestureClick({button: Gdk.BUTTON_SECONDARY});
    menu.connect('pressed', (_, n, x, y) => {
        const r = edge.hit(x, y);
        if (r && r.id === edge.active) {
            if (edge.back) return; // the name field has its own menu
            let w = edge.editing ? null : widget.pick(x, y, Gtk.PickFlags.DEFAULT);
            while (w && !w.entry) w = w.get_parent();
            if (w) {
                w.entry.choose();
                entryMenu(edge, edge.pods[edge.index], w.entry.item, x, y);
                return;
            }
        }
        if (r && !r.ridge && r.id !== '+') edge.expand(r.id, true);
    });
    capture(menu);
    const gesture = new Gtk.GestureDrag({button: Gdk.BUTTON_PRIMARY});
    // Newer GTK never tells it that a file dragged out was let go, and the next click would be lost.
    edge.settle = () => gesture.reset();
    gesture.connect('drag-begin', (_, x, y) => {
        const r = edge.hit(x, y);
        if (r && r.id === edge.active && !r.tab) {
            gesture.set_state(Gtk.EventSequenceState.DENIED);
            return;
        }
        edge.press = {r, x, y, open: edge.fences?.peeked?.id ?? (r?.tab ? edge.active : null)};
    });
    gesture.connect('drag-update', (_, dx, dy) => {
        const press = edge.press;
        if (!press?.r || press.r.ridge || press.r.id === '+') return;
        if (press.carried || edge.fences && (edge.slim?.right ? -dx : dx) > 50) {
            if (!press.carried) edge.fences.carry(press.r);
            press.carried = true;
            return;
        }
        if (Math.abs(dy) < 8) return;
        press.moved = true;
        const target = edge.hit(edge.rim, press.y + dy);
        if (target?.ridge) edge.roll(target.ridge);
        else edge.rolling = stop(edge.rolling);
        hover(target);
    });
    gesture.connect('drag-end', (_, dx, dy) => {
        const press = edge.press;
        edge.press = null;
        edge.rolling = stop(edge.rolling);
        if (!press) return;
        const r = press.r;
        if (!r) return edge.dismiss();
        if (press.carried) {
            edge.fences.put(r.id, [edge.origin + press.x + dx, press.y + dy]);
        } else if (press.moved) {
            const to = edge.hit(edge.rim, press.y + dy);
            const [from, last] = [r.i, Math.min(to?.i, edge.strip.length - 1)].map(i => edge.pods.indexOf(edge.strip[i]));
            if (to) edge.reorder(from, last);
        } else if (r.ridge) {
            edge.dismiss();
            edge.showIndex(r.i);
            edge.draw();
        } else if (press.open === r.id) {
            edge.dismiss();
        } else {
            edge.expand(r.id);
        }
    });
    gesture.connect('cancel', () => {
        if (edge.press?.carried) edge.fences.put(edge.press.r.id, null);
        edge.press = null;
        edge.rolling = stop(edge.rolling);
    });
    capture(gesture);

    capture(fileTarget(edge, later, stop));
}
