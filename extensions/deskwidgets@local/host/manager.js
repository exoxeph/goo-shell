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
import {Gallery} from './gallery.js';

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
        const state = readPositions(preferences.get_string('widget-state'));
        this.approvals = new Map(Object.entries(state.approvals ?? {}));
        this.items = new Map();
        for (const item of Array.isArray(state.items) ? state.items : []) {
            if (typeof item?.id === 'string' && typeof item.type === 'string' && item.settings)
                this.items.set(item.id, item);
        }
        this.gallery = new Gallery(this);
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
        this.unwatch = extension.looks.watch(() => this.updateAccent());
        this.updateAccent();
    }

    async updateAccent() {
        const generation = this.accentRequest = {};
        const accent = await this.extension.looks.accent().catch(() => null);
        if (!this.ready || generation !== this.accentRequest || !/^#[0-9a-f]{6}$/i.test(accent))
            return;
        this.accent = accent;
        for (const slot of this.live.values()) {
            if (this.catalog.get(slot.item.type)?.builtin)
                slot.card?.setAccent?.(accent);
        }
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
        const context = {id: item.id, preview, size: item.size, width: widths[item.size],
            settings: {...item.settings}, fail, openSettings: () => this.extension.openPreferences()};
        if (!entry.builtin) {
            if (describe(entry.file.get_parent(), false).version !== entry.version)
                throw Error('Widget changed');
        } else {
            context.preferences = this.preferences;
            context.dashboard = this.extension.dashboard;
            context.entry = entry;
            // a card changing its own setting remounts it, so let the click finish first
            context.save = patch => GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                const current = this.items.get(item.id);
                if (this.ready && current)
                    this.change(item.id, current.size, {...current.settings, ...patch});
                return GLib.SOURCE_REMOVE;
            });
        }
        if (entry.kind === 'text')
            return textCard(entry.file, context, () =>
                describe(entry.file.get_parent(), entry.builtin).version === entry.version);
        const uri = entry.file.get_uri();
        if (loaded.has(uri) && loaded.get(uri) !== entry.version)
            throw Error('Log out to reload');
        loaded.set(uri, entry.version);
        const module = await import(uri);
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
            return {
                actor: card.actor, width: context.width, type: item.type, size: item.size,
                setActive: active => card.setActive(active),
                setAccent: accent => card.setAccent?.(accent),
                destroy: release, instance: card,
            };
        } catch (error) {
            release();
            throw error;
        }
    }

    unmount(id) {
        const slot = this.live.get(id);
        this.live.delete(id);
        if (slot?.source)
            GLib.Source.remove(slot.source);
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
