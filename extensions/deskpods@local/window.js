import Gtk from 'gi://Gtk?version=4.0';
import GLib from 'gi://GLib';
import {Motion, advance} from './motion.js';
import {LIFE, Spring} from './spring.js';
import {capacity, reveal, clamp, layout} from './folds.js';
import {Skin, Panel, original, style} from './skin.js';
import {Slim, sheet} from './slim.js';
import {Source, open} from './sources.js';
import {isFree, tidy} from './free.js';
import {SHAPES} from './slim-shape.js';
import {Fences} from './fences.js';
import {move} from './store.js';
import {controls} from './controls.js';
import {grid, line} from './grid.js';
import {editor} from './menu.js';
import {later, popUp, stop} from './popover.js';

// what is in a pod; not its name or its place
const shows = ({kind, uri, items, sort, filter}) => JSON.stringify([kind, uri, items, sort, filter]);

export class Edge {
    /** `tell`: Venom, where every open pod is a window of its own that the desktop is told about; none in Lite. `dress`: wear(). */
    constructor(app, [width, height], pods, save, accent, light, tell, dress) {
        Object.assign(this, {width, height, accent, light});
        this.pods = pods;
        this.save = save;
        this.debug = !!GLib.getenv('GOO_PODS_DEBUG');
        this.fences = tell ? new Fences(this, app, [width, height], tell) : null;
        this.sources = new Map();
        this.states = new Map();
        this.alpha = new Spring(1, LIFE);
        this.offset = 0;
        this.win = new Gtk.ApplicationWindow({application: app, title: 'Desk Pods',
            decorated: false, resizable: false, css_classes: ['pods']});
        this.panel = new Panel({hexpand: true, vexpand: true});
        const overlay = this.overlay = new Gtk.Overlay();
        overlay.add_overlay(this.panel);
        this.win.set_child(overlay);
        this.settings = Gtk.Settings.get_default();
        this.settings.connect('notify::gtk-enable-animations', () => this.draw());
        controls(this, overlay);
        // A click elsewhere never reaches this window (its empty parts let clicks through): losing focus says so.
        // A list opened inside the pod takes focus too, so look again a moment later.
        this.focusChanged = () => later(80, () => {
            const inList = this.menu || this.win.get_focus()?.get_ancestor(Gtk.Popover.$gtype);
            if (this.fences) return;        // they mind their own
            if (this.debug && !this.win.is_active) printerr('PODS focus lost, in list ' + !!inList);
            if (!inList && !this.win.is_active && !this.drag && !this.press && !this.exporting) this.dismiss();
        });
        this.win.connect('notify::is-active', this.focusChanged);
        this.sync();
        this.wear(dress);
        this.activity();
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
        this.fences?.sync();
    }

    /** The pods at the edge: in Venom others stand on the desktop. */
    get strip() { return this.fences ? this.pods.filter(p => !isFree(p) && p.id !== this.carried) : this.pods; }
    get animate() { return this.settings.gtk_enable_animations; }
    get index() { return this.active === '+' ? this.strip.length : this.strip.findIndex(p => p.id === this.active); }
    get total() { return this.strip.length + Number(this.active === '+'); }

    /** The slim pods' drawing, in a look; none in Original. */
    get slim() { return this.skin instanceof Slim ? this.skin : null; }
    /** Whether files are lines of text. */
    get lines() { return !!this.slim?.plain; }
    /** Where the window begins on the desktop, and a place in it at the edge. */
    get origin() { return this.slim?.right ? this.width - this.slim.wide : 0; }
    get rim() { return this.slim?.right ? this.slim.wide - 2 : 2; }

    // under the mouse, or written in: another look has to wait
    get busy() { return !!(this.drag || this.exporting || this.press || this.menu || this.dialog || this.editing || this.working || this.carried); }

