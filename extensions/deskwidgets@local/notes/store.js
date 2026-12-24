import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {cards, parse, serialize} from '../board/model.js';
import {comments, identity, identify, valid} from '../agents/model.js';
import {Signals} from '../signals.js';

export const now = format => GLib.DateTime.new_now_local().format(format);
export const today = () => now('%F');
export const expand = path => path.replace(/^~(?=\/|$)/, () => GLib.get_home_dir());

export function timeout(ms, callback) {
    return GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        callback();
        return GLib.SOURCE_REMOVE;
    });
}

// Only local, relative Markdown paths. Reject links at each component, including
// a link substituted for a directory since the editor opened.
export function fileAt(root, relative, create = false) {
    if (!relative.endsWith('.md')) throw Error('Invalid note path');
    return localFile(root, relative, create);
}

export function activityFile(root, name, create = false) {
    if (!valid(name)) throw Error('Invalid board');
    const file = localFile(root, 'boards/.activity/' + name + '.jsonl', create);
    if (file.query_exists(null)) {
        const info = file.query_info('standard::type,unix::nlink', Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null);
        if (info.get_file_type() !== Gio.FileType.REGULAR || info.get_attribute_uint32('unix::nlink') > 1)
            throw Error('Unsafe activity file');
    }
    return file;
}

function record(root, board, before, after) {
    const snapshot = model => new Map(model.columns.flatMap(col => cards(col).map((card, position) =>
        [identity(card), {card, column: col.name, position}])));
    const previous = snapshot(parse(before));
    const next = snapshot(after);
    const events = [];
    function add(id, action) {
        events.push(JSON.stringify({time: Date.now(), board, author: 'Me', ids: id ? [id] : [], action}));
    }
    for (const [id, {card, column, position}] of next) {
        const old = previous.get(id);
        if (!old) add(id, 'added to ' + column);
        else if (old.column !== column) add(id, 'moved to ' + column);
        else if (comments(card).length > comments(old.card).length) add(id, 'commented');
        else if (card.status !== old.card.status) add(id, card.status === 'x' ? 'marked done' : 'changed status');
        else if (card.text !== old.card.text || card.details.join('\n') !== old.card.details.join('\n')) add(id, 'edited card');
        else if (old.position !== position && previous.size === next.size) add(id, 'reordered in ' + column);
    }
    for (const id of previous.keys())
        if (id && !next.has(id)) add(id, 'removed card');
    if (!events.length) add(null, 'edited board');
    const stream = activityFile(root, board, true).append_to(Gio.FileCreateFlags.PRIVATE, null);
    try {
        stream.write_all(new TextEncoder().encode(events.join('\n') + '\n'), null);
    } finally {
        stream.close(null);
    }
}

export function localFile(root, relative, create) {
    if (!GLib.path_is_absolute(root))
        throw Error('Choose an absolute notes folder');
    let path = GLib.canonicalize_filename(root, null);
    for (const part of relative.split('/')) {
        if (!part || part === '..' || part === '.' || part.includes('\0'))
            throw Error('Invalid note path');
        if (create && GLib.mkdir_with_parents(path, 0o700) !== 0)
            throw Error('Cannot create notes folder');
        path = GLib.build_filenamev([path, part]);
        if (GLib.file_test(path, GLib.FileTest.IS_SYMLINK))
            throw Error('Linked notes are unsupported');
    }
    return Gio.File.new_for_path(path);
}

function read(file) {
    try {
        const [, bytes, etag] = file.load_contents(null);
        return {text: new TextDecoder('utf-8', {fatal: true}).decode(bytes), etag};
    } catch (e) {
        if (e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND))
            return {text: '', etag: null};
        throw e;
    }
}

// A shared document per displayed path. Keep unresolved conflicts in memory
// across page switches and close, without keeping their file monitors alive.
export class Document {
    signals = new Signals();
    listeners = new Set();
    constructor(root, path) {
        this.root = root;
        this.path = path;
        this.load();
    }
    get file() {
        return fileAt(this.root, this.path, true);
    }
    load() {
        this.cancel();
        this.disk = read(this.file);
        this.text = this.disk.text;
        this.dirty = this.conflict = false;
        this.error = '';
        this.emit(true);
    }
    emit(reload, origin = null) {
        for (const fn of this.listeners) {
            if (fn !== origin)
                fn(reload);
        }
    }
    watch(fn) {
        this.listeners.add(fn);
        if (!this.monitor) {
            this.monitor = this.file.monitor_file(Gio.FileMonitorFlags.NONE, null);
            this.signals.on(this.monitor, 'changed', () => {
                try {
                    this.check();
                } catch (e) {
                    this.fail(e);
                }
            });
        }
        return () => {
            if (!this.listeners.delete(fn))
                return;
            if (!this.listeners.size) {
                this.signals.clear();
                this.monitor.cancel();
                this.monitor = null;
                this.flush();
            }
        };
    }
    check() {
        const disk = read(this.file);
        if (disk.text !== this.disk.text) {
            if (!this.dirty) {
                this.load();
            } else {
                this.conflict = true;
                this.cancel();
                this.emit(false);
            }
            return false;
        }
        this.disk = disk;
        return true;
    }
    cancel() {
        if (this.timer)
            GLib.Source.remove(this.timer);
        this.timer = 0;
    }
    edit(text, delay = 600, origin = null) {
        this.cancel();
        this.text = text;
        this.dirty = true;
        if (origin)
            this.emit(true, origin);
        if (!delay)
            return this.flush();
        this.timer = timeout(delay, () => {
            this.timer = 0;
            this.flush();
        });
        return true;
    }
    fail(e) {
        this.error = e.message;
        this.emit(false);
        return false;
    }
    flush(force = false) {
        this.cancel();
        if (!this.dirty)
            return true;
        try {
            if (!force && (this.conflict || !this.check()))
                return false;
            const board = this.path.match(/^boards\/([^/]+)\.md$/)?.[1];
            const model = board && parse(this.text);
            if (model) {
                for (const card of model.columns.flatMap(cards)) identify(card, GLib.uuid_string_random);
                this.text = serialize(model);
            }
            const [, etag] = this.file.replace_contents(new TextEncoder().encode(this.text),
                force ? null : this.disk.etag, false,
                Gio.FileCreateFlags.PRIVATE | Gio.FileCreateFlags.REPLACE_DESTINATION, null);
            if (model && valid(board) && this.disk.text !== this.text) {
                try { record(this.root, board, this.disk.text, model); }
                catch (e) { console.warn('Dashboard activity: ' + e.message); }
            }
            this.disk = {text: this.text, etag};
            this.dirty = this.conflict = false;
            this.error = '';
            this.emit(false);
            return true;
        } catch (e) {
            return this.fail(e);
        }
    }
}
