import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {add, box, button} from '../dashboard/ui.js';
import {children, asyncCall} from '../notes/search.js';
import {fileAt} from '../notes/store.js';
import {aliases, matches, valid} from '../agents/model.js';
import {discover} from './repos.js';

export async function refresh(host, cancel) {
    host.loadingBoards = true;
    const dir = Gio.File.new_for_path(host.root + '/boards');
    const boards = new Map([['personal', []]]);
    const repos = host.fixture ? Promise.resolve(host.fixture) : discover(cancel);
    try {
        for await (const f of children(dir, cancel)) {
            const name = f.get_name().replace(/\.md$/, '');
            if (!valid(name) || !f.get_name().endsWith('.md') || f.get_file_type() !== Gio.FileType.REGULAR)
                continue;
            const file = fileAt(host.root, 'boards/' + f.get_name());
            const stream = await asyncCall(file, 'read', cancel, GLib.PRIORITY_LOW);
            try {
                const bytes = await asyncCall(stream, 'read_bytes', cancel, 4096, GLib.PRIORITY_LOW);
                boards.set(name, aliases(new TextDecoder().decode(bytes.get_data())));
            } finally { stream.close(null); }
        }
    } catch (e) {
        if (!cancel.is_cancelled() && dir.query_exists(null))
            console.warn(e.message);
    }
    const found = await repos.catch(() => []);
    if (cancel.is_cancelled())
        return;
    host.loadingBoards = false;
    host.repos = found;
    for (const {name} of found)
        if (valid(name) && !boards.has(name))
            boards.set(name, []);
    host.directory = Array.from(boards, ([name, names]) => ({name, aliases: names}));
    host.pill?.address.update();
    for (const {board} of host.screens) {
        if (!board) continue;
        if (board.editing) board.address?.update();
        else if (!board.picking && !board.drag && !board.menu && found.some(r => r.name === board.name))
            board.render();
    }
}

export function autocomplete(host, input, resize = () => {}) {
    const list = box(true);
    let options = [], index = -1, picked;
    const prefix = () => input.get_text().match(/^@([^@\s/{(]*)(?:\s|$)/)?.[1];
    function pick(name) {
        picked = name;
        input.set_text('@' + name + ' ' + input.get_text().replace(/^@\S*\s*/, ''));
        input.grab_key_focus();
        input.clutter_text.set_cursor_position(-1);
        update();
    }
    function update() {
        list.destroy_all_children();
        const q = prefix();
        if (q !== picked)
            picked = null;
        options = host.hidden || q === undefined || picked ? [] : matches(host.directory, q);
        if (options.length === 1 && /^@\S+\s/.test(input.get_text()))
            options = [];
        if (index >= options.length)
            index = -1;
        const start = Math.max(0, index - 4);
        options.slice(start, start + 5).forEach(({name}, i) =>
            add(list, button('@' + name, () => pick(name), i + start === index ? 'db-button db-active' : 'db-button')));
        list.visible = !!options.length;
        resize(Math.min(5, options.length));
    }
    input.clutter_text.connect('text-changed', () => { index = -1; update(); });
    input.clutter_text.connect('key-press-event', (_, e) => {
        const k = e.get_key_symbol();
        if (!options.length)
            return false;
        if (k === Clutter.KEY_Tab || k === Clutter.KEY_Return && index >= 0)
            pick(options[Math.max(0, index)].name);
        else if ([Clutter.KEY_Down, Clutter.KEY_Up].includes(k)) {
            index = (Math.max(k === Clutter.KEY_Up ? 0 : -1,index) + (k === Clutter.KEY_Down ? 1 : -1) + options.length) % options.length;
            update();
        } else return false;
        return true;
    });
    update();
    return {list, update, resolve() {
        const q = prefix();
        if (q === undefined) return '';
        if (picked) return picked;
        if (host.loadingBoards) return null;
        const choices = matches(host.directory, q);
        if (choices.length === 1 && q) return choices[0].name;
        if (index >= 0 && options[index]) { pick(options[index].name); return null; }
        if (!host.hidden && !choices.length && valid(q)) return q;
        return null;
    }};
}
