// One pod in a window of its own (fences.js). To grid.js, menu.js and entries.js it is what the strip is in Lite.
import Cairo from 'cairo';
import Gdk from 'gi://Gdk?version=4.0';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Graphene from 'gi://Graphene';
import Gsk from 'gi://Gsk?version=4.0';
import Gtk from 'gi://Gtk?version=4.0';
import {entryMenu} from './entries.js';
import {FORM, LOOSE, TITLE, clampTo, columns, isFree, place, sizeOf, titleOf} from './free.js';
import {line, noticeBar, tiles} from './grid.js';
import {editor} from './menu.js';
import {Panel} from './skin.js';
import {Spring} from './spring.js';

const ROUND = 18;
const NOTICE = 44;
const SAID = [330, 44];       // how large a message is where a loose file lies, or lay
const rect = (x, y, w, h) => new Graphene.Rect().init(x, y, w, h);
const later = (ms, fn) => GLib.timeout_add(0, ms, () => {
    fn();
    return GLib.SOURCE_REMOVE;
});

/** The pod's body, as high as it is unrolled. */
export const Body = GObject.registerClass(class Body extends Gtk.Widget {
    lay(width, high, colour) {
        Object.assign(this, {wide: width, high, colour});
        const input = new Cairo.Region();
        input.unionRectangle({x: 0, y: 0, width, height: Math.ceil(high)});
        this.input = input;
        this.apply();
        this.queue_draw();
    }

    apply() {
        if (this.input) this.get_native()?.get_surface()?.set_input_region(this.input);
    }

    vfunc_snapshot(s) {
        if (!this.colour) return;
        const box = rect(0, 0, this.wide, this.high);
        s.push_rounded_clip(new Gsk.RoundedRect().init_from_rect(box, ROUND));
        s.append_color(this.colour, box);
        s.pop();
    }
});

export class Fence {
    constructor(fences, id) {
        Object.assign(this, {fences, id, edge: fences.edge, editing: false, shutting: false, size: [0, 0]});
        this.roll = new Spring(1, {stiffness: 180, damping: 19, eps: 0.002});
        this.body = new Body();
        this.panel = new Panel({hexpand: true, vexpand: true});
        const overlay = new Gtk.Overlay({child: this.body});
        overlay.add_overlay(this.panel);
        this.win = new Gtk.ApplicationWindow({application: fences.app, title: `Desk Pod ${id}`, decorated: false, resizable: false,
            css_classes: ['pods'], child: overlay});
        this.win.connect('realize', () => this.win.get_surface().connect_after('layout', () => this.body.apply()));
        this.win.connect('notify::is-active', () => later(80, () => this._left()));
        this.win.add_controller(fences.takes(id));
        this._listen(overlay);
    }

    // what the strip knows
    get active() { return this.id; }
    get pods() { return this.edge.pods; }
    get pod() { return this.pods.find(p => p.id === this.id); }
    get source() { return this.edge.sources.get(this.id); }
    get working() { return this.edge.working; }
    set working(on) { this.edge.working = on; }
    get notice() { return this.edge.notice; }
    set notice(what) { this.edge.notice = what; }
    get exporting() { return this.edge.exporting; }
    set exporting(id) { this.fences.export(id || null); }
    commit(pods) { return this.edge.commit(pods); }
    launch(uri) { this.edge.launch(uri, this.id); }
    renew(id) { this.edge.renew(id); }
    reorder(from, to) { this.edge.reorder(from, to); }
    deletePod(p) { this.edge.deletePod(p); }

    get rolled() { return !!this.pod?.rolled && !this.editing; }
    // a file with nothing around it
    get bare() { return !!(this.pod ?? this.last)?.loose && !this.editing; }
    get told() { return this.edge.notice?.id === this.id && Date.now() < this.edge.notice.until; }

    /** A file is renamed, trashed or back. A loose one that was trashed is remembered, for Undo. */
    follow(change) {
        const {last, pod} = this;
        if (pod?.loose)
            this.last = pod;
        const done = this.edge.follow((pods, seen) => change(!pod && last ? [...pods, {...last, items: []}] : pods, seen));
        if (this.pod)
            this.last = null;
        return done;
    }

    say(id, text, undo) {
        this.edge.say(id, text, undo);
        this.refresh();
        if (this.bare) {        // nothing else is around it, so the message does not stay
            this.quiet = stopped(this.quiet);
            this.quiet = later(undo ? 12000 : 6000, () => {
                this.quiet = 0;
                if (this.told)
                    this.edge.notice = null;
                this.refresh();
            });
        }
    }

    /** Shown at a place, the goo coming from `from`. */
    open(at, from, edit) {
        this.shutting = false;
        this.stay = stopped(this.stay);
        this.at = at;
        this.editing = edit;
        this.roll.reset(this.rolled ? 0 : 1);
        this._fill();
        this._tell('open', {from: from ?? null, loose: this.bare});
        this.win.present();
    }

    /** It is a pod from now on: the goo comes out from between its files. */
    grow(at) {
        this.grown = at;
    }

