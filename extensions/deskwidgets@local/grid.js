// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {position, readPositions} from './positions.js';
import {Signals} from './signals.js';

// How tall a card's content wants to be at this width. Not get_preferred_height(): once we have set the card's
// height that just returns the value we set, so a card whose content grows (the Updates list filling in after its
// first check) would keep its old size with its rows hanging out of it. Ask its layout and theme node instead.
function naturalHeight(actor, width) {
    const node = actor.get_theme_node();
    const inner = node.adjust_for_width(width);
    const [min, nat] = actor.layout_manager.get_preferred_height(actor, inner);
    return node.adjust_preferred_height(min, nat)[1];
}

// where each card starts (logical px from the work area's corner) until the user moves it
const DEFAULTS = {wifi: {x: 40, y: 60}, updates: {x: 494, y: 60}};

const closeMenu = menu => menu.close(menu._getPopupAnimationFromParams ? {animate: false} : false);

export class Grid {
    _items = new Map();
    _signals = new Signals();
    editing = false;

    constructor(extension, settings, layer) {
        this._extension = extension;
        this._settings = settings;
        this._layer = layer;
        this._theme = St.ThemeContext.get_for_stage(global.stage);
        this._signals.on(this._theme, 'notify::scale-factor', () => layer.queue());
        this._signals.on(settings, 'changed::positions', () => layer.queue());
    }

    add(id, card) {
        const {actor} = card;
        this._layer.actor.add_child(actor);
        const done = new St.Button({label: 'Done', style_class: 'dw-button dw-primary dw-done',
            x_align: Clutter.ActorAlign.END, visible: false});
        actor.insert_child_at_index(done, 0);
        done.connect('clicked', () => this.edit(false));

        const menu = new PopupMenu.PopupMenu(actor, 0.5, St.Side.TOP);
        Main.uiGroup.add_child(menu.actor);
        menu.actor.hide();
        const manager = new PopupMenu.PopupMenuManager(actor);
        manager.addMenu(menu);
        const dashboard = menu.addAction(this._extension.dashboard.menuLabel, () => this._extension.dashboard.toggle());
        menu.connect('open-state-changed', (_, open) => {
            if (open)
                dashboard.label.text = this._extension.dashboard.menuLabel;
        });
        const move = menu.addAction('Move widgets', () => this.edit(!this.editing));
        menu.addAction('Hide this widget', () => this._settings.set_boolean(id + '-enabled', false));
        menu.addAction('Widget settings…', () => this._extension.openPreferences());
        const item = {id, card, actor, done, menu, move, manager};
        this._items.set(id, item);
        actor.connect('captured-event', (_, event) => this._event(item, event));
        // The desktop layer is not relaid out by its parent when a card's text changes (a longer verdict),
        // so the card would keep its old height and its buttons would hang out of it: re-measure on any
        // relayout request from inside the card and size it ourselves.
        actor.connect('queue-relayout', () => this._layer.queue());
        this.edit(this.editing);
        this.dock(this._dock);
    }

    edit(value) {
        this._release();
        this.editing = value;
        for (const {actor, done, move} of this._items.values()) {
            done.visible = value;
            move.label.text = value ? 'Done' : 'Move widgets';
            if (value)
                actor.add_style_class_name('dw-edit');
            else
                actor.remove_style_class_name('dw-edit');
        }
        this._layer.queue();
    }

    _event(item, event) {
        const type = event.type();
        const [x, y] = event.get_coords();
        if (type === Clutter.EventType.BUTTON_PRESS) {
            if (event.get_button() === 3) {
                item.menu.toggle();
                return Clutter.EVENT_STOP;
            }
            if (this.editing && event.get_button() === 1 && !item.done.contains(global.stage.get_event_actor(event))) {
                this._drag = {item, dx: x - item.actor.x, dy: y - item.actor.y,
                    grab: global.stage.grab(item.actor)};
                return Clutter.EVENT_STOP;
            }
        }
        if (this._drag?.item === item) {
            if (type === Clutter.EventType.MOTION) {
                const scale = this._theme.scale_factor;
                this._place(item, {x: (x - this._drag.dx - this._area.x) / scale,
                    y: (y - this._drag.dy - this._area.y) / scale}, true);
            } else if (type === Clutter.EventType.BUTTON_RELEASE) {
                this._release();
                const saved = this._saved();
                saved[item.id] = item.pos;
                this._settings.set_string('positions', JSON.stringify(saved));
            }
            return Clutter.EVENT_STOP;
        }
        return Clutter.EVENT_PROPAGATE;
    }

    _release() {
        this._drag?.grab.dismiss();
        this._drag = null;
    }

    _saved() {
        return readPositions(this._settings.get_string('positions'));
    }

    _place(item, coords, snap = false) {
        const area = this._area;
        const scale = this._theme.scale_factor;
        // each card has its own designed width (the Wi-Fi doctor 430, Updates 520)
        const width = (item.card.width ?? 430) * scale;
        item.actor.width = width;
        const height = Math.max(naturalHeight(item.actor, width), this._tallest ?? 0);
        if (Math.round(item.actor.height) !== Math.round(height))
            item.actor.height = height;
        const pos = position(coords, (area.width - width) / scale, (area.height - height) / scale, snap);
        item.pos = pos;
        item.actor.set_position(area.x + scale * pos.x, area.y + scale * pos.y);
    }

    get docked() {
        return !!this._dock;
    }

    dock(container) {
        this._dock = container;
        this.edit(false);
        const target = container ?? this._layer.actor;
        for (const {actor, menu, move, card} of this._items.values()) {
            move.visible = !container;
            closeMenu(menu);
            if (actor.get_parent() !== target) {
                actor.get_parent().remove_child(actor);
                actor.set_position(0, 0);
                actor.set_height(-1);
                target.add_child(actor);
            }
            actor.visible = !!container || this._settings.get_string('widgets-place') !== 'dashboard';
            if (container)
                actor.width = (card.width ?? 430) * this._theme.scale_factor;
        }
        this._layer.queue();
    }

    refresh(visible, covers) {
        if (this._dock) {
            for (const {card} of this._items.values())
                card.setActive(this._dock.mapped);
            return;
        }
        visible &&= this._settings.get_string('widgets-place') !== 'dashboard';
        if (!visible)
            this._release();
        if (Main.layoutManager.primaryMonitor)
            this._area = Main.layoutManager.getWorkAreaForMonitor(Main.layoutManager.primaryIndex);
        const saved = this._saved();
        // every card gets the height of the tallest one, so they line up as a set
        const scale = this._theme.scale_factor;
        this._tallest = Math.max(0, ...[...this._items.values()].map(item =>
            naturalHeight(item.actor, (item.card.width ?? 430) * scale)));
        for (const item of this._items.values()) {
            if (this._area && this._drag?.item !== item)
                this._place(item, saved[item.id] ?? DEFAULTS[item.id]);
            const a = item.actor;
            const active = visible && !covers.some(r => r.x <= a.x && r.y <= a.y &&
                r.x + r.width >= a.x + a.width && r.y + r.height >= a.y + a.height);
            if (!active)
                closeMenu(item.menu);
            item.card.setActive(active);
        }
    }

    positions() {
        return Object.fromEntries([...this._items].map(([id, item]) => [id, item.pos]));
    }

    remove(id) {
        const item = this._items.get(id);
        if (!item)
            return;
        this._release();
        this._items.delete(id);
        closeMenu(item.menu);
        item.menu.destroy();
        item.card.destroy();
        if (!this._items.size)
            this.editing = false;
    }

    destroy() {
        this._signals.clear();
        for (const id of this._items.keys())
            this.remove(id);
    }
}
