// Notes and cards, written only through the widgets add-on's own code (reached while it is switched on).
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {ExtensionState} from 'resource:///org/gnome/shell/misc/extensionUtils.js';

export function widgets() {
    const ext = Main.extensionManager.lookup('deskwidgets@local');
    return ext?.state === (ExtensionState.ACTIVE ?? ExtensionState.ENABLED) && ext.stateObj?.dashboard ? ext : null;
}

const NOTE = /^(notes\/[^/]+|inbox)\.md$/;
const BOARD = /^[\p{L}\p{N}_][-\p{L}\p{N}_.]{0,99}$/u;

/** Whether that note or board is really one of yours. Asked before anything is opened. */
export function has(kind, name) {
    const host = widgets()?.stateObj.dashboard;
    const relative = kind === 'note' && NOTE.test(name) ? name
        : kind === 'card' && BOARD.test(name) ? `boards/${name}.md` : null;
    return !!host && !!relative && Gio.File.new_for_path(`${host.root}/${relative}`).query_exists(null);
}

async function modules(...names) {
    const ext = widgets();
    if (!ext)
        throw Error('Switch on Widgets & dashboard first');
    return [ext.stateObj.dashboard, ...await Promise.all(names.map(n => import(`${ext.dir.get_uri()}/${n}.js`)))];
}

const stamp = () => GLib.DateTime.new_now_local().format('%F-%H%M%S');

// localFile is the widgets' own rule: stays inside the notes folder, follows no links.
function create(store, root, path, bytes) {
    const stream = store.localFile(root, path, true).create(Gio.FileCreateFlags.PRIVATE, null);
    stream.write_all(bytes, null);
    stream.close(null);
}

/** `item` is {text} or {image: path to a PNG}. The picture is copied, so it outlives the clipboard history. */
function markdown(store, root, item, from) {
    if (!item.image)
        return item.text;
    const name = `clip-${stamp()}-${GLib.random_int_range(1000, 10000)}.png`;
    const [, bytes] = Gio.File.new_for_path(item.image).load_contents(null);
    create(store, root, `notes/attachments/${name}`, bytes);
    return `![picture](${from}${name})`;
}

const heading = item => item.image ? 'Picture from the clipboard'
    : (item.text.split('\n').find(l => l.trim()) ?? 'From the clipboard').trim().replace(/^#+\s*/, '').slice(0, 80);

export async function saveNote(item) {
    const [host, store] = await modules('notes/store');
    const path = `notes/${stamp()}-${GLib.random_int_range(100, 1000)}.md`;
    const text = markdown(store, host.root, item, 'attachments/');
    create(store, host.root, path, new TextEncoder().encode(text + '\n'));
    return path;
}

export async function makeCard(item) {
    const [host, model, agents, last, store] = await modules('board/model', 'agents/model', 'board/view', 'notes/store');
    const name = last.lastBoard?.(host.root) ?? 'Personal';
    const doc = host.document(`boards/${name}.md`);
    if (!doc.flush())
        throw Error('The board could not be saved');
    doc.check();
    if (doc.conflict)
        throw Error('The board changed on disk');
    const board = model.parse(doc.text || model.template);
    const card = model.newCard(heading(item).replace(/#/g, ''));
    // pictures sit beside the notes; a board is one folder over
    const body = markdown(store, host.root, item, '../notes/attachments/');
    card.details = agents.detailLines([], body.split('\n').map(l => agents.metadata(`  ${l}`) ? `\\${l}` : l).join('\n'));
    model.insert(model.ensure(board, 'Inbox'), card);
    if (!doc.edit(model.serialize(board), 0))
        throw Error('The board could not be saved');
    doc.emit(true);
    return name;
}

export async function newNote() {
    const [host, library] = await modules('notes/library');
    host.open();
    host.page(0);
    const notes = host.active?.notes;
    if (!notes)
        return false;
    notes.select(library.newNote());
    notes.entry?.grab_key_focus();
    return true;
}

/** Show a note (name = its path), or a card (name = board, item = title), if it exists. */
export async function open(kind, name, item) {
    const [host, model, agents] = await modules('board/model', 'agents/model');
    if (!has(kind, name))
        return false;
    host.open();
    host.page(0);
    const screen = host.active;
    if (!screen?.board)
        return false;
    if (kind === 'note') {
        screen.notes.select(name);
        return true;
    }
    screen.board.select(name);
    const card = screen.board.model.columns.flatMap(model.cards)
        .find(c => agents.describe(c, '').title === item);
    if (card)
        screen.board.details(card);
    return true;
}