    /** `dress`: the look of the wallpaper ({skin, pods, side, colors, glass}), or null for Original. */
    wear(dress) {
        stop(this.waits);
        this.waits = 0;
        if (this.skin && this.busy) {
            this.waits = later(400, () => {
                this.waits = 0;
                this.wear(dress);
            });
            return;
        }
        const slim = dress?.colors && Object.hasOwn(SHAPES, dress.skin);
        this.dismiss();
        // nothing of the old look closes any more
        if (this.closing && this.child) {
            this.panel.remove(this.child);
            this.child = null;
        }
        this.closing = this.hot = null;
        this.unstyle?.();
        this.unstyle = style(this.win.get_display(), slim ? sheet(dress) : original(this.accent, this.light));
        this.off = dress?.pods === false;
        this.skin = slim ? new Slim() : new Skin();
        if (slim)
            this.skin.wear(this, dress);
        else
            this.skin.paint(this.accent, this.light);
        this.overlay.set_child(this.skin);
        this.panel.clip = null;
        this.states.clear();
        this.offset = 0;
        this.measure();
        this.fences?.wear();
        this.draw();
    }

    measure() {
        const wide = this.slim?.wide ?? 460;
        this.skin.set_size_request(wide, this.height);
        this.win.set_default_size(wide, this.height);
        this.showIndex(this.index);
    }

    resize(width, height) {
        this.width = width;
        this.fences?.resize([width, height]);
        if (height === this.height) return;
        this.height = height;
        this.measure();
        this.draw();
    }

    // how many pods there is room for
    slots(n) { return this.slim?.capacity(this.height, n) ?? capacity(this.height, n, !!this.active); }

    showIndex(i) {
        const n = this.slim ? this.strip.length : this.total, slots = this.slots(n);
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
            const now = this.pods.find(p => p.id === id);
            if (now && shows(now) === shows(src.pod)) {
                src.pod = now;
                continue;
            }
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
                this.fences?.refresh(p.id);
                this.draw();
            });
            this.sources.set(p.id, src);
        }
    }

    commit(pods) {
        pods = tidy(pods);
        try {
            this.save(pods);
        } catch (e) {
            console.error(e);
            const text = 'Could not save pods. ' + e.message;
            this.fences?.failed(text);
            if (this.active) this.content(line(text));
            return false;
        }
        this.pods = pods;
        this.sync();
        this.fences?.sync();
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
        this.showIndex(this.strip.length - 1);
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
        this.showIndex(this.strip.findIndex(p => p.id === this.pods[to]?.id));
        this.draw();
    }

    launch(uri, id = this.active) {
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
        popUp(this, popover, at, () => {
            if (this.stale && this.active && !this.editing)
                this.content(grid(this, this.sources.get(this.active)));
            this.stale = false;
            this.focusChanged();
        }, this.debug && ((...at) => this.where(...at)));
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
        if (this.fences) return this.fences.peeked?.content(widget);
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
        if (this.fences) return this.fences.peek(id, edit);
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
        if (this.fences) return this.fences.unpeek();
        if (this.dialog || !this.active) return;
        this.activity();
        const i = this.index;
        this.closing = this.active;
        if (this.debug) printerr('PODS closed');
        this.active = this.hot = this.focus = this.back = null;
        this.menu?.popdown();
        this.editing = false;
        this.flinch = stop(this.flinch);
        this.showIndex(Math.min(i, this.strip.length - 1));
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
        if (this.slim) return this.slim.paint(dt);
        const open = this.index;
        const {strip} = this;
        const rows = layout(this.height, this.total, this.offset, open)
            .filter(r => r.i <= strip.length);
        const live = new Set();
        const hot = this.fences?.peeked?.id ?? this.hot;
        const hover = strip.findIndex(p => p.id === hot);
        this.alpha.target = this.idle ? .7 : 1;
        let moving = advance([this.alpha], dt, this.animate);
        for (const r of rows) {
            const p = strip[r.i];
            r.id = p?.id ?? '+';
            live.add(r.id);
            r.name = p?.name;
            r.takes = p?.takes;
            r.count = this.sources.get(r.id)?.count;
            if (p?.kind === 'collection') r.count = p.items.length;
            const s = this.state(r.id, r);
            const active = r.id === this.active;
            r.hot = r.id === hot;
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
        this.skin.update(rows, this.height, this.alpha.value, this.off);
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
        if (this.slim) return this.slim.hit(x, y);
        return this.rows.find(r => Math.abs(r.y - y) <= r.h / 2 + (r.ridge ? 1 : 4) && x <= r.w + 3);
    }

    scroll(delta, smooth = false) {
        if (this.active) this.dismiss();
        const n = this.strip.length;
        this.activity();
        this.snap = stop(this.snap);
        this.offset = clamp(this.offset + delta, 0, n - this.slots(n));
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
