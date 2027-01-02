// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {appear, arrive, depart} from './host/anchor.js';
import {iconRects} from './icons.js';
import {aligned, fitted, freeSpot, nearSpot, position, pushed, readPositions} from './positions.js';
import {GAP} from './host/sizes.js';
import {ORIGINAL} from './looks/skins.js';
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

/** How high a card is at `width`: in a look the look says so, where it has a size for it. */
export const heightOf = (card, width, scale) => card.height ? card.height * scale : naturalHeight(card.actor, width);

// The desktop pods sit on an edge and stick out nearly this far (Original: a multiple of the 16 cards snap to).
const PODS = 'deskpods@local', PODS_WIDTH = {original: 80, stealth: 86, smoke: 86, terminal: 148};

// one that is shut may be gone already, when GNOME shuts down
const closeMenu = menu => menu?.isOpen && menu.close(menu._getPopupAnimationFromParams ? {animate: false} : false);

export class Grid {
    _items = new Map();
    _leaving = new Set();
    _signals = new Signals();
    editing = false;
    /** Called each time the cards were laid out or one was dragged along. */
    laid = new Set();
    /** Cards that wear their look for the first time: one lying over another moves beside it. */
    fresh = new Set();
    /** Called with the id of a card that was clicked in. */
    used = new Set();

    constructor(extension, settings, layer) {
        this._extension = extension;
        this._settings = settings;
        this._layer = layer;
        this._theme = St.ThemeContext.get_for_stage(global.stage);
        this._signals.on(this._theme, 'notify::scale-factor', () => layer.queue());
        this._signals.on(settings, 'changed::positions', () => layer.queue());
        this._signals.on(Main.extensionManager, 'extension-state-changed', (_, {uuid}) => uuid === PODS && layer.queue());
    }

    add(id, card, initial, animate) {
        const {actor} = card;
        this._layer.actor.add_child(actor);
        const done = new St.Button({label: 'Done', style_class: 'dw-button dw-primary dw-done',
            x_align: Clutter.ActorAlign.END, y_align: Clutter.ActorAlign.START, visible: false});
        // a card of a fixed height has no room for it: it lies over that one
        if (card.sheet) {
            done.set({x_expand: true, y_expand: true});
            card.sheet.add_child(done);
        } else {
            actor.insert_child_at_index(done, 0);
        }
        done.connect('clicked', () => this.edit(false));

        const item = {id, initial, animate, card, actor, done, menu: null};
        this._items.set(id, item);
        actor.connect('captured-event', (_, event) => this._event(item, event));
        // The desktop layer is not relaid out by its parent when a card's text changes (a longer verdict),
        // so the card would keep its old height and its buttons would hang out of it: re-measure on any
        // relayout request from inside the card and size it ourselves. A card with a face stays as high as it is.
        if (!card.height)
            actor.connect('queue-relayout', () => this._layer.queue());
        if (this._dock)
            this.dock(this._dock);
        else {
            actor.visible = this._seen(item);
            this._edited(item);
            this._layer.queue();
        }
    }

    edit(value) {
        this._release();
        this.editing = value;
        for (const item of this._items.values())
            this._edited(item);
        this._layer.queue();
    }

    _edited({actor, card, done}) {
        done.visible = this.editing;
        if (this.editing)
            actor.add_style_class_name('dw-edit');
        else
            actor.remove_style_class_name('dw-edit');
        card.setEditing?.(this.editing);
    }

    // made for the first right click: for every card at once it would hold up a new wallpaper, an unlock and the login
    _menu({id, actor}) {
        const menu = new PopupMenu.PopupMenu(actor, 0.5, St.Side.TOP), {dashboard, widgets} = this._extension;
        Main.uiGroup.add_child(menu.actor);
        menu.actor.hide();
        new PopupMenu.PopupMenuManager(actor).addMenu(menu);
        const tools = () => Main.extensionManager.lookup('goo-shell@local')?.stateObj?.tools;
        const board = menu.addAction(dashboard.menuLabel, () => dashboard.toggle());
        const move = menu.addAction('Move widgets', () => this.edit(!this.editing));
        menu.addAction('Tidy away', () => widgets.order.tidy());
        menu.addAction('Hide this widget', () => widgets.remove(id));
        menu.addAction('Widget gallery…', () => widgets.gallery.open(id));
        menu.addAction('Widget settings…', () => (tools() ? tools().openSettings('widgets') : this._extension.openPreferences()));
        const keys = menu.addAction('Shortcut cheat sheet', () => tools()?.sheet?.open());
        menu.connect('open-state-changed', (_, open) => {
            if (!open)
                return;
            board.label.text = dashboard.menuLabel;
            move.visible = !this._dock;
            move.label.text = this.editing ? 'Done' : 'Move widgets';
            keys.visible = !!tools()?.sheet;
        });
        return menu;
    }

