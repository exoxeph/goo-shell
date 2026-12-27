// SPDX-License-Identifier: GPL-3.0-or-later
// Every Markdown note outside boards, newest first, and what its card shows.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {lines} from './prose.js';
export {lines};

export const newNote = () => 'notes/' + GLib.DateTime.new_now_local().format('%F-%H%M%S') + '.md';

export function listNotes(root, limit = 60) {
    const found = [];
    function walk(path, depth) {
        const list = Gio.File.new_for_path(root + '/' + path).enumerate_children(
            'standard::name,standard::type,standard::size,time::modified,time::modified-usec',
            Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null);
        for (let info; (info = list.next_file(null));) {
            const name = info.get_name();
            if (name.startsWith('.') || (!path && name === 'boards'))
                continue;
            if (info.get_file_type() === Gio.FileType.DIRECTORY && depth < 1)
                walk(path + name + '/', depth + 1);
            else if (info.get_file_type() === Gio.FileType.REGULAR && name.endsWith('.md') && info.get_size())
                found.push({path: path + name, at: info.get_attribute_uint64('time::modified') * 1e6 +
                    info.get_attribute_uint32('time::modified-usec')});
        }
        list.close(null);
    }
    try { walk('', 0); } catch { /* no notes folder yet */ }
    return found.sort((a, b) => b.at - a.at).slice(0, limit);
}

// Avoid parsing an entire large document for each card, or cutting through a tag.
export function previewLines(data) {
    let text = new TextDecoder().decode(data.subarray(0, 4000));
    if (data.length > 4000) text = text.slice(0, Math.max(0, text.lastIndexOf('\n')));
    return lines(text).filter(l => l.plain.trim());
}

/** Title and preview of a note: its first line with words, then the next few. */
export function summary(root, path, preview = 3) {
    let all = [];
    try {
        const [, data] = Gio.File.new_for_path(root + '/' + path).load_contents(null);
        all = previewLines(data);
    } catch { /* gone or unreadable */ }
    return {title: all[0]?.markup ?? 'Empty note', body: all.slice(1, 1 + preview).map(l => l.markup).join('\n')};
}
