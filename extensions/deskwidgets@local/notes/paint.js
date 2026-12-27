// SPDX-License-Identifier: GPL-3.0-or-later
// A note entry that writes in the chosen colour, and the row of dots that chooses it.
import St from 'gi://St';
import Pango from 'gi://Pango';
import {parse, serialize, retype, runs} from './ink.js';
import {ink as inTone} from '../dashboard/tone.js';

export const inks = [null, '#a693ff', '#ff8fa4', '#ffb76c', '#f5dc75', '#77dfae', '#62d4e3', '#80abff'];
const names = ['white', 'violet', 'pink', 'orange', 'yellow', 'green', 'teal', 'blue'];
let pen = null; // shared by every note until the shell restarts

export const rgb = color => [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) * 257);
export const foreground = color => Pango.attr_foreground_new(...rgb(color));

const bytes = new TextEncoder();
export function attributes(text, ink) {
    const list = new Pango.AttrList();
    const chars = Array.from(text);
    for (const [start, end, color] of runs(ink)) {
        const attr = foreground(inTone(color));       // only as shown: the note keeps the colour that was chosen
        attr.start_index = bytes.encode(chars.slice(0, start).join('')).length;
        attr.end_index = attr.start_index + bytes.encode(chars.slice(start, end).join('')).length;
        list.insert(attr);
    }
    return list;
}

/** Shows doc's Markdown in the entry without the colour tags and saves what is typed with them. */
export function inked(entry, doc, {delay = 600, origin = null, edited = () => {}} = {}) {
    const field = entry.clutter_text;
    let text = '', ink = [], saved = null, loading = false, caret = -1;
    const paint = () => field.set_attributes(attributes(text, ink));
    const write = () => {
        saved = serialize(text, ink);
        doc.edit(saved, delay, origin);
        edited();
    };
    function load() {
        if (doc.text === saved) return;
        saved = doc.text;
        ({text, ink} = parse(saved));
        loading = true;
        entry.set_text(text);
        loading = false;
        paint();
    }
    field.connect('cursor-changed', () => { caret = field.cursor_position; });
    field.connect('text-changed', () => {
        if (loading) return;
        const next = entry.get_text();
        ink = retype(text, ink, next, pen, caret);
        text = next;
        paint();
        write();
    });
    // St resets the attributes whenever it restyles the entry
    entry.connect_after('style-changed', paint);
    load();
    return {
        load,
        /** Recolour the selection, if there is one. */
        recolour() {
            const length = ink.length;
            const at = position => position < 0 ? length : position;
            const [from, to] = [at(field.cursor_position), at(field.selection_bound)].sort((x, y) => x - y);
            if (from === to) return;
            ink = ink.map((color, i) => i >= from && i < to ? pen : color);
            paint();
            write();
        },
    };
}

export const penColor = () => pen;

export function dots(note, picked = () => {}) {
    const row = new St.BoxLayout({style_class: 'db-tabs'});
    const show = () => row.get_children().forEach((dot, i) => {
        const color = inTone(inks[i] ?? '#ffffff');
        dot.style = 'color: ' + color + (pen === inks[i] ? inTone('; background-color: #38383f;') : ';');
    });
    inks.forEach((color, i) => {
        const dot = new St.Button({label: '●', can_focus: true, style_class: 'db-dot',
            accessible_name: 'Write in ' + names[i]});
        dot.connect('clicked', () => {
            pen = color;
            note()?.recolour();
            show();
            picked();
        });
        row.add_child(dot);
    });
    show();
    return row;
}
