// SPDX-License-Identifier: GPL-3.0-or-later
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import St from 'gi://St';
import Meta from 'gi://Meta';
import {VERTICAL} from '../box.js';
import {Signals} from '../signals.js';
import {readPositions} from '../positions.js';
import {discover, describe, widths} from './catalog.js';
import {textCard} from './text.js';
import {settle, unchanged} from './sets.js';
import {ORIGINAL} from '../looks/skins.js';
import {DEFAULT_ACCENT} from '../looks/library.js';
import {sizeOf} from './sizes.js';
import {Kit, wear} from './kit.js';
import {Gallery} from './gallery.js';
import {Order} from './order.js';

// GJS caches ESM by URI for the session. Never claim a changed file is the loaded version.
const loaded = new Map();

function dispose(card) {
    try {
        card?.destroy();
    } catch {
        console.warn('Widget cleanup failed');
        try { card?.actor?.destroy(); } catch { /* already disposed */ }
    }
}

export class Widgets {
    signals = new Signals();
    live = new Map();
    idle = false;

    constructor(extension, grid, preferences) {
        this.extension = extension;
        this.grid = grid;
        this.preferences = preferences;
        this.root = extension.dir.get_child('widgets');
        this.catalog = discover(this.root);
        // the wallpaper may have changed while we were off: bring its set on screen before anything is read
        this.reconcile();
        const state = readPositions(preferences.get_string('widget-state'));
        this.approvals = new Map(Object.entries(state.approvals ?? {}));
        this.items = new Map();
        for (const item of Array.isArray(state.items) ? state.items : []) {
            if (typeof item?.id === 'string' && typeof item.type === 'string' && item.settings)
                this.items.set(item.id, item);
        }
        this.gallery = new Gallery(this);
        this.order = new Order(this);
        this.sharing = !!extension.dashboard.sharing;
        extension.dashboard.onWidgetSharing = value => {
            this.sharing = value;
            if (value)
                this.gallery.close(true);
            grid.share(value);
        };
        grid.share(this.sharing);
        for (const entry of this.catalog.values()) {
            if (!entry.legacy)
                continue;
            const sync = () => {
                if (this.swapping)
                    return;
                if (preferences.get_boolean(entry.legacy.key)) {
                    if (!this.items.has(entry.id))
                        this.items.set(entry.id, this.make(entry, entry.id, 'large'));
                    this.mount(this.items.get(entry.id), this.ready);
                } else {
                    this.unmount(entry.id);
                }
            };
            this.signals.on(preferences, 'changed::' + entry.legacy.key, sync);
            sync();
        }
        for (const item of this.items.values()) {
            if (!this.catalog.get(item.id)?.legacy)
                this.mount(item, false);
        }
        // Switched off or back on by the Everyday / Developer choice.
        this.signals.on(preferences, 'changed::hidden-widgets', () => {
            const hidden = preferences.get_strv('hidden-widgets');
            for (const item of this.items.values()) {
                if (hidden.includes(item.type))
                    this.unmount(item.id);
                else if (!this.live.has(item.id) && !this.catalog.get(item.id)?.legacy)
                    this.mount(item, true);
            }
        });
        this.monitor = global.backend?.get_core_idle_monitor?.() ?? Meta.IdleMonitor?.get_core?.();
        if (this.monitor) {
            this.watch = this.monitor.add_idle_watch(60000, () => {
                this.pause(true);
                this.wake = this.monitor.add_user_active_watch(() => {
                    this.wake = 0;
                    this.pause(false);
                });
            });
        }
        this.ready = true;
        this.unwatch = extension.looks.watch(() => {
            this.updateAccent();
            this.queueSwitch();
        });
        this.signals.on(preferences, 'changed::widgets-everywhere', () => this.queueSwitch());
        extension.looks.glass.changed = () => this.live.forEach(slot => slot.outer?.repaint?.());
        this.updateAccent();
    }

