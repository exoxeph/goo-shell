// Pango ranges count UTF-8 bytes. Clutter counts characters, JS counts UTF-16 units.
import Pango from 'gi://Pango';
import {attributes} from './paint.js';
import {inline, parse} from './markdown.js';
import {lead, rows, tokens, yellow} from './prose.js';

const rgb = color => [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) * 257);
const foreground = color => Pango.attr_foreground_new(...rgb(color));
const styles = {
    color: part => foreground(part.color),
    bold: () => Pango.attr_weight_new(Pango.Weight.BOLD),
    italic: () => Pango.attr_style_new(Pango.Style.ITALIC),
    strike: () => Pango.attr_strikethrough_new(true),
    code: () => Pango.attr_family_new('monospace'),
    highlight: p => Pango.attr_background_new(...rgb(p.shade ?? yellow)),
    link: () => Pango.attr_underline_new(Pango.Underline.SINGLE),
};
export const size = level => [1, 1.85, 1.5, 1.28, 1.15, 1.08, 1][level];

export function paint(field, text, ink) {
    const list = attributes(text, ink);
    const bytes = [0];
    let caret = text.length, pos = 0, n = 0;
    for (const ch of text) {
        if (pos++ === field.cursor_position) caret = bytes.length - 1;
        const c = ch.codePointAt(0);
        n += c < 128 ? 1 : c < 2048 ? 2 : c < 65536 ? 3 : 4;
        if (ch.length === 2) bytes.push(n);
        bytes.push(n);
    }
    function set(attr, start, end) {
        if (start >= end) return;
        attr.start_index = bytes[start];
        attr.end_index = bytes[end];
        list.change(attr);
    }
    let at = 0;
    for (const block of parse(text)) {
        const lines = rows(block.raw);
        const base = at;
        let start = base;
        at += block.raw.length;
        lines.forEach((line, i) => {
            const end = start + line.length;
            const active = start <= caret && caret <= end;
            const marker = (a, b) => set(active ? foreground('#858597') : Pango.attr_size_new_absolute(1), a, b);
            if (block.type === 'code') {
                set(styles.code(), start, end);
                if (!i || (block.closed && i === lines.length - 1)) marker(start, end);
                else for (const t of tokens(line, block.info)) set(foreground(t.color), start + t.start, start + t.end);
            } else {
                const prefix = line.match(lead)?.[0] ?? '';
                if (block.level) {
                    set(Pango.attr_scale_new(size(block.level)), start, end);
                    set(styles.bold(), start, end);
                }
                if (block.type === 'item') set(foreground('#858597'), start, start + prefix.length);
                else marker(start, start + prefix.length);
                function visit(parts) {
                    for (const part of parts) {
                        const {type, raw, text: value, children, start: a} = part;
                        if (value === undefined) continue;
                        const left = children?.[0]?.start ?? a + (type === 'image' ? 2 :
                            type === 'code' ? raw.match(/^`+/)[0].length : 1);
                        const right = left + value.length;
                        marker(a, left);
                        marker(right, a + raw.length);
                        if (styles[type]) set(styles[type](part), left, right);
                        if (type === 'highlight') set(foreground('#15151a'), left, right);
                        if (children) visit(children);
                    }
                }
                visit(inline(line.slice(prefix.length), start + prefix.length));
            }
            start = end + (block.raw.startsWith('\r\n', end - base) ? 2 : 1);
        });
    }
    field.set_attributes(list);
}
