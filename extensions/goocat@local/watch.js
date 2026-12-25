// SPDX-License-Identifier: GPL-3.0-or-later
// Your boards: what changes on them and what falls due. Files are read the way the dashboard reads them: in the background,
// no links, nothing that is not a plain file.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {diffBoards, reminders} from './boards.js';

const FRESH = 12 * 3600 * 1000;                 // ms; a reminder older than this is not brought up any more
const WORDS = {started: t => `Working on: ${t}`, finished: t => `Finished: ${t}`, cleared: (_, board) => `Everything on ${board} is done`};
const isBoard = name => name.endsWith('.md') && !name.startsWith('.');

export class Watch {
    _boards = new Map();
    _pending = new Set();
    _cancel = new Gio.Cancellable();
    _work = Promise.resolve();

    /** `ext`: the widgets, `root`: the notes folder. `after(name, seconds, fn)` and `stop(name)` keep one timer per name. */
    constructor(ext, root, {settings, tell, after, stop}) {
        Object.assign(this, {_root: root, _settings: settings, _tell: tell, _after: after, _stop: stop});
        this._start(ext).catch(e => this._failed(e));
    }

    async _start(ext) {
        const load = file => import(`file://${ext.path}/${file}`);
        const [board, agents, {children, asyncCall}, {fileAt}] = await Promise.all(
            ['board/model.js', 'agents/model.js', 'notes/search.js', 'notes/store.js'].map(load));
        if (this._cancel.is_cancelled())
            return;
        Object.assign(this, {_kit: {...board, ...agents}, _children: children, _call: asyncCall, _fileAt: fileAt});
        const folder = this._folder = Gio.File.new_for_path(`${this._root}/boards`);
        this._monitor = folder.monitor_directory(Gio.FileMonitorFlags.WATCH_MOVES, null);
        this._monitor.connect('changed', (_, file, other) => {
            // it is made with the first board, seconds before that is noticed: then only the folder itself is reported
            if (file.equal(folder))
                this._then(() => this._list());
            for (const name of [file, other].map(f => f?.get_basename()))
                name && isBoard(name) && this._pending.add(name);
            this._after('boards', 1, () => this._then(() => this._read()));
        });
        this._then(() => this._list());
        this._then(() => this._read());
    }

    // one thing after the other, so that two readings of a board cannot change places
    _then(job) {
        this._work = this._work.then(() => !this._cancel.is_cancelled() && job()).catch(e => this._failed(e));
    }

    _failed(e) {
        if (!this._cancel.is_cancelled())
            console.warn(`goocat: boards: ${e.message}`);
    }

    async _list() {
        try {
            for await (const info of this._children(this._folder, this._cancel)) {
                if (isBoard(info.get_name()))
                    this._pending.add(info.get_name());
            }
        } catch (e) {
            if (!e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND))       // no board yet: waited for
                throw e;
        }
    }

    async _load(name) {
        const file = this._fileAt(this._root, `boards/${name}`);
        const info = await this._call(file, 'query_info', this._cancel, 'standard::type', Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, GLib.PRIORITY_LOW);
        if (info.get_file_type() !== Gio.FileType.REGULAR)
            throw Error(`${name} is not a plain file`);
        const [, bytes] = await this._call(file, 'load_contents', this._cancel);
        return this._kit.parse(new TextDecoder().decode(bytes));
    }

    async _read() {
        for (const name of this._pending) {
            this._pending.delete(name);
            const before = this._boards.get(name);
            let after;
            try {
                after = await this._load(name);
            } catch (e) {
                if (this._cancel.is_cancelled())
                    return;
                // one that cannot be read just now stays as it was
                if (e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND))
                    this._boards.delete(name);
                else
                    this._failed(e);
                continue;
            }
            if (this._cancel.is_cancelled())
                return;
            this._boards.set(name, after);
            const board = name.slice(0, -3);
            for (const {kind, title} of before ? diffBoards(before, after, this._kit).slice(0, 3) : []) {
                if (this._settings.get_boolean(kind === 'started' ? 'coding' : 'reminders'))
                    this._tell(kind, {text: WORDS[kind](title, board), open: {board}});
            }
        }
        this.remind();
    }

    /** Tells what is due by now, and waits for the next one. */
    remind() {
        this._stop('due');
        if (!this._kit || !this._settings.get_boolean('reminders'))
            return;
        const now = Date.now(), told = this._settings.get_strv('reminded');
        const all = [...this._boards].flatMap(([name, board]) => reminders(board, this._kit).map(each => ({...each, board: name.slice(0, -3)})));
        const ripe = all.filter(({key, at}) => at <= now && now - at < FRESH && !told.includes(key));
        if (ripe.length) {
            // the list only has to hold what could still come up
            const current = new Set(all.map(({key}) => key));
            this._settings.set_strv('reminded', [...told.filter(key => current.has(key)), ...ripe.map(({key}) => key)]);
            const [{title, board}] = ripe, more = ripe.length - 1;
            this._tell('due', {text: `Due: ${title}${more ? ` and ${more} more` : ''}`, open: {board}});
        }
        const later = Math.min(...all.map(({at}) => +at).filter(at => at > now));
        if (Number.isFinite(later))
            this._after('due', (later - now) / 1000 + 1, () => this.remind());
    }

    destroy() {
        this._cancel.cancel();
        this._monitor?.cancel();
        this._stop('boards');
        this._stop('due');
    }
}