    _event(item, event) {
        // on its way out (leave)
        if (this._items.get(item.id) !== item)
            return Clutter.EVENT_STOP;
        const type = event.type();
        const [x, y] = event.get_coords();
        if (type === Clutter.EventType.BUTTON_PRESS) {
            if (event.get_button() === 3) {
                item.menu ??= this._menu(item);
                item.menu.toggle();
                return Clutter.EVENT_STOP;
            }
            if (!this.editing)
                this.used.forEach(fn => fn(item.id));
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
                this.laid.forEach(fn => fn());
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

    forget(id) {
        const saved = this._saved();
        delete saved[id];
        this._settings.set_string('positions', JSON.stringify(saved));
    }

    get _onDesktop() {
        return this._settings.get_string('widgets-place') !== 'dashboard';
    }

    _seen(item) {
        return !this._sharing && (!!this._dock || this._onDesktop && (this._stays?.(item) ?? true));
    }

    /** On the desktop only the cards of which `stays(item)` is true are shown; null: all of them. */
    tidy(stays) {
        this._stays = stays;
        if (this._dock || this._sharing)
            return;
        this.edit(false);
        for (const item of this._items.values()) {
            const {actor} = item, seen = this._seen(item);
            if (seen === actor.visible && !actor.get_transition('opacity'))
                continue;
            item.stop?.();
            item.stop = null;
            if (seen && !actor.visible)
                actor.opacity = 0;
            actor.show();
            actor.ease({opacity: seen ? 255 : 0, duration: 200, mode: Clutter.AnimationMode.EASE_OUT_QUAD, onStopped: done => {
                if (!done || seen)
                    return;
                actor.hide();
                actor.opacity = 255;
                this._layer.queue();
            }});
        }
        this._layer.queue();
    }

    /** The cards with a place, and the room there is for them, for putting them in order (host/arrange.js). */
    measure() {
        const {width, height, left, right} = this._room(), s = this._theme.scale_factor;
        return {area: {width, height, left, right, icons: iconRects(width, height)},
            items: [...this._items.values()].map(({id, card, actor}) => ({id, type: card.type, width: actor.width / s, height: actor.height / s}))};
    }

    /** The places about to be set are glided to. */
    glide() {
        for (const item of this._items.values())
            item.from = item.actor.mapped ? [item.actor.x, item.actor.y] : null;
    }

    _room() {
        const {width, height} = this._area, scale = this._theme.scale_factor, {looks} = this._extension;
        // just after a wallpaper change the cards are still those of the one before: they keep to its side until they leave
        const owner = this._settings.get_boolean('widgets-everywhere') ? null : this._settings.get_string('widgets-owner');
        const {skin, pods, side} = owner ? looks.lookFor(owner) : looks.chosen;
        const wide = pods && Main.extensionManager.lookup(PODS)?.state === 1 ? PODS_WIDTH[skin] : 0, right = side === 'right' && skin !== ORIGINAL;
        return {width: width / scale, height: height / scale, left: right ? 0 : wide, right: right ? wide : 0};
    }

    share(value) {
        this._sharing = value;
        this._visibility();
    }

    /** Live copies of the widgets on the desktop, to draw above the gallery's dimmed screen. */
    clones() {
        if (this._dock)
            return [];
        return [...this._items.values()].filter(({actor}) => actor.mapped).map(({actor}) =>
            new Clutter.Clone({source: actor, x: actor.x, y: actor.y, width: actor.width, height: actor.height}));
    }

    _visibility() {
        const value = this._sharing;
        for (const item of this._items.values()) {
            item.actor.visible = this._seen(item);
            if (value) {
                item.stop?.();
                closeMenu(item.menu);
                item.card.setActive(false);
            }
        }
        this._layer.queue();
    }

    /** Those that are here rest. One that comes meanwhile (another wallpaper) does not, or it would stay empty. */
    pause(value) {
        this._items.forEach(item => (item.resting = value));
        this._layer.queue();
    }

    _saved() {
        return readPositions(this._settings.get_string('positions'));
    }

    _place(item, coords, snap = false, placed = null) {
        const area = this._area;
        const scale = this._theme.scale_factor;
        const {left, right, width: whole, height: high} = this._room(), skinned = !!item.card.skinned;
        const room = {width: whole - right, height: high, left, gap: skinned ? GAP : 16, icons: () => iconRects(whole, high)};
        const width = (item.card.width ?? 430) * scale;
        item.actor.width = width;
        const height = heightOf(item.card, width, scale);
        if (Math.round(item.actor.height) !== Math.round(height))
            item.actor.height = height;
        const others = () => [...this._items.values()].filter(other => other !== item && other.pos)
            .map(({pos, actor}) => ({...pos, width: actor.width / scale, height: actor.height / scale}));
        const near = coords && this.fresh.delete(item.id) ? nearSpot(coords, width / scale, height / scale, room, others()) : coords;
        if (!near || near.x !== coords.x || near.y !== coords.y) {
            coords = near ?? freeSpot(width / scale, height / scale, room, others(), item.card.type);
            this._settings.set_string('positions', JSON.stringify({...this._saved(), [item.id]: coords}));
        }
        if (snap && skinned)
            coords = aligned(coords, width / scale, height / scale, room, others());
        let pos = position(coords, room.width - width / scale, high - height / scale, snap && !skinned, left);
        if (placed) {
            pos = fitted(coords, pos, width / scale, height / scale,
                room, placed, item.card.type);
            placed.push({...pos, width: width / scale, height: height / scale,
                was: pushed(coords, pos) ? {x: coords.x, y: coords.y} : null});
        }
        item.pos = pos;
        item.actor.set_position(area.x + scale * pos.x, area.y + scale * pos.y);
        if (item.from) {
            const [x, y] = item.from;
            item.from = null;
            item.actor.set({translation_x: x - item.actor.x, translation_y: y - item.actor.y});
            item.actor.ease({translation_x: 0, translation_y: 0, duration: 320, mode: Clutter.AnimationMode.EASE_OUT_CUBIC});
        }
        if (item.card.lay)
            item.card.lay(area.x + scale * pos.x, area.y + scale * pos.y);
    }

    get docked() {
        return !!this._dock;
    }

    dock(container) {
        for (const item of this._items.values()) {
            item.stop?.();
            item.stop = null;
        }
        this._dock = container;
        this.edit(false);
        const target = container ?? this._layer.actor;
        for (const item of this._items.values()) {
            const {actor, menu, card} = item;
            closeMenu(menu);
            if (actor.get_parent() !== target) {
                actor.get_parent().remove_child(actor);
                actor.set_position(0, 0);
                actor.set_height(-1);
                target.add_child(actor);
            }
            actor.visible = this._seen(item);
            if (container) {
                if (card.lay)
                    card.lay();
                actor.width = (card.width ?? 430) * this._theme.scale_factor;
                if (card.height)
                    actor.height = card.height * this._theme.scale_factor;
            }
        }
        this._layer.queue();
    }

    refresh(visible, covers) {
        if (this._dock) {
            for (const {card, resting} of this._items.values())
                card.setActive(!this._sharing && !resting && this._dock.mapped);
            this.laid.forEach(fn => fn());
            return;
        }
        visible &&= this._onDesktop;
        if (!visible)
            this._release();
        if (Main.layoutManager.primaryMonitor)
            this._area = Main.layoutManager.getWorkAreaForMonitor(Main.layoutManager.primaryIndex);
        const saved = this._saved();
        // cards with a place first, from the left: one moved off the pods is there before its neighbour gives way
        const from = item => (saved[item.id] ?? item.initial)?.x ?? Infinity;
        const ordered = [...this._items.values()].sort((a, b) => from(a) === from(b) ? 0 : from(a) - from(b));
        const placed = [];
        for (const item of ordered) {
            if (this._area && this._drag?.item !== item)
                this._place(item, saved[item.id] ?? item.initial, false, placed);
            const a = item.actor;
            const active = !this._sharing && !item.resting && visible && a.visible && !covers.some(r => r.x <= a.x && r.y <= a.y &&
                r.x + r.width >= a.x + a.width && r.y + r.height >= a.y + a.height);
            if (!active) {
                item.stop?.();
                item.stop = null;
                closeMenu(item.menu);
            } else if (item.animate) {
                item.stop = item.animate === 'swap' ? arrive(a) : appear(a);
            }
            item.animate = false;
            item.card.setActive(active);
        }
        this.laid.forEach(fn => fn());
    }

    /** Where something may roll about and what stands in its way ({id, type, card, top: how far down its edge is, bare: without one, x, y, width, height}), in stage pixels; null when
     *  there is no desktop to roll on. */
    walls() {
        if (this._dock || !this._area)
            return null;
        const {x, y, width, height} = this._area, [left, right] = [this._room().left, this._room().right].map(v => v * this._theme.scale_factor);
        return {room: {x: x + left, y, width: width - left - right, height}, scale: this._theme.scale_factor, parent: this._layer.actor,
            walls: [...this._items.values()].filter(({actor}) => actor.visible).map(({id, card, actor: a}) =>
                ({id, type: card.type, card: card.instance, top: (card.top ?? 0) * this._theme.scale_factor, bare: !!card.bare,
                    x: a.x, y: a.y, width: a.width, height: a.height}))};
    }

    /** The same for an animal that lives there: with the desktop's icons and the windows over it. */
    room() {
        const place = this._sharing ? null : this.walls();
        if (!place)
            return null;
        const {scale} = place, {x, y, width, height} = this._area;
        // reads the desktop folder: only when asked for
        const icons = () => iconRects(width / scale, height / scale).map(r =>
            ({x: x + r.x * scale, y: y + r.y * scale, width: r.width * scale, height: r.height * scale}));
        return {...place, icons, windows: this._layer.windows(), editing: this.editing};
    }

    positions() {
        return Object.fromEntries([...this._items].map(([id, item]) => [id, item.pos]));
    }

    /** Where the cards sit, as fractions of the screen. */
    outline() {
        const monitor = Main.layoutManager.primaryMonitor;
        if (!monitor || !this._area)
            return [];
        const scale = this._theme.scale_factor;
        const share = v => Math.round(v * 1000) / 1000;
        return [...this._items.values()].filter(i => i.pos).map(({pos, actor}) => [
            share((this._area.x - monitor.x + pos.x * scale) / monitor.width),
            share((this._area.y - monitor.y + pos.y * scale) / monitor.height),
            share(actor.width / monitor.width), share(actor.height / monitor.height)]);
    }

    /** Like remove(), but a card on screen is first drawn back towards the island. */
    leave(id) {
        const item = this._items.get(id);
        if (!item || !item.actor.mapped || this._dock || !St.Settings.get().enable_animations)
            return this.remove(id);
        this._release();
        item.stop?.();
        this._items.delete(id);
        this._layer.queue();
        closeMenu(item.menu);
        item.menu?.destroy();
        item.card.setActive(false);
        const finish = () => {
            if (this._leaving.delete(finish))
                item.card.destroy();
        };
        this._leaving.add(finish);
        depart(item.actor, finish);
    }

    remove(id) {
        const item = this._items.get(id);
        if (!item)
            return;
        this._release();
        item.stop?.();
        this._items.delete(id);
        this._layer.queue();         // the others, the ball and the cat have to know
        closeMenu(item.menu);
        item.menu?.destroy();
        item.card.destroy();
        if (!this._items.size)
            this.editing = false;
    }

    destroy() {
        this._signals.clear();
        for (const id of this._items.keys())
            this.remove(id);
        for (const finish of this._leaving)
            finish();
    }
}
