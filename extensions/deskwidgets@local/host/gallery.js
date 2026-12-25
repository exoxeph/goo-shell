// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Signals} from '../signals.js';
import {VERTICAL} from '../box.js';
import {discover, iconFor} from './catalog.js';
import {widgetAnchor} from './anchor.js';
import {islandRect} from '../dashboard/growth.js';
import {Notch} from './notch.js';
import {naturalHeight} from '../grid.js';
import {smallWallpaper} from './wallpaper.js';

function box(parent, vertical = false, style_class = 'dw-gallery-row') {
    const actor = new St.BoxLayout({style_class, ...(vertical && VERTICAL)});
    parent.add_child(actor);
    return actor;
}

function label(parent, text, style_class = 'dw-subtitle') {
    const actor = new St.Label({text, style_class});
    parent.add_child(actor);
    return actor;
}

const textChoice = (parent, name) => label(parent, name, 'dw-option');

function button(parent, text, action, selected = false) {
    const actor = new St.Button({label: text, can_focus: true, style_class: 'dw-choice'});
    actor.selectedChoice = selected;
    if (selected)
        actor.style = 'background-color: ' + parent.accent + '; color: black; font-weight: bold;';
    actor.connect('clicked', action);
    parent.add_child(actor);
    return actor;
}

function scroll(parent, width, height) {
    const frame = new St.ScrollView({width, height, overlay_scrollbars: true});
    parent.add_child(frame);
    const inner = new St.BoxLayout({...VERTICAL, style_class: 'dw-gallery-row'});
    if (frame.set_child)
        frame.set_child(inner);
    else
        frame.add_actor(inner);
    return inner;
}

export class Gallery {
    signals = new Signals();

    constructor(host) {
        this.host = host;
        this.warm();
    }

    /** Has the preview picture ready before the gallery is first opened. */
    warm() {
        const path = this.host.extension.looks.current;
        smallWallpaper(path).then(small => {
            this.wallpaper = small;
        });
    }

