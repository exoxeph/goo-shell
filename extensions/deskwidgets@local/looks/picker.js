// SPDX-License-Identifier: GPL-3.0-or-later
// The wallpaper picker: a goo panel poured out of the island (the dashboard's pour, stopped at a panel). A row of
// wallpapers, the feel (accent colour) and the bar style. Arrows or the wheel browse, Enter or a click applies, Esc or a
// click outside drains it back.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';
import {VERTICAL} from '../box.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Signals} from '../signals.js';
import {pour} from '../dashboard/motion.js';
import {ink} from '../dashboard/tone.js';
import {islandRect} from '../dashboard/growth.js';
import {PRESETS} from './feel.js';
import {LookRow} from './lookRow.js';
import {OrderRow} from './orderRow.js';

const center = Clutter.ActorAlign.CENTER;
// .lk-card in the stylesheet, without its border
const THUMB = [128, 80];
const PANEL = {width: 940, height: 310, row: 44, gap: 10};
const FOLDER_NAMES = {'/usr/share/backgrounds': 'Zorin', '~/Pictures/Wallpapers': 'My pictures'};

function button(text, style, fn) {
    const actor = new St.Button({label: text, style_class: style, can_focus: true, y_align: center});
    actor.connect('clicked', fn);
    return actor;
}

/** The grid button's bar styles (barstyles@local), when it is running. */
export function barStyles() {
    const bar = Main.extensionManager.lookup('barstyles@local')?.stateObj;
    return typeof bar?.select === 'function' && Array.isArray(bar.styles) ? bar : null;
}

const folderName = folder => FOLDER_NAMES[folder] ?? GLib.path_get_basename(folder.replace(/\/+$/, '')) ?? folder;

export class Picker {
    constructor(looks) {
        this.looks = looks;
        this.opened = false;
        this.input = new Signals();
        this.signals = new Signals();
        this.cards = [];
        this.cursor = 0;
        this.filter = null;
        this.loading = 0;
    }

    get scale() {
        return St.ThemeContext.get_for_stage(global.stage).scale_factor;
    }

    get primary() {
        return Main.layoutManager.primaryIndex;
    }

    guard(fn) {
        return this.looks.guard(fn);
    }

    toggle() {
        this.opened ? this.close() : this.open();
    }

    open() {
        const monitor = Main.layoutManager.primaryMonitor;
        if (this.opened || !monitor || Main.overview.visible || Main.sessionMode.isLocked)
            return;
        this.opened = true;
        this.build(monitor);
        this.overlay.show();
        this.grab = Main.pushModal(this.overlay, {actionMode: Shell.ActionMode.NORMAL});
        this.overlay.grab_key_focus();
        this.input.on(this.overlay, 'key-press-event', (_, event) => this.guard(() => this.key(event.get_key_symbol())));
        this.signals.on(Main.overview, 'showing', () => this.guard(() => this.close()));
        this.signals.on(Main.sessionMode, 'updated', () => this.guard(() => Main.sessionMode.isLocked && this.close()));
        this.unwatch = this.looks.watch(() => this.paint());
        this.fill();
        pour(this, this.page, true);
    }

    close() {
        if (!this.opened)
            return;
        this._letGo();
        const overlay = this.overlay;
        pour(this, this.page, false, () => overlay?.destroy());
        this.overlay = this.page = null;
    }

    _letGo() {
        this.opened = false;
        this.loading++;
        this.unwatch?.();
        this.unwatch = null;
        this.input.clear();
        this.signals.clear();
        const {grab} = this;
        this.grab = null;
        if (grab)
            Main.popModal(grab);
    }

    // ---- building ----

