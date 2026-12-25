import Gtk from 'gi://Gtk?version=4.0';
import Gdk from 'gi://Gdk?version=4.0';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {Spring, Motion, LIFE, advance} from './springs.js';
import {capacity, reveal, clamp, pitch, layout} from './folds.js';
import {Skin, Panel, style} from './skin.js';
import {Source} from './sources.js';
import {move} from './store.js';
import {grid, line, fileTarget} from './grid.js';
import {editor} from './menu.js';
import {entryMenu} from './entries.js';
import {open} from './sources.js';

const later = (ms, fn) => GLib.timeout_add(0, ms, () => {
    fn();
    return GLib.SOURCE_REMOVE;
});
const stop = timer => { if (timer) GLib.Source.remove(timer); return 0; };

export class Edge {
    constructor(app, height, pods, save, accent) {
        this.height = height;
        this.pods = pods;
        this.save = save;
        this.debug = !!GLib.getenv('GOO_PODS_DEBUG');
        this.sources = new Map();
        this.states = new Map();
        this.alpha = new Spring(1, LIFE);
        this.offset = 0;
        this.win = new Gtk.ApplicationWindow({application: app, title: 'Desk Pods',
            decorated: false, resizable: false, default_width: 460, default_height: height});
        style(this.win, accent);
        this.skin = new Skin({width_request: 460, height_request: height});
        this.skin.setAccent(accent);
        this.panel = new Panel({hexpand: true, vexpand: true});
        const overlay = new Gtk.Overlay({child: this.skin});
        overlay.add_overlay(this.panel);
        this.win.set_child(overlay);
        this.settings = Gtk.Settings.get_default();
        this.settings.connect('notify::gtk-enable-animations', () => this.draw());
        this.controls(overlay);
        // A click elsewhere never reaches this window (its empty parts let clicks through): losing focus says so.
        // A list opened inside the pod takes focus too, so look again a moment later.
        this.focusChanged = () => later(80, () => {
            const inList = this.menu || this.win.get_focus()?.get_ancestor(Gtk.Popover.$gtype);
            if (this.debug && !this.win.is_active) printerr('PODS focus lost, in list ' + !!inList);
            if (!inList && !this.win.is_active && !this.drag && !this.press && !this.exporting) this.dismiss();
        });
        this.win.connect('notify::is-active', this.focusChanged);
        this.sync();
        this.activity();
        this.draw();
        this.win.connect('realize', () => {
            const surface = this.win.get_surface();
            surface.connect_after('layout', () => this.skin.apply());
            this.skin.apply();
            if (this.debug) {
                let frames = 0;
                surface.get_frame_clock().connect('after-paint', () => { frames++; });
                GLib.timeout_add(0, 500, () => {
                    printerr('PODS frames ' + frames + ' snapshots ' + (this.skin.frames || 0));
                    return GLib.SOURCE_CONTINUE;
                });
            }
        });
        this.win.present();
    }

    get animate() { return this.settings.gtk_enable_animations; }
    get index() { return this.active === '+' ? this.pods.length : this.pods.findIndex(p => p.id === this.active); }
    get total() { return this.pods.length + Number(this.active === '+'); }

    resize(height) {
        if (height === this.height) return;
        this.height = height;
        this.skin.set_size_request(460, height);
        this.win.set_default_size(460, height);
        this.showIndex(this.index);
        this.draw();
    }

    showIndex(i) {
        const n = this.total;
        const slots = capacity(this.height, n, !!this.active);
        this.offset = i < 0 ? clamp(Math.round(this.offset), 0, n - slots)
            : reveal(Math.round(this.offset), slots, n, i);
        if (this.debug) printerr('PODS offset ' + this.offset);
    }

    activity() {
        this.idle = false;
        stop(this.sleep);
        this.sleep = later(20000, () => {
            this.sleep = 0;
            if (!this.active && !this.hot && !this.drag) {
                this.idle = true;
                this.draw();
            }
        });
    }

    sync() {
        for (const [id, src] of this.sources) {
            if (this.pods.includes(src.pod)) continue;
            src.dispose();
            this.sources.delete(id);
        }
        for (const p of this.pods) {
            if (this.sources.has(p.id)) continue;
            const src = new Source(p, () => {
                // the entry menu stays put; its pod is shown afresh when it closes
                if (this.menu) this.stale = true;
                else if (this.active === p.id && !this.editing)
                    this.content(grid(this, src));
                this.draw();
            });
            this.sources.set(p.id, src);
        }
    }

