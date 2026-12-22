import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {Signals} from '../signals.js';
import {activityFile} from '../notes/store.js';
import {asyncCall} from '../notes/search.js';
import {valid} from '../agents/model.js';

// Read a bounded tail only when a drawer opens or an activity file changes.
export async function recent(root, board) {
    const file = activityFile(root, board);
    const stream = await asyncCall(file, 'read', null, GLib.PRIORITY_LOW);
    try {
        const size = stream.query_info('standard::size', null).get_size();
        stream.seek(Math.max(0, size - 65536), GLib.SeekType.SET, null);
        const bytes = await asyncCall(stream, 'read_bytes', null, 65536, GLib.PRIORITY_LOW);
        const events = [];
        for (const line of new TextDecoder().decode(bytes.get_data()).split('\n')) {
            try {
                const e = JSON.parse(line);
                if (e.board === board && Array.isArray(e.ids) && typeof e.author === 'string' &&
                    typeof e.action === 'string' && Number.isFinite(e.time))
                    events.push(e);
            } catch { /* The first line may be partial. */ }
        }
        return events;
    } finally { stream.close(null); }
}

export class Activity {
    signals = new Signals();
    seen = new Set();
    constructor(host, notify) {
        this.host = host;
        this.notify = notify;
        this.since = Date.now();
        // Only a board name and random event key are sent over the session bus.
        // Verify both against the local log before displaying any notification.
        if (!GLib.getenv("DBUS_SESSION_BUS_ADDRESS")) return;
        this.bus = Gio.DBus.session;
        this.subscription = this.bus.signal_subscribe(null, 'org.gnome.Deskwidgets', 'Activity',
            '/org/gnome/Deskwidgets', null, Gio.DBusSignalFlags.NONE, (_bus, _sender, _path, _iface, _signal, params) => {
                if (params.get_type_string() !== '(ss)') return;
                const [board, key] = params.deepUnpack();
                if (!this.monitor && valid(board)) this.read(board, key);
            });
    }
    open() {
        this.close();
        const dir = activityFile(this.host.root, 'personal', true).get_parent();
        this.monitor = dir.monitor_directory(Gio.FileMonitorFlags.NONE, null);
        this.signals.on(this.monitor, 'changed', (_m, file) => {
            const board = file.get_basename().match(/^(.+)\.jsonl$/)?.[1];
            if (valid(board)) this.read(board);
        });
    }
    async read(board, key = null) {
        const root = this.host.root;
        const events = await recent(root, board).catch(() => []);
        if (this.destroyed || root !== this.host.root) return;
        for (const e of events) {
            if (!e.key || e.time < this.since || key && e.key !== key || this.seen.has(e.key)) continue;
            const suffix = {start_work:'started a card on ', finish_work:'finished a card on ',
                add_cards:'added ' + e.ids.length + (e.ids.length === 1 ? ' card to ' : ' cards to ')}[e.tool];
            if (typeof suffix !== 'string') continue;
            this.seen.add(e.key);
            if (this.seen.size > 256) this.seen.delete(this.seen.values().next().value);
            this.notify(this.host.hidden ? 'Dashboard updated' : e.author + ' ' + suffix + board);
        }
    }
    close() {
        this.signals.clear();
        this.monitor?.cancel();
        this.monitor = null;
    }
    destroy() {
        this.destroyed = true;
        this.close();
        this.bus?.signal_unsubscribe(this.subscription);
    }
}