    build(monitor) {
        const s = this.scale;
        this.overlay?.destroy();
        const overlay = this.overlay = new St.Widget({name: 'looks-space', reactive: true, can_focus: true,
            width: global.stage.width, height: global.stage.height});
        Main.uiGroup.insert_child_below(overlay, Main.layoutManager.panelBox);
        const actor = new St.Widget({x: monitor.x, y: monitor.y, width: monitor.width, height: monitor.height,
            reactive: true, clip_to_allocation: true});
        const wall = new St.Widget({width: monitor.width, height: monitor.height});
        actor.add_child(wall);
        overlay.add_child(actor);
        // a click on the screen around the panel closes it
        actor.connect('button-press-event', (_, event) => this.guard(() => {
            // Only for itself: GNOME 51 cancels a button whose press is claimed by something behind it.
            if (global.stage.get_event_actor(event) !== actor)
                return Clutter.EVENT_PROPAGATE;
            this.close();
            return Clutter.EVENT_STOP;
        }));
        const anchor = islandRect(s);
        const width = Math.min(monitor.width - 80 * s, PANEL.width * s);
        const left = monitor.x + (monitor.width - width) / 2;
        const top = Math.max(monitor.y, anchor[3]) + PANEL.gap * s;
        const {order} = this.looks, ordered = !!order?.useful;
        const height = (PANEL.height + (ordered ? PANEL.row : 0)) * s, rect = [left, top, left + width, top + height];
        const content = new St.BoxLayout({...VERTICAL, style_class: 'lk-panel', reactive: true,
            x: rect[0] - monitor.x, y: rect[1] - monitor.y, width, height, opacity: 0});
        actor.add_child(content);
        this.page = {
            monitor, actor, wall, box: content,
            radius: 30 * s,
            targetRect: () => rect,
            fade: opacity => (content.opacity = opacity),
        };

        const tabs = new St.BoxLayout({style_class: 'lk-row'});
        this.tabs = tabs;
        const shuffle = button('⟳  Shuffle', 'lk-chip', () => this.guard(() => this.looks.shuffle()));
        tabs.add_child(new St.Widget({x_expand: true}));
        this.everywhere = button('Same widgets everywhere', 'lk-chip', () => this.guard(() => {
            const settings = this.looks.settings;
            settings.set_boolean('widgets-everywhere', !settings.get_boolean('widgets-everywhere'));
            this.paint();
        }));
        tabs.add_child(this.everywhere);
        tabs.add_child(shuffle);

        this.strip = new St.BoxLayout({style_class: 'lk-strip'});
        const scroller = this.scroller = new St.ScrollView({style_class: 'lk-scroll', x_expand: true,
            overlay_scrollbars: true, enable_mouse_scrolling: true});
        // scrolls sideways, without a scrollbar under the cards
        scroller.set_policy(St.PolicyType.EXTERNAL, St.PolicyType.NEVER);
        scroller.set_child(this.strip);
        // the wheel browses sideways
        scroller.connect('scroll-event', (_, event) => this.guard(() => {
            const adjustment = scroller.hadjustment;
            const [dx, dy] = event.get_scroll_direction() === Clutter.ScrollDirection.SMOOTH
                ? event.get_scroll_delta() : [0, event.get_scroll_direction() === Clutter.ScrollDirection.UP ? -1 : 1];
            adjustment.value += (dx + dy) * 90 * s;
            return Clutter.EVENT_STOP;
        }));

        const feel = new St.BoxLayout({style_class: 'lk-row'});
        feel.add_child(new St.Label({text: 'Feel', style_class: 'lk-label', y_align: center}));
        this.auto = new St.Button({style_class: 'lk-chip', can_focus: true, y_align: center});
        const autoBox = new St.BoxLayout({style_class: 'lk-auto'});
        autoBox.add_child(new St.Icon({icon_name: 'image-x-generic-symbolic', icon_size: 14, y_align: center}));
        autoBox.add_child(new St.Label({text: 'From wallpaper', y_align: center}));
        this.auto.set_child(autoBox);
        this.auto.connect('clicked', () => this.guard(() => this.looks.setFeel('auto')));
        feel.add_child(this.auto);
        this.swatches = PRESETS.map(color => {
            const swatch = new St.Button({style_class: 'lk-swatch', can_focus: true, y_align: center,
                style: `background-color: ${color};`, accessible_name: 'Accent ' + color});
            swatch.connect('clicked', () => this.guard(() => this.looks.setFeel(color)));
            swatch._color = color;
            feel.add_child(swatch);
            return swatch;
        });
        feel.add_child(new St.Widget({x_expand: true}));
        this.barChip = button('', 'lk-chip lk-on', () => this.guard(() => this.nextBar()));
        const bar = barStyles();
        if (bar) {
            feel.add_child(new St.Label({text: 'Bar', style_class: 'lk-label', y_align: center}));
            feel.add_child(this.barChip);
        }

        this.lookRow = new LookRow(this.looks, fn => this.guard(fn));
        this.orderRow = ordered ? new OrderRow(order, fn => this.guard(fn), () => this.paint()) : null;
        const hint = new St.Label({text: '← →  browse   ·   Enter  apply   ·   Esc  close', style_class: 'lk-hint'});
        for (const child of [tabs, scroller, feel, this.lookRow.actor, this.orderRow?.actor, hint].filter(Boolean))
            content.add_child(child);
    }