    commit(pods) {
        try {
            this.save(pods);
        } catch (e) {
            console.error(e);
            if (this.active) this.content(line('Could not save pods. ' + e.message));
            return false;
        }
        this.pods = pods;
        this.sync();
        return true;
    }

    rename(p) {
        this.editing = true;
        editor(this, p, 'name');
    }

    replace(p, close = false) {
        if (!this.commit(this.pods.map(old => old.id === p.id ? p : old))) return false;
        if (close) this.dismiss();
        else if (this.active === p.id && !this.editing) this.content(grid(this, this.sources.get(p.id)));
        this.draw();
        return true;
    }

    create(p) {
        const origin = this.rows.find(r => r.id === '+')?.y ?? this.height / 2;
        if (!this.commit([...this.pods, p])) return false;
        this.dismiss();
        this.showIndex(this.pods.length - 1);
        const state = this.state(p.id, {y: origin, w: 12, h: 12});
        state.sprout(origin);
        this.draw();
        return true;
    }

    deletePod(p) {
        if (this.commit(this.pods.filter(other => other !== p))) this.dismiss();
    }

    reorder(from, to) {
        if (!this.commit(move(this.pods, from, to))) return;
        this.dismiss();
        this.showIndex(to);
        this.draw();
    }

    launch(uri) {
        const id = this.active;
        open(uri).catch(e => this.say(id, e.message));
    }

    // A line under a pod's entries, for a minute: what happened to a file, and Undo.
    say(id, text, undo) {
        this.notice = {id, text, undo, until: Date.now() + 60000};
        this.renew(id);
    }

    renew(id) {
        this.sources.get(id)?.load();
    }

    showMenu(popover, at) {
        this.menu?.popdown();
        this.menu = popover;
        popover.set_parent(this.win.get_child());
        popover.set_pointing_to(at);
        popover.connect('closed', () => {
            // it may be closing because of a click on one of its buttons: let that finish first
            later(0, () => popover.unparent());
            if (this.menu !== popover) return;
            this.menu = null;
            if (this.stale && this.active && !this.editing)
                this.content(grid(this, this.sources.get(this.active)));
            this.stale = false;
            this.focusChanged();
        });
        popover.popup();
        if (this.debug) later(300, () => {
            const p = popover.get_surface();
            this.where(popover, p.get_position_x(), p.get_position_y());
        });
    }

    // Tests ask where the buttons and entries are.
    where(root, dx = 0, dy = 0) {
        const visit = w => {
            const name = w instanceof Gtk.Button ? w.get_label() : w instanceof Gtk.Entry ? 'entry' : w.entry?.item.name;
            if (name) {
                const [ok, b] = w.compute_bounds(root);
                if (ok) printerr(`PODS at ${Math.round(dx + b.get_x() + b.get_width() / 2)} ${Math.round(dy + b.get_y() + b.get_height() / 2)} ${name}`);
            }
            for (let c = w.get_first_child(); c; c = c.get_next_sibling()) visit(c);
        };
        visit(root);
    }

    content(widget) {
        this.focus = this.back = null;
        if (this.debug) {
            stop(this.asked);
            this.asked = later(900, () => {
                this.asked = 0;
                printerr('PODS places');
                this.where(this.win.get_child());
            });
        }
        if (this.child) this.panel.remove(this.child);
        this.child = widget;
        widget.set_size_request(390, 258);
        this.panel.put(widget, 18, 0);
        this.draw();
    }

    expand(id, edit = false) {
        this.activity();
        this.snap = stop(this.snap);
        this.flinch = stop(this.flinch);
        this.active = id;
        this.closing = null;
        if (this.debug) printerr('PODS open ' + id);
        this.editing = edit || id === '+';
        this.showIndex(this.index);
        if (this.animate) {
            this.flinch = later(70, () => { this.flinch = 0; this.draw(); });
        }
        if (this.editing) editor(this, this.pods[this.index]);
        else {
            const source = this.sources.get(id);
            if (source.pod.kind === 'collection' || source.error) source.load();
            this.content(grid(this, source));
        }
        this.draw();
    }