    open(id, origin = null) {
        this.close(true);
        if (this.host.sharing || this.host.idle)
            return;
        this.warm();
        this.origin = origin;
        this.closing = false;
        this.settingsOpen = false;
        origin?.tab.add_style_pseudo_class('active');
        origin?.tint();
        const host = this.host;
        host.catalog = discover(host.root, host.userRoot);
        const monitor = Main.layoutManager.primaryMonitor;
        const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const edgeRect = () => {
            const edge = widgetAnchor(scale);
            if (origin?.row.mapped) {
                const [, y] = origin.row.get_transformed_position();
                edge[3] = y + origin.row.height + 6 * scale;
            }
            return edge;
        };
        const anchor = edgeRect();
        const top = anchor[3];
        const root = this.root = new St.Widget({reactive: true, can_focus: true,
            layout_manager: new Clutter.FixedLayout(), width: global.stage.width, height: global.stage.height});
        Main.uiGroup.add_child(root);
        // NORMAL keeps the screenshot shortcuts working while the gallery is open
        this.grab = Main.pushModal(root, {actionMode: Shell.ActionMode.NORMAL});
        this.dim();
        // Escape and the arrow keys go to the gallery, not to whatever was focused before it
        root.grab_key_focus();
        // GNOME 51 dropped get_seat_state
        if (this.grab.get_seat_state?.() === 0)
            return this.close(true);
        root.connect('key-press-event', (_, event) => {
            if (event.get_key_symbol() !== Clutter.KEY_Escape)
                return Clutter.EVENT_PROPAGATE;
            this.close();
            return Clutter.EVENT_STOP;
        });
        root.connect('button-press-event', (_, event) => {
            // Only for itself: GNOME 51 cancels a button whose press is claimed by something behind it.
            if (global.stage.get_event_actor(event) !== root)
                return Clutter.EVENT_PROPAGATE;
            const [x, y] = event.get_coords();
            const hit = origin?.tabs.find(({tab}) => {
                const [left, top] = tab.get_transformed_position();
                return tab.mapped && x >= left && x < left + tab.width && y >= top && y < top + tab.height;
            });
            this.close();
            if (hit)
                hit.tab.emit('clicked', 1);
            return Clutter.EVENT_STOP;
        });
        const panel = box(root, true, 'dw-card dw-gallery');
        panel.reactive = true;
        const width = Math.min(960 * scale, monitor.width - 24 * scale);
        panel.width = width;
        const height = Math.min(652 * scale, monitor.y + monitor.height - top - 20 * scale);
        panel.height = height;
        const align = () => {
            const edge = edgeRect();
            panel.set_position(Math.round(monitor.x + (monitor.width - panel.width) / 2),
                Math.round(edge[3]));
        };
        align();
        this.sink([panel.x, panel.y, width, height], 16 * scale);
        if (origin) {
            this.signals.on(origin.tab, 'notify::mapped', () => {
                if (!origin.tab.mapped)
                    this.close(true);
            });
        }
        const island = Main.layoutManager.uiGroup.get_children().find(a => a.name === 'isleIsland');
        this.notch = new Notch(scale, actor => {
            const group = Main.layoutManager.uiGroup;
            group.insert_child_below(actor, island ?? root);
        });
        // From the island as it is now (its tab row, when opened from there) to the whole panel.
        const from = () => {
            const [x1, , x2] = islandRect(scale);
            return [x1, monitor.y, x2, edgeRect()[3]];
        };
        const to = () => [panel.x, monitor.y, panel.x + width, panel.y + height];
        // the island's own spring, at the speed chosen in Isle
        const config = island?._width?.config;
        this.pour = (opening, done) => this.notch.move(from(), to(), panel, opening,
            config?.stiffness && config?.damping ? config : null, done);
        this.page = {actor: root};
        // Nothing heavy is built while the body is moving.
        this.moving = true;
        panel.opacity = 0;
        this.choices = null;
        if (island)
            this.signals.on(island, 'notify::allocation', align);
        this.signals.on(Main.layoutManager, 'monitors-changed', () => this.close());
        const title = box(panel);
        label(title, 'Widget gallery', 'dw-gallery-title').x_expand = true;
        button(title, 'Preferences', () => {
            this.close();
            host.extension.openPreferences();
        });
        button(title, 'Close', () => this.close());
        const middle = box(panel, false, 'dw-gallery-columns');
        const h = height - 126 * scale;
        const sidebar = Math.min(250 * scale, width * 0.26);
        this.list = scroll(middle, sidebar, h);
        this.list.style_class = 'dw-catalog';
        this.detail = scroll(middle, width - sidebar - 128 * scale, h);
        this.accent = host.accent ?? '#eeeeee';
        this.select(host.live.get(id)?.item.type ?? (host.catalog.has('clock') ? 'clock' :
            host.catalog.keys().next().value), id);
        const landed = () => {
            this.moving = false;
            this.page.stop = null;
            const build = this.pending;
            this.pending = null;
            build?.();
        };
        this.page.stop = () => this.notch.halt();
        // one frame for the first layout, so it is not counted into the motion
        this.starting = global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
            this.starting = 0;
            this.pour(true, landed);
            return GLib.SOURCE_REMOVE;
        });
        host.extension.looks.accent().then(color => {
            if (this.root === root) {
                this.accent = color;
                for (const row of [this.list, ...this.detail.get_children()]) {
                    for (const child of row.get_children()) {
                        if (child.selectedChoice)
                            child.style = 'background-color: ' + color + '; color: black; font-weight: bold;';
                    }
                }
            }
        }).catch(() => {});
    }

    select(type, id) {
        const entry = this.host.catalog.get(type);
        if (type !== this.type)
            this.settingsOpen = false;
        this.type = type;
        this.copies = [...this.host.live.values()].filter(s => s.item.type === type).map(s => s.item);
        this.item = this.copies.find(i => i.id === id) ?? this.copies[0];
        this.size = this.item?.size ?? entry?.sizes?.[0];
        this.settings = {...this.item?.settings};
        for (const field of entry?.settings ?? [])
            this.settings[field.key] ??= field.default;
        this.paint();
    }

    paint() {
        this.clearPreview();
        const {host, list, detail, item, type} = this;
        // the preview picture stays for as long as the gallery is open: rebuilding it on each click stalls a frame
        const kept = this.frame && this.frame.get_parent() === detail ? this.frame : null;
        for (const child of detail.get_children()) {
            if (child !== kept)
                child.destroy();
        }
        kept?.destroy_all_children();
        list.accent = this.accent;
        const order = ['clock', 'calendar', 'weather', 'music', 'today', 'sticky', 'yarn', 'github', 'system', 'wifi', 'updates'];
        const rank = e => order.includes(e.id) ? order.indexOf(e.id) : order.length;
        for (const entry of this.choices ? [] : [...host.catalog.values()]
            .filter(e => !host.preferences.get_strv('hidden-widgets').includes(e.id))
            .sort((a, b) => rank(a) - rank(b))) {
            const count = [...host.live.values()].filter(s => s.item.type === entry.id).length;
            const choice = button(list, entry.name, () => this.select(entry.id), entry.id === type);
            choice.accessible_name = entry.name;
            const line = new St.BoxLayout({style_class: 'dw-strip'});
            line.add_child(iconFor(entry, 21));
            textChoice(line, entry.name).x_expand = true;
            const number = textChoice(line, count ? String(count) : '');
            choice.set_child(line);
            (this.built ??= new Map()).set(entry.id, {choice, number});
        }
        this.choices ??= this.built;
        this.built = null;
        for (const [id, {choice, number}] of this.choices) {
            const count = [...host.live.values()].filter(s => s.item.type === id).length;
            number.text = count ? String(count) : '';
            choice.selectedChoice = id === type;
            choice.style = id === type ? 'background-color: ' + this.accent + '; color: black; font-weight: bold;' : '';
        }
        const entry = host.catalog.get(type);
        if (!entry || entry.error || !host.trusted(entry))
            kept?.hide();
        if (!entry || entry.error) {
            label(detail, entry?.error ?? 'Widget folder unavailable');
            if (item)
                button(detail, 'Remove', () => this.remove());
            return;
        }
        const title = box(detail, false, 'dw-caption');
        title.style = 'color: ' + this.accent + ';';
        if (kept)
            detail.set_child_below_sibling(title, kept);
        title.add_child(iconFor(entry, 22));
        label(title, entry.name.toUpperCase(), 'dw-heading').x_expand = true;
        if (this.copies.length > 1) {
            const i = this.copies.indexOf(item);
            button(title, 'Copy ' + (i + 1) + ' of ' + this.copies.length + '  ›',
                () => this.select(type, this.copies[(i + 1) % this.copies.length].id));
        }
        if (!host.trusted(entry)) {
            label(detail, 'Third-party widget  ·  ' + entry.id, 'dw-name');
            label(detail, 'This code can read your files, run commands\nand freeze your desktop. Only allow code you trust.');
            button(detail, 'Cancel', () => this.close());
            button(detail, 'Allow and preview', () => {
                host.approvals.set(type, entry.version);
                host.save();
                this.paint();
            });
            if (item)
                button(detail, 'Remove', () => this.remove());
            return;
        }
        const preview = kept ?? this.makeFrame(detail);
        preview.show();
        const sizes = box(detail);
        sizes.accent = this.accent;
        for (const size of entry.sizes) {
            button(sizes, size[0].toUpperCase() + size.slice(1), () => {
                this.size = size;
                this.paint();
            }, size === this.size);
        }
        const count = label(sizes, this.copies.length + ' on desktop');
        count.x_expand = true;
        count.x_align = Clutter.ActorAlign.END;
        count.y_align = Clutter.ActorAlign.CENTER;
        for (const field of this.settingsOpen ? entry.settings : []) {
            const row = box(detail);
            label(row, field.key);
            if (field.type === 'boolean') {
                button(row, this.settings[field.key] ? 'On' : 'Off', () => {
                    this.settings[field.key] = !this.settings[field.key];
                    this.paint();
                });
            } else {
                const input = new St.Entry({text: this.settings[field.key], can_focus: true, x_expand: true});
                input.clutter_text.connect('text-changed', () => this.settings[field.key] = input.get_text());
                row.add_child(input);
            }
        }
        const actions = box(detail);
        actions.accent = this.accent;
        button(actions, item ? '+ Add another' : '+ Add widget', () => {
            this.afterClose = () => host.add(entry, this.size, this.settings);
            this.close();
        }, !item);
        if (item) {
            button(actions, 'Apply', () => {
                this.afterClose = () => host.change(item.id, this.size, this.settings);
                this.close();
            }, true);
            button(actions, 'Remove', () => this.remove());
        }
        if (entry.settings.length)
            button(actions, 'Settings', () => {
                this.settingsOpen = !this.settingsOpen;
                this.paint();
            }, this.settingsOpen);
        const token = {};
        const fail = () => {
            if (this.target !== token)
                return;
            this.clearPreview();
            label(preview, 'Preview failed. Check the folder or log out to reload.');
        };
        this.target = token;
        const build = () => host.create({type, id: 'preview', size: this.size, settings: this.settings}, true, fail).then(card => {
            if (this.target !== token)
                return card.destroy();
            this.preview = card;
            card.actor.set_pivot_point(0.5, 0.5);
            card.actor.width = card.width * St.ThemeContext.get_for_stage(global.stage).scale_factor;
            preview.add_child(card.actor);
            card.actor.connect('queue-relayout', () => this.queueFit(preview));
            this.queueFit(preview);
            this.activate(!host.idle && !this.closing);
            card.actor.opacity = 0;
            card.actor.ease({opacity: 255, duration: 180, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        }).catch(fail);
        if (this.moving)
            this.pending = build;
        else
            build();
    }

    makeFrame(detail) {
        const preview = this.frame = new St.Widget({style_class: 'dw-preview', layout_manager: new Clutter.FixedLayout()});
        detail.add_child(preview);
        preview.connect('notify::allocation', () => this.queueFit(preview));
        const paintWallpaper = path => {
            const uri = Gio.File.new_for_path(path).get_uri();
            preview.style = 'background-image: url("' + uri + '"); background-size: cover;';
        };
        if (this.wallpaper)
            paintWallpaper(this.wallpaper);
        else
            smallWallpaper(this.host.extension.looks.current).then(path => {
                if (path && this.frame === preview)
                    paintWallpaper(this.wallpaper = path);
            });
        return preview;
    }

    // Size the preview card to its real height, then shrink it until all of it fits inside the picture.
    queueFit(preview) {
        this.fitting ||= global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
            this.fitting = 0;
            const actor = this.preview?.actor;
            if (this.frame !== preview || !actor?.mapped || !preview.width)
                return GLib.SOURCE_REMOVE;
            const margin = 14 * St.ThemeContext.get_for_stage(global.stage).scale_factor;
            const height = naturalHeight(actor, actor.width);
            if (Math.round(actor.height) !== Math.round(height))
                actor.height = height;
            const ratio = Math.min(1, (preview.width - 2 * margin) / actor.width, (preview.height - 2 * margin) / height);
            actor.set_position(Math.round((preview.width - actor.width) / 2), Math.round((preview.height - height) / 2));
            actor.set_scale(ratio, ratio);
            return GLib.SOURCE_REMOVE;
        });
    }

    // Everything on the desktop darkens, the widgets stay bright. This sits under the island, so the island's
    // tabs stay lit and clickable while the gallery hangs from them.
    dim() {
        const group = Main.layoutManager.uiGroup;
        const island = group.get_children().find(a => a.name === 'isleIsland');
        const shade = this.shade = new St.Widget({width: global.stage.width, height: global.stage.height});
        const dark = new St.Widget({width: global.stage.width, height: global.stage.height,
            style: 'background-color: rgba(0, 0, 0, 0.62);'});
        shade.add_child(dark);
        for (const clone of this.host.grid.clones())
            shade.add_child(clone);
        if (island)
            group.insert_child_below(shade, island);
        else
            group.insert_child_below(shade, this.root);
        dark.opacity = 0;
        dark.ease({opacity: 255, duration: 220, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
    }

    // A widget the gallery would cover steps back into the dark, so two black shapes never read as one.
    sink([x, y, w, h], gap) {
        for (const clone of this.shade.get_children().slice(1)) {
            if (clone.x < x + w + gap && clone.x + clone.width > x - gap &&
                clone.y < y + h + gap && clone.y + clone.height > y - gap)
                clone.ease({opacity: 45, duration: 220, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        }
    }

    remove() {
        const id = this.item.id;
        this.afterClose = () => this.host.remove(id);
        this.close();
    }

    activate(active) {
        try {
            this.preview?.setActive(active);
        } catch {
            this.clearPreview();
        }
    }

    clearPreview() {
        this.target = null;
        if (this.fitting)
            global.compositor.get_laters().remove(this.fitting);
        this.fitting = 0;
        try { this.preview?.destroy(); } catch { /* a failed preview cannot keep the gallery open */ }
        this.preview = null;
    }

    close(immediate = false) {
        if (!this.root)
            return;
        if (!immediate && this.notch && St.Settings.get().enable_animations && !this.host.idle) {
            if (!this.closing) {
                this.closing = true;
                this.activate(false);
                this.pending = null;
                this.moving = true;
                if (this.starting)
                    global.compositor.get_laters().remove(this.starting);
                this.starting = 0;
                this.shade?.first_child.ease({opacity: 0, duration: 220, mode: Clutter.AnimationMode.EASE_IN_QUAD});
                for (const clone of this.shade?.get_children().slice(1) ?? [])
                    clone.ease({opacity: 255, duration: 220, mode: Clutter.AnimationMode.EASE_IN_QUAD});
                this.page.stop = () => this.notch.halt();
                this.pour(false, () => this.close(true));
            }
            return;
        }
        if (this.starting)
            global.compositor.get_laters().remove(this.starting);
        this.starting = 0;
        this.pending = null;
        this.moving = false;
        this.notch?.destroy();
        this.notch = this.pour = this.page = null;
        if (this.origin) {
            this.origin.restore();
            this.origin.tab.remove_style_pseudo_class('active');
            this.origin.tint();
            this.origin = null;
        }
        this.clearPreview();
        this.signals.clear();
        Main.popModal(this.grab);
        this.root.destroy();
        this.shade?.destroy();
        this.shade = this.choices = this.frame = null;
        this.root = this.grab = this.detail = this.list = null;
        const then = this.afterClose;
        this.afterClose = null;
        if (this.host.ready && !this.host.sharing)
            then?.();
    }
}
