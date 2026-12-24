// SPDX-License-Identifier: GPL-3.0-or-later
// Every Markdown note outside boards, newest first, and what its card shows.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {parse, runs} from './ink.js';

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

// one line of note text as Pango markup, colours kept, Markdown markers dropped
function markup(chars, ink) {
    const esc = part => GLib.markup_escape_text(part.join(''), -1);
    let out = '', from = 0;
    for (const [start, end, color] of runs(ink)) {
        out += esc(chars.slice(from, start)) + '<span foreground="' + color + '">' + esc(chars.slice(start, end)) + '</span>';
        from = end;
    }
    return out + esc(chars.slice(from));
}

export function lines(markdown) {
    const {text, ink} = parse(markdown);
    let at = 0;
    return text.split('\n').map(line => {
        const chars = Array.from(line);
        const colours = ink.slice(at, at + chars.length);
        at += chars.length + 1;
        const box = line.match(/^\s*[-*] \[([ xX])\] /);
        const lead = box ?? line.match(/^\s*(?:#{1,6}|[-*>])\s+/);
        const skip = lead ? Array.from(lead[0]).length : 0;
        const mark = box ? (box[1] === ' ' ? '☐ ' : '☑ ') : '';
        return {plain: line.slice(lead?.[0].length ?? 0), markup: mark + markup(chars.slice(skip), colours.slice(skip))};
    });
}

/** Title and preview of a note: its first line with words, then the next few. */
export function summary(root, path, preview = 3) {
    let all = [];
    try {
        const [, data] = Gio.File.new_for_path(root + '/' + path).load_contents(null);
        all = lines(new TextDecoder().decode(data.subarray(0, 4000))).filter(l => l.plain.trim());
    } catch { /* gone or unreadable */ }
    return {title: all[0]?.markup ?? 'Empty note', body: all.slice(1, 1 + preview).map(l => l.markup).join('\n')};
}