    /** The goo runs back to `to`; then the desktop says that it is gone. */
    shut(to) {
        this.shutting = true;
        this.menu?.popdown();
        this.fences.tell({do: 'shut', id: this.id, to});
        this.stay = later(5000, () => {
            this.stay = 0;
            this.gone();
        });
    }

    gone() {
        if (!this.shutting)
            return;
        this.stay = stopped(this.stay);
        this.quiet = stopped(this.quiet);
        this.fences.forget(this);
        this.win.destroy();
    }

    /** Its contents may be others now. */
    refresh() {
        if (this.shutting)
            return;
        if (this.last && !this.pod) {       // only its message is left
            if (this.told)
                this._fill();
            else if (!this.working)
                this.shut(null);
        } else if (this.menu)
            this.stale = true;
        else if (!this.editing && this.source && (this.source.count !== undefined || !this.child))      // not while it is read again
            this._fill();
    }

    edit() {
        this.editing = true;
        this._fill();
    }

    rename(p) {
        this.editing = true;
        editor(this, p, 'name');
    }

    replace(p, close = false) {
        if (close)
            this.editing = false;
        const done = this.edge.replace(p);
        this.refresh();
        return done;
    }

    create(p) { return this.edge.create(p); }

    dismiss() {
        if (this.id === '+' || !this.pod) {
            this.edge.dismiss();
        } else {
            this.editing = false;
            this.refresh();
        }
    }

    _fill() {
        if (this.editing) {
            editor(this, this.pod);
        } else {
            this.back = null;
            this.content(this.bare ? this._file() : this._pod());
        }
    }

    content(widget) {
        if (this.child)
            this.panel.remove(this.child);
        this.child = widget;
        const {count} = this.source ?? {}, {pod} = this, lone = this.bare && this._told;
        const notice = lone ? 0 : this._told ? NOTICE : 0;
        const size = this.editing ? FORM : lone ? [SAID[0], SAID[1] + (pod ? LOOSE[1] : 0)] : this.bare ? LOOSE : sizeOf(pod?.kind === 'collection' ? pod.items.length : count || 0);
        this.size = [size[0], size[1] + (this.editing ? 0 : notice)];
        const [pad, top] = this.editing ? [18, 12] : this.bare ? [0, 0] : [12, 6];
        widget.set_size_request(this.size[0] - 2 * pad, this.size[1] - 2 * top);
        this.panel.put(widget, pad, top);
        if (this.edge.debug)
            later(900, () => {
                printerr(`PODS places ${this.id}`);
                this.edge.where(this.win.get_child());
            });
        this.body.set_size_request(...this.size);
        this.win.set_default_size(...this.size);
        const {focus} = this;
        this.focus = null;
        focus?.grab_focus();
        if (this.grown) {
            const at = this.grown;
            this.grown = null;
            this.at = [at[0] - 12, at[1] - TITLE - 2];
            this.edge.commit(place(this.pods, this.id, {at: clampTo(this.at, this.size, this.fences.room)}));
            this._tell('open', {from: [at[0] + LOOSE[0] / 2, at[1] + 28], loose: false});
        }
        this.lie();
        this._draw();
    }

    // the desktop puts it where all of it can be seen
    lie() {
        const {pod} = this;
        if (isFree(pod ?? {}))
            this.at = pod.at;
        this._tell('place');
    }

    _tell(what, more) {
        this.fences.tell({do: what, id: this.id, box: [...clampTo(this.at, [this.size[0], this.rolled ? TITLE : this.size[1]], this.fences.room), ...this.size], ...more});
    }