    dismiss() {
        if (this.dialog || !this.active) return;
        this.activity();
        const i = this.index;
        this.closing = this.active;
        if (this.debug) printerr('PODS closed');
        this.active = this.hot = this.focus = this.back = null;
        this.menu?.popdown();
        this.editing = false;
        this.flinch = stop(this.flinch);
        this.showIndex(Math.min(i, this.pods.length - 1));
        this.draw();
    }

    state(id, r) {
        if (!this.states.has(id))
            this.states.set(id, new Motion(r));
        return this.states.get(id);
    }

    draw() {
        const moving = this.paint(0);
        if (!moving || this.tick) return;
        let last = GLib.get_monotonic_time();
        const gaps = [];
        this.tick = this.win.add_tick_callback((_, clock) => {
            const now = clock.get_frame_time();
            if (this.debug && gaps.push((now - last) / 1000) && gaps.length > 1000) gaps.shift();
            const busy = this.paint(Math.max(0, now - last) / 1e6);
            last = now;
            if (!busy) {
                this.tick = 0;
                // the first gap is the wait for the first frame, not a frame
                if (this.debug) printerr('PODS gaps ' + gaps.slice(1).map(g => g.toFixed(1)).join(' '));
            }
            return busy;
        });
    }

    paint(dt) {
        const open = this.index;
        const rows = layout(this.height, this.total, this.offset, open)
            .filter(r => r.i <= this.pods.length);
        const live = new Set();
        const hover = this.pods.findIndex(p => p.id === this.hot);
        this.alpha.target = this.idle ? .7 : 1;
        let moving = advance([this.alpha], dt, this.animate);
        for (const r of rows) {
            const p = this.pods[r.i];
            r.id = p?.id ?? '+';
            live.add(r.id);
            r.name = p?.name;
            r.takes = p?.takes;
            r.count = this.sources.get(r.id)?.count;
            if (p?.kind === 'collection') r.count = p.items.length;
            const s = this.state(r.id, r);
            const active = r.id === this.active;
            r.hot = r.id === this.hot;
            const dragging = r.id === this.drag?.id;
            if (dragging && !r.ridge) r.mouth = this.drag.y;
            const neighbor = hover >= 0 && Math.abs(hover - r.i) === 1;
            r.room = r.hot && !r.ridge ? this.skin.roomFor(r.name) : 0;
            moving = s.pose(r, {active, flinch: this.flinch, closing: this.closing === r.id,
                dragging, idle: this.idle, neighbor}, dt, this.animate) || moving;
            // stays a widened pod (not an opening one) until it has shrunk back
            s.naming = !active && this.closing !== r.id && (r.room > 0 || (s.naming && r.w > 76));
            r.naming = s.naming;
        }
        for (const id of this.states.keys())
            if (!live.has(id)) this.states.delete(id);
        this.rows = rows.sort((a, b) => a.y - b.y);
        this.skin.update(rows, this.height, this.alpha.value);
        const body = rows.find(r => r.id === (this.active || this.closing));
        const opacity = body ? clamp((body.w - 365) / 65, 0, 1) : 0;
        this.panel.set_visible(opacity > 0);
        this.panel.set_can_target(!!this.active);
        if (!opacity && this.closing) {
            this.closing = null;
            if (this.child) this.panel.remove(this.child);
            this.child = null;
        }
        if (opacity && this.child) {
            this.panel.clip = [12, body.y - body.h / 2 + 9, body.w - 30, body.h - 18];
            this.panel.move(this.child, 18, Math.round(body.y - 129));
            this.panel.set_opacity(opacity);
            this.panel.queue_draw();
            if (this.focus && opacity === 1) {
                this.focus.grab_focus();
                this.focus = null;
            }
        }
        return moving;
    }

    hit(x, y) {
        return this.rows.find(r => Math.abs(r.y - y) <= r.h / 2 + (r.ridge ? 1 : 4) && x <= r.w + 3);
    }

    scroll(delta, smooth = false) {
        if (this.active) this.dismiss();
        const n = this.pods.length;
        this.activity();
        this.snap = stop(this.snap);
        this.offset = clamp(this.offset + delta, 0, n - capacity(this.height, n));
        if (this.debug) printerr('PODS offset ' + this.offset);
        if (smooth) {
            this.snap = later(130, () => {
                this.snap = 0;
                this.offset = Math.round(this.offset);
                this.draw();
            });
        }
        this.draw();
    }