    // the wallpapers, filled in as their previews come
    async fill() {
        const run = ++this.loading;
        const all = await this.looks.list();
        if (run !== this.loading || !this.opened)
            return;
        this.all = all;
        // a chip per folder that has pictures
        const folders = [...new Set(all.map(each => each.folder).filter(Boolean))];
        const chips = [['All', null], ...folders.map(folder => [folderName(folder), folder])];
        this.tabChips = chips.map(([text, folder], i) => {
            const chip = button(text, 'lk-chip', () => this.guard(() => {
                this.filter = folder;
                this.show();
            }));
            chip._folder = folder;
            this.tabs.insert_child_at_index(chip, i);
            return chip;
        });
        const add = button('+  Add folder', 'lk-chip lk-quiet', () => this.guard(() => {
            this.close();
            this.looks.openPreferences();
        }));
        this.tabs.insert_child_at_index(add, chips.length);
        this.cards = all.map(each => this.card(each));
        this.show();
        // previews: two at a time, the ones in view first
        const queue = [...this.cards];
        const worker = async () => {
            while (queue.length && run === this.loading && this.opened) {
                const card = queue.shift();
                const look = await this.looks.look(card.path);
                if (run !== this.loading || !this.opened)
                    return;
                if (look)
                    this.guard(() => this.dress(card, look));
            }
        };
        worker();
        worker();
    }

    card(entry) {
        const image = new St.Widget({style_class: 'lk-image', x_expand: true, y_expand: true});
        const dot = new St.Widget({style_class: 'lk-dot', visible: false});
        // the colour dot in the bottom-right corner, over the preview
        const corner = new St.BoxLayout({...VERTICAL, x_expand: true, y_expand: true});
        corner.add_child(new St.Widget({y_expand: true}));
        const line = new St.BoxLayout({x_expand: true});
        line.add_child(new St.Widget({x_expand: true}));
        line.add_child(dot);
        corner.add_child(line);
        const inside = new St.Widget({layout_manager: new Clutter.BinLayout(), x_expand: true, y_expand: true});
        // this wallpaper's widgets, drawn small over its preview
        const widgets = new St.Widget({layout_manager: new Clutter.FixedLayout(), x_expand: true, y_expand: true});
        inside.add_child(image);
        inside.add_child(widgets);
        inside.add_child(corner);
        const actor = new St.Button({style_class: 'lk-card', can_focus: true, child: inside,
            accessible_name: GLib.path_get_basename(entry.path)});
        const card = {...entry, actor, image, widgets, dot, accent: null};
        actor.connect('clicked', () => this.guard(() => {
            this.cursor = this.visible().indexOf(card);
            this.looks.apply(card.path);
        }));
        this.strip.add_child(actor);
        return card;
    }

    dress(card, look) {
        card.accent = look.accent;
        card.image.style = `background-image: url("file://${look.thumb}");`;
        this.dot(card);
        card.dot.show();
        if (card.path === this.looks.current)
            this.paint();
    }

    // the colour this wallpaper gives the desktop: the one pinned for it, or its picture's
    dot(card) {
        if (!card.accent)
            return;
        const feel = this.looks.lookFor(card.path).feel;
        card.dot.style = `background-color: ${feel === 'auto' ? card.accent : feel};`;
    }

    widgetsOn(card) {
        const boxes = this.looks.outline?.(card.path) ?? [];
        const {skin} = this.looks.lookFor(card.path);
        const drawn = JSON.stringify([skin, boxes]);
        if (card.drawn === drawn)
            return;
        card.drawn = drawn;
        const [width, height] = THUMB.map(side => side * this.scale);
        card.widgets.destroy_all_children();
        for (const [x, y, w, h] of boxes) {
            card.widgets.add_child(new St.Widget({style_class: `lk-widget lk-${skin}`, x: Math.round(x * width),
                y: Math.round(y * height), width: Math.max(3, Math.round(w * width)),
                height: Math.max(3, Math.round(h * height))}));
        }
    }