    async updateAccent() {
        const generation = this.accentRequest = {};
        const accent = await this.extension.looks.accent().catch(() => null);
        if (!this.ready || generation !== this.accentRequest || !/^#[0-9a-f]{6}$/i.test(accent))
            return;
        this.accent = accent;
        for (const slot of this.live.values()) {
            slot.outer?.setAccent?.(accent);
        }
    }

    queueSwitch() {
        // both picture keys change one after the other: act once they have settled
        this.switching ||= GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this.switching = 0;
            try {
                this.reconcile();
            } catch (e) {
                console.error('deskwidgets sets: ' + (e.stack ?? e));
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    sets() {
        // the picker asks once per thumbnail: only read the text again when it has changed
        const stored = this.preferences.get_string('wallpaper-widgets');
        if (stored !== this.storedText) {
            this.storedText = stored;
            this.storedSets = readPositions(stored);
        }
        return this.storedSets;
    }

    /** The set on screen, as it would be stored. */
    snapshot() {
        const prefs = this.preferences;
        const list = this.complete(readPositions(prefs.get_string('widget-state')).items);
        const theirs = saved => Object.fromEntries(list.filter(i => saved[i.id]).map(i => [i.id, saved[i.id]]));
        const positions = theirs(readPositions(prefs.get_string('positions'))), skin = prefs.get_string('widgets-skin');
        const places = Object.fromEntries(Object.entries(readPositions(prefs.get_string('widgets-places'))).map(([id, saved]) => [id, theirs(saved)]));
        const owner = prefs.get_string('widgets-owner');
        // before the cards exist, the outline stored last time is still the right one
        const drawn = this.ready ? this.grid.outline() : [];
        const boxes = this.ready && !this.building && drawn.length === this.live.size ? drawn : this.sets()[owner]?.boxes ?? [];
        return {items: list, positions, wifi: prefs.get_boolean('wifi-enabled'),
            updates: prefs.get_boolean('updates-enabled'), boxes, ...skin !== ORIGINAL && {skin},
            ...Object.keys(places).length && {places}};
    }

    /** `items` with Wi-Fi and Updates in it: a card only ever switched on by its setting is not saved there yet. */
    complete(items) {
        const list = (Array.isArray(items) ? items : [])
            .filter(i => typeof i?.id === 'string' && typeof i.type === 'string' && i.settings);
        for (const entry of this.catalog.values()) {
            if (entry.legacy && !list.some(i => i.id === entry.id))
                list.push(this.make(entry, entry.id, 'large'));
        }
        return list;
    }

    /** Where `path`'s widgets sit, as fractions of the screen, for the wallpaper picker. */
    outline(path) {
        if (this.preferences.get_boolean('widgets-everywhere') || path === this.preferences.get_string('widgets-owner'))
            return this.grid.outline();
        return this.sets()[path]?.boxes ?? [];
    }

    /** Makes the set on screen the one belonging to the wallpaper now showing, in its look. */
    reconcile() {
        const prefs = this.preferences;
        const {looks} = this.extension;
        const plan = () => settle({owner: prefs.get_string('widgets-owner'), target: looks.current, skin: looks.chosen.skin,
            everywhere: prefs.get_boolean('widgets-everywhere'), sets: this.sets(), live: this.snapshot()});
        let next = plan();
        if (!next)
            return;
        if (this.ready && next.load) {
            // an open gallery or a widget being dragged belongs to the wallpaper we are leaving
            this.gallery.close(true);
            this.grid.edit(false);
            next = plan();
        }
        prefs.set_string('wallpaper-widgets', JSON.stringify(next.sets));
        if (next.load)
            this.put(next.load, next.fresh);
        prefs.set_string('widgets-owner', next.owner);
        // an open picker redraws its little widgets once the new cards are in place
        if (this.ready && next.load) {
            this.repaint ||= GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1100, () => {
                this.repaint = 0;
                this.extension.looks.changed();
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    put(set, fresh) {
        const prefs = this.preferences;
        const items = this.complete(set.items);
        const legacy = [...this.catalog.values()].filter(e => e.legacy);
        const on = item => {
            const entry = this.catalog.get(item.id);
            return !entry?.legacy || set[item.id] !== false;
        };
        this.stopBuilding();
        // in another look every card is made anew
        const skin = set.skin ?? ORIGINAL, same = skin === prefs.get_string('widgets-skin');
        const stay = this.ready && same ? unchanged(this.snapshot(), {items, positions: set.positions}) : new Set();
        for (const id of [...this.live.keys()]) {
            if (!stay.has(id) || !items.some(i => i.id === id && on(i)))
                this.unmount(id, true);
        }
        this.swapping = true;
        try {
            // the cards still on screen are gone by now, so none of them can claim a place in the new set
            prefs.set_string('widgets-skin', skin);
            prefs.set_string('widgets-places', JSON.stringify(set.places ?? {}));
            prefs.set_string('positions', JSON.stringify(set.positions));
            prefs.set_string('widget-state', JSON.stringify({approvals: this.approvals
                ? Object.fromEntries(this.approvals) : readPositions(prefs.get_string('widget-state')).approvals ?? {}, items}));
            for (const entry of legacy)
                prefs.set_boolean(entry.legacy.key, set[entry.id] === true);
        } finally {
            this.swapping = false;
        }
        if (!this.ready)
            return;
        this.items = new Map(items.map(i => [i.id, i]));
        this.grid.fresh = new Set(fresh ? this.items.keys() : []);
        // One card at a time: building them all in one go holds up a frame. The first waits until the old cards have
        // left and Open Bar has read the new picture, which freezes the desktop from about 0.2 s after the change.
        const waiting = [...this.items.values()].filter(item => on(item) && !this.live.has(item.id));
        const next = () => {
            const item = waiting.shift();
            if (item && this.items.get(item.id) === item && !this.live.has(item.id))
                this.mount(item, 'swap');
            this.building = waiting.length ? GLib.timeout_add(GLib.PRIORITY_DEFAULT, 45, next) : 0;
            return GLib.SOURCE_REMOVE;
        };
        this.building = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 320, next);
    }

    get changing() {
        return !!(this.building || this.switching);
    }

    stopBuilding() {
        if (this.building)
            GLib.Source.remove(this.building);
        this.building = 0;
    }

    pause(idle) {
        this.idle = idle;
        this.grid.pause(idle);
        if (idle)
            this.gallery.close(true);
    }

    save() {
        this.preferences.set_string('widget-state', JSON.stringify({
            approvals: Object.fromEntries(this.approvals), items: [...this.items.values()],
        }));
    }

    make(entry, id, size) {
        return {id, type: entry.id, size, settings: Object.fromEntries(entry.settings.map(s => [s.key, s.default]))};
    }

    add(entry, size, settings) {
        const original = entry.legacy && !this.live.has(entry.id);
        this.order.tidy(false);
        const item = this.make(entry, original ? entry.id : GLib.uuid_string_random(), size);
        Object.assign(item.settings, settings);
        this.items.set(item.id, item);
        this.save();
        if (original)
            this.preferences.set_boolean(entry.legacy.key, true);
        else
            this.mount(item, true);
        return item.id;
    }

    change(id, size, settings) {
        const item = this.items.get(id);
        item.size = size;
        item.settings = {...settings};
        this.save();
        this.mount(item, true);
    }

    remove(id) {
        const legacy = this.catalog.get(id)?.legacy;
        if (legacy) {
            this.preferences.set_boolean(legacy.key, false);
        } else {
            this.unmount(id);
            this.items.delete(id);
            this.grid.forget(id);
            this.save();
        }
    }

    trusted(entry) {
        return entry && !entry.error && (entry.builtin || this.approvals.get(entry.id) === entry.version);
    }

    async create(item, preview, fail) {
        const entry = this.catalog.get(item.type);
        if (!this.trusted(entry) || !entry.sizes.includes(item.size))
            throw Error('Missing or unapproved widget');
        const skin = this.preferences.get_string('widgets-skin'), kit = skin === ORIGINAL ? null : new Kit(skin, this.accent ?? DEFAULT_ACCENT, preview ? null : this.extension.looks.glass);
        const measures = kit && sizeOf(item.type, item.size);
        const context = {id: item.id, preview, size: item.size, width: measures?.width ?? widths[item.size],
            settings: {...item.settings}, fail, kit};
        if (!entry.builtin) {
            if (describe(entry.file.get_parent(), false).version !== entry.version)
                throw Error('Widget changed');
        } else {
            context.preferences = this.preferences;
            context.dashboard = this.extension.dashboard;
            context.entry = entry;
            context.grid = this.grid;
            // a card changing its own setting remounts it, so let the click finish first
            context.save = patch => GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                const current = this.items.get(item.id);
                if (this.ready && current)
                    this.change(item.id, current.size, {...current.settings, ...patch});
                return GLib.SOURCE_REMOVE;
            });
        }
        if (entry.kind === 'text') {
            const card = textCard(entry.file, context, () =>
                describe(entry.file.get_parent(), entry.builtin).version === entry.version);
            return kit ? wear(card, kit) : card;
        }
        const uri = entry.file.get_uri();
        if (loaded.has(uri) && loaded.get(uri) !== entry.version)
            throw Error('Log out to reload');
        loaded.set(uri, entry.version);
        const module = await import(uri);
        const faces = kit && entry.builtin && entry.file.get_parent().get_child('faces.js');
        if (faces && faces.query_exists(null))
            context.face = (await import(faces.get_uri()))[skin];
        if (!this.ready)
            throw Error('Disabled');
        const signals = new Signals();
        const cancellable = new Gio.Cancellable();
        let card;
        const release = () => {
            cancellable.cancel();
            signals.clear();
            dispose(card);
        };
        try {
            card = module.create({...context, signals, cancellable});
            if (!(card?.actor instanceof St.BoxLayout) || card.actor.get_parent() ||
                typeof card.setActive !== 'function' || typeof card.destroy !== 'function')
                throw Error('Invalid card');
            if (entry.builtin && this.accent)
                card.setAccent?.(this.accent);
            const outer = {
                actor: card.actor, width: context.width, type: item.type, size: item.size,
                setActive: active => card.setActive(active),
                setAccent: accent => entry.builtin && card.setAccent?.(accent),
                destroy: release, instance: card,
            };
            return kit ? wear(outer, kit, context.face && measures, context.face?.bare) : outer;
        } catch (error) {
            release();
            throw error;
        }
    }

    unmount(id, leaving = false) {
        const slot = this.live.get(id);
        this.live.delete(id);
        if (slot?.source)
            GLib.Source.remove(slot.source);
        if (leaving)
            this.grid.leave(id);
        else
            this.grid.remove(id);
    }

    mount(item, animate) {
        const {id, type} = item;
        this.unmount(id);
        if (this.preferences.get_strv('hidden-widgets').includes(type))
            return;
        const slot = {item};
        this.live.set(id, slot);
        const current = () => this.live.get(id) === slot;
        const entry = this.catalog.get(type);
        const place = card => {
            slot.card = card.instance ?? card;
            slot.outer = card;
            this.grid.add(id, card, id === type ? entry?.legacy : null, animate);
        };
        const fail = () => {
            if (!current() || slot.source || slot.failed)
                return;
            slot.failed = true;
            slot.source = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                slot.source = 0;
                this.grid.remove(id);
                const actor = new St.BoxLayout({...VERTICAL, reactive: true, style_class: 'dw-card'});
                actor.add_child(new St.Label({text: entry?.name ?? type, style_class: 'dw-name'}));
                actor.add_child(new St.Label({text: 'Widget unavailable', style_class: 'dw-subtitle'}));
                for (const [label, action] of [['Review', () => this.gallery.open(id)],
                    ['Retry', () => this.mount(item, true)], ['Remove', () => this.remove(id)]]) {
                    const button = new St.Button({label, style_class: 'dw-button'});
                    button.connect('clicked', action);
                    actor.add_child(button);
                }
                place({actor, width: 208, setActive() {}, destroy: () => actor.destroy()});
                return GLib.SOURCE_REMOVE;
            });
        };
        this.create(item, false, fail).then(card => {
            if (!current() || slot.failed)
                return dispose(card);
            let previous;
            const activate = card.setActive.bind(card);
            card.setActive = active => {
                if (previous === active || slot.failed)
                    return;
                previous = active;
                try { activate(active); } catch { fail(); }
            };
            place(card);
        }).catch(fail);
    }

    destroy() {
        // so that whatever changes while we are off finds this wallpaper's set stored as it was left
        const owner = this.preferences.get_string('widgets-owner');
        if (owner)
            this.preferences.set_string('wallpaper-widgets', JSON.stringify({...this.sets(), [owner]: this.snapshot()}));
        if (this.switching)
            GLib.Source.remove(this.switching);
        this.switching = 0;
        if (this.repaint)
            GLib.Source.remove(this.repaint);
        this.repaint = 0;
        this.stopBuilding();
        this.order.destroy();
        this.ready = false;
        this.unwatch();
        this.signals.clear();
        if (this.watch)
            this.monitor.remove_watch(this.watch);
        if (this.wake)
            this.monitor.remove_watch(this.wake);
        this.extension.dashboard.onWidgetSharing = null;
        this.gallery.close(true);
        for (const id of this.live.keys())
            this.unmount(id);
    }
}