    controls(widget) {
        const capture = controller => {
            controller.set_propagation_phase(Gtk.PropagationPhase.CAPTURE);
            widget.add_controller(controller);
        };
        const motion = new Gtk.EventControllerMotion();
        const hover = row => {
            this.activity();
            const id = row?.id;
            if (id !== this.hot) {
                this.hot = id;
                widget.set_tooltip_text(row?.ridge ? row.name : null);
                this.draw();
            }
        };
        for (const signal of ['enter', 'motion'])
            motion.connect(signal, (_, x, y) => hover(this.hit(x, y)));
        motion.connect('leave', () => hover(null));
        capture(motion);

        const keys = new Gtk.EventControllerKey();
        keys.connect('key-pressed', (_, key) => {
            if (key !== Gdk.KEY_Escape) return false;
            // one step back: the menu, then a rename, then the pod
            if (this.menu || this.back) {
                this.menu ? this.menu.popdown() : this.back();
                return true;
            }
            this.press = null;
            this.endDrop();
            this.dismiss();
            return true;
        });
        keys.set_propagation_phase(Gtk.PropagationPhase.CAPTURE);
        this.win.add_controller(keys);
        const wheel = new Gtk.EventControllerScroll({flags: Gtk.EventControllerScrollFlags.VERTICAL});
        wheel.connect('scroll', (_, dx, dy) => {
            if (this.active && this.hot === this.active) return false;
            const smooth = wheel.get_unit() === Gdk.ScrollUnit.SURFACE;
            this.scroll(smooth ? dy / pitch : Math.sign(dy), smooth);
            return true;
        });
        capture(wheel);

        const menu = new Gtk.GestureClick({button: Gdk.BUTTON_SECONDARY});
        menu.connect('pressed', (_, n, x, y) => {
            const r = this.hit(x, y);
            if (r && r.id === this.active) {
                if (this.back) return; // the name field has its own menu
                let w = this.editing ? null : widget.pick(x, y, Gtk.PickFlags.DEFAULT);
                while (w && !w.entry) w = w.get_parent();
                if (w) {
                    w.entry.choose();
                    entryMenu(this, this.pods[this.index], w.entry.item, x, y);
                    return;
                }
            }
            if (r && !r.ridge && r.id !== '+') this.expand(r.id, true);
        });
        capture(menu);
        const gesture = new Gtk.GestureDrag({button: Gdk.BUTTON_PRIMARY});
        // Newer GTK never tells it that a file dragged out was let go, and the next click would be lost.
        this.settle = () => gesture.reset();
        gesture.connect('drag-begin', (_, x, y) => {
            const r = this.hit(x, y);
            if (r && r.id === this.active) {
                gesture.set_state(Gtk.EventSequenceState.DENIED);
                return;
            }
            this.press = {r, x, y};
        });
        gesture.connect('drag-update', (_, dx, dy) => {
            const press = this.press;
            if (!press?.r || press.r.ridge || press.r.id === '+' || Math.abs(dy) < 8) return;
            press.moved = true;
            const target = this.hit(2, press.y + dy);
            if (target?.ridge) this.roll(target.ridge);
            else this.rolling = stop(this.rolling);
            hover(target);
        });
        gesture.connect('drag-end', (_, dx, dy) => {
            const press = this.press;
            this.press = null;
            this.rolling = stop(this.rolling);
            if (!press) return;
            const r = press.r;
            if (!r) return this.dismiss();
            if (press.moved) {
                const to = this.hit(2, press.y + dy);
                if (to) this.reorder(r.i, Math.min(to.i, this.pods.length - 1));
            } else if (r.ridge) {
                this.dismiss();
                this.showIndex(r.i);
                this.draw();
            } else {
                this.expand(r.id);
            }
        });
        gesture.connect('cancel', () => {
            this.press = null;
            this.rolling = stop(this.rolling);
        });
        capture(gesture);

        capture(fileTarget(this, later, stop));
    }

    roll(direction) {
        if (this.rolling && this.direction === direction) return;
        stop(this.rolling);
        this.direction = direction;
        this.rolling = GLib.timeout_add(0, 350, () => {
            this.scroll(direction);
            return GLib.SOURCE_CONTINUE;
        });
    }

    endDrop() {
        this.rolling = stop(this.rolling);
        this.dwell = stop(this.dwell);
        if (this.drag) {
            this.drag = null;
            this.draw();
        }
    }
}