    visible() {
        return this.cards.filter(card => !this.filter || card.folder === this.filter);
    }

    show() {
        for (const card of this.cards)
            card.actor.visible = !this.filter || card.folder === this.filter;
        for (const chip of this.tabChips ?? [])
            chip.style_class = chip._folder === this.filter ? 'lk-chip lk-on' : 'lk-chip';
        const shown = this.visible();
        const at = shown.findIndex(card => card.path === this.looks.current);
        this.cursor = Math.max(0, at);
        this.paint();
        this.reveal();
    }

    // marks the current wallpaper, the cursor, the feel and the bar style, all in the accent colour
    async paint() {
        if (!this.opened)
            return;
        const accent = await this.looks.accent();
        if (!this.opened)
            return;
        const current = this.looks.current;
        const shown = this.visible();
        const filled = `background-color: ${accent}; color: #04131a;`;
        const shared = this.looks.settings.get_boolean('widgets-everywhere');
        this.everywhere.style_class = 'lk-chip' + (shared ? ' lk-on' : '');
        this.everywhere.style = shared ? filled : '';
        for (const card of this.cards) {
            this.dot(card);
            this.widgetsOn(card);
            const on = card.path === current;
            const here = shown[this.cursor] === card;
            card.actor.style_class = 'lk-card' + (on ? ' lk-on' : '') + (here ? ' lk-cursor' : '');
            card.actor.style = on || here ? ink(`border-color: ${on ? accent : 'rgba(255,255,255,0.55)'};`) : '';
        }
        const feel = this.looks.feel;
        this.auto.style_class = 'lk-chip' + (feel === 'auto' ? ' lk-on' : '');
        this.auto.style = feel === 'auto' ? filled : '';
        for (const swatch of this.swatches)
            swatch.style = `background-color: ${swatch._color};` + (feel === swatch._color ? ink(' border-color: white;') : '');
        this.lookRow.paint(filled);
        this.orderRow?.paint(filled);
        const bar = barStyles();
        if (bar)
            this.barChip.label = bar.styles.find(([id]) => id === bar.mode)?.[1] ?? bar.mode;
        this.barChip.style = filled;
        for (const chip of this.tabChips ?? []) {
            chip.style = chip._folder === this.filter ? filled : '';
        }
    }

    nextBar() {
        const bar = barStyles();
        if (!bar)
            return;
        const ids = bar.styles.map(([id]) => id);
        bar.select(ids[(ids.indexOf(bar.mode) + 1) % ids.length]);
        this.paint();
    }

    // keeps the cursor's card in view
    reveal() {
        const card = this.visible()[this.cursor];
        if (!card || !this.scroller)
            return;
        GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            if (!this.opened || !card.actor.mapped)
                return GLib.SOURCE_REMOVE;
            const adjustment = this.scroller.hadjustment;
            const box = card.actor.get_allocation_box();
            const page = adjustment.page_size;
            if (box.x1 < adjustment.value)
                adjustment.value = box.x1;
            else if (box.x2 > adjustment.value + page)
                adjustment.value = box.x2 - page;
            return GLib.SOURCE_REMOVE;
        });
    }

    key(symbol) {
        const shown = this.visible();
        if (symbol === Clutter.KEY_Escape) {
            this.close();
        } else if (symbol === Clutter.KEY_Left || symbol === Clutter.KEY_Right) {
            if (!shown.length)
                return Clutter.EVENT_STOP;
            this.cursor = (this.cursor + (symbol === Clutter.KEY_Left ? -1 : 1) + shown.length) % shown.length;
            this.paint();
            this.reveal();
        } else if (symbol === Clutter.KEY_Return || symbol === Clutter.KEY_KP_Enter || symbol === Clutter.KEY_space) {
            const card = shown[this.cursor];
            if (card)
                this.looks.apply(card.path);
        } else {
            return Clutter.EVENT_PROPAGATE;
        }
        return Clutter.EVENT_STOP;
    }

    destroy() {
        this._letGo();
        this.page?.stop?.();
        this.overlay?.destroy();
        this.overlay = this.page = null;
    }
}