    // the pod as it is on the desktop: its name, how many there are, and what is in it
    _pod() {
        const {pod, source} = this, {items, count, error} = source;
        const box = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 4});
        const head = new Gtk.Box({spacing: 8, height_request: 28});
        const title = titleOf(pod), name = line(title, 'title');
        name.set_hexpand(false);
        name.set_max_width_chars(16);
        name.set_width_chars(-1);
        name.set_size_request(Math.min(sizeOf(count || 0)[0] - 90, 9 * [...title].length), -1);
        head.append(name);
        const number = line(String(pod.kind === 'collection' ? pod.items.length : count ?? '…'));
        head.append(number);
        if (pod.kind === 'folder') {
            const go = new Gtk.Button({icon_name: 'folder-open-symbolic', tooltip_text: 'Open folder', valign: Gtk.Align.CENTER, css_classes: ['quiet']});
            go.connect('clicked', () => this.launch(pod.uri));
            head.append(go);
        }
        box.append(head);
        if (items.length) {
            box.append(new Gtk.ScrolledWindow({child: tiles(this, source, columns(pod.kind === 'collection' ? pod.items.length : count)).view, vexpand: true,
                hscrollbar_policy: Gtk.PolicyType.NEVER}));
        } else {
            const empty = line(error ? 'Unavailable' : count === undefined ? 'Loading…' : pod.kind === 'collection' ? 'Drop a file here' : 'No items');
            empty.set_xalign(0.5);
            empty.set_vexpand(true);
            box.append(empty);
        }
        const told = noticeBar(this, pod);
        this._told = !!told;
        if (told)
            box.append(told);
        return box;
    }

    _file() {
        const box = new Gtk.Box({css_classes: ['loose'], orientation: Gtk.Orientation.VERTICAL});
        if (this.pod)
            box.append(tiles(this, this.source, 1).view);
        const told = noticeBar(this, this);
        this._told = !!told;
        if (told) {
            // the file stays where it is, whatever is told below it
            box.get_first_child()?.set_halign(Gtk.Align.START);
            box.get_first_child()?.set_size_request(LOOSE[0], -1);
            told.set({margin_start: 14, margin_end: 8, margin_top: 5, margin_bottom: 5});
            box.append(told);
        }
        return box;
    }

    lift(tile, up) {
        tile.set_opacity(up ? 0.25 : 1);
    }

    /** Rolling up or down, a frame at a time. */
    _draw() {
        this.roll.target = this.rolled ? 0 : 1;
        if (!this.edge.animate)
            this.roll.reset(this.roll.target);
        this._paint();
        if (this.roll.settled || this.tick)
            return;
        let last = GLib.get_monotonic_time();
        this.tick = this.win.add_tick_callback((_, clock) => {
            const now = clock.get_frame_time(), done = this.roll.step(Math.max(0, now - last) / 1e6);
            last = now;
            this._paint();
            if (done)
                this.tick = 0;
            return !done;
        });
    }

    _paint() {
        const [w, h] = this.size, high = Math.min(h, TITLE + (h - TITLE) * this.roll.value);
        this.body.lay(w, high, this.bare && !this._told ? null : this.edge.skin.goo);
        this.panel.clip = [0, 0, w, high];
        this.panel.queue_draw();
    }

    showMenu(popover, at) {
        this.menu?.popdown();
        this.menu = popover;
        popover.set_parent(this.win.get_child());
        popover.set_pointing_to(at);
        popover.connect('closed', () => {
            // it may be closing because of a click on one of its buttons: let that finish first
            later(0, () => popover.unparent());
            if (this.menu !== popover)
                return;
            this.menu = null;
            if (this.stale)
                this.refresh();
            this.stale = false;
            later(80, () => this._left());
        });
        popover.popup();
        if (this.edge.debug)
            later(300, () => this.edge.where(popover, popover.get_surface().get_position_x(), popover.get_surface().get_position_y()));
    }

    // someone clicked elsewhere: what was opened beside the strip goes again
    _left() {
        const inList = this.menu || this.win.get_focus()?.get_ancestor(Gtk.Popover.$gtype);
        if (this.fences.peeked === this && !inList && !this.win.is_active && !this.exporting && !this.edge.press && !this.held)
            this.fences.unpeek();
    }

    _listen(widget) {
        const inHead = y => !this.editing && !this.bare && y < TITLE;
        const drag = new Gtk.GestureDrag({button: Gdk.BUTTON_PRIMARY});
        this.settle = () => drag.reset();
        drag.connect('drag-begin', (_, x, y) => {
            this.from = inHead(y) ? [x, y] : null;
        });
        drag.connect('drag-update', (_, dx, dy) => {
            if (!this.from || this.held || Math.hypot(dx, dy) < 5)
                return;
            this.held = true;
            this.fences.tell({do: 'grab', id: this.id, by: this.from});
        });
        const end = () => {
            if (this.held)
                this.fences.tell({do: 'let'});
            this.held = false;
            this.from = null;
        };
        drag.connect('drag-end', end);
        drag.connect('cancel', end);
        widget.add_controller(drag);
        const click = new Gtk.GestureClick({button: Gdk.BUTTON_PRIMARY});
        click.connect('pressed', (_, times, x, y) => {
            if (this.fences.peeked !== this)
                this.fences.unpeek();
            if (times === 2 && inHead(y) && isFree(this.pod ?? {}))
                this.edge.commit(place(this.pods, this.id, {rolled: !this.pod.rolled}));
        });
        widget.add_controller(click);
        const menu = new Gtk.GestureClick({button: Gdk.BUTTON_SECONDARY, propagation_phase: Gtk.PropagationPhase.CAPTURE});
        menu.connect('pressed', (_, times, x, y) => {
            if (this.editing || this.shutting)
                return;
            let at = widget.pick(x, y, Gtk.PickFlags.DEFAULT);
            while (at && !at.entry)
                at = at.get_parent();
            if (at) {
                at.entry.choose();
                entryMenu(this, this.pod, at.entry.item, x, y);
            } else if (!this.bare) {
                this.edit();
            }
        });
        widget.add_controller(menu);
        const keys = new Gtk.EventControllerKey({propagation_phase: Gtk.PropagationPhase.CAPTURE});
        keys.connect('key-pressed', (_, key) => {
            if (key !== Gdk.KEY_Escape)
                return false;
            // one step back: the menu, then what is being changed, then the pod if it was only opened to look
            if (this.menu)
                this.menu.popdown();
            else if (this.back)
                this.back();
            else if (this.editing)
                this.dismiss();
            else
                this.edge.dismiss();
            return true;
        });
        this.win.add_controller(keys);
    }
}

function stopped(timer) {
    if (timer)
        GLib.Source.remove(timer);
    return 0;
}
