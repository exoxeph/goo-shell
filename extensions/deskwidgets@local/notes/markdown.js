// SPDX-License-Identifier: GPL-3.0-or-later
// Raw slices own their line endings. Only raw participates in saving.
export const serialize = blocks => blocks.map(b => b.raw).join('');

export function replaceBlock(blocks, index, raw) {
    if (!Number.isInteger(index) || index < 0 || index >= blocks.length)
        throw RangeError('Unknown block');
    // A pasted fence or a removed newline can change neighbouring boundaries.
    return parse(serialize(blocks.with(index, {raw})));
}

const fence = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const item = /^([ \t]*)([-+*]|\d+[.)])[ \t]+(?:\[([ xX])\](?:[ \t]+|$))?/;
const separator = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;

function classify(line, next) {
    if (!line.trim()) return {type: 'blank'};
    const open = line.match(fence);
    if (open) return {type: 'code', fence: open[1], info: open[2].trim()};
    const heading = line.match(/^ {0,3}(#{1,6})(?:\s+|$)/);
    if (heading) return {type: 'heading', level: heading[1].length};
    if (/^ {0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line)) return {type: 'divider'};
    const list = line.match(item);
    if (list) return {type: 'item', indent: list[1], marker: list[2],
        checked: list[3] === undefined ? null : list[3] !== ' '};
    if (/^ {0,3}>/.test(line)) {
        const box = line.match(/^ {0,3}>\s*\[!([\w-]+)\]/);
        return box ? {type: 'callout', kind: box[1]} : {type: 'quote'};
    }
    if (line.includes('|') && next?.includes('|') && separator.test(next))
        return {type: 'table'};
    return {type: 'paragraph'};
}

export function parse(source) {
    const lines = source.match(/[^\r\n]*(?:\r\n?|\n)|[^\r\n]+$/g) ?? [];
    const body = lines.map(s => s.replace(/[\r\n]+$/, ''));
    const at = i => classify(body[i], body[i + 1]);
    const blocks = [];
    for (let i = 0; i < lines.length;) {
        const start = i;
        const block = at(i++);
        if (block.type === 'code') {
            const close = new RegExp('^ {0,3}' + block.fence[0] + '{' + block.fence.length + ',}[ \\t]*$');
            while (i < lines.length && !close.test(body[i])) i++;
            block.closed = i < lines.length;
            if (block.closed) i++;
        } else if (block.type === 'table') {
            i++;
            while (i < lines.length && body[i].includes('|') && at(i).type === 'paragraph') i++;
        } else if (['paragraph', 'quote', 'callout', 'blank'].includes(block.type)) {
            const continuation = block.type === 'callout' ? 'quote' : block.type;
            while (i < lines.length && at(i).type === continuation) i++;
        }
        block.raw = lines.slice(start, i).join('');
        blocks.push(block);
    }
    return blocks;
}

const styles = {'**': 'bold', '__': 'bold', '*': 'italic', '_': 'italic', '~~': 'strike', '==': 'highlight'};
// Scan one prose line. Offsets use JS slice units. Code and escaped punctuation stay opaque.
const token = /\\.|(`+)(.+?)\1(?!`)|<span style="color:(#[\da-fA-F]{6})">(.+?)<\/span>|(!?)\[([^\]]*)\]\(([^)]+)\)|<!-- done: .*? -->|@@?\{[^}]+\}|(\*\*|__|~~|==|\*|_)(?=\S)(.+?)(?<!\s)\8|<mark style="background-color:(#[\da-fA-F]{6})">(.+?)<\/mark>/g;

export function inline(line, offset = 0, depth = 0) {
    const parts = [];
    let from = 0;
    function add(type, raw, extra = {}) {
        parts.push({type, raw, start: offset + from, ...extra});
        from += raw.length;
    }
    for (const match of line.matchAll(token)) {
        const [raw, ticks, code, color, coloured, image, label, url, mark, styled, shade, highlighted] = match;
        if (match.index > from) add('text', line.slice(from, match.index));
        if (ticks) add('code', raw, {text: code});
        else if (url) add(image ? 'image' : 'link', raw, {text: label, url});
        else if (color || mark || shade) {
            const text = coloured ?? styled ?? highlighted;
            const start = offset + from + (mark?.length ?? raw.indexOf('>') + 1);
            const children = depth < 12 ? inline(text, start, depth + 1) : [];
            add(color ? 'color' : shade ? 'highlight' : styles[mark], raw, {text, children, ...(shade && {shade}), ...(color && {color})});
        } else if (raw.startsWith('<!--')) add('done', raw);
        else if (raw.startsWith('@')) add(raw.startsWith('@@') ? 'time' : 'date', raw);
        else add('escape', raw, {text: raw.slice(1)});
    }
    if (from < line.length) add('text', line.slice(from));
    return parts;
}
