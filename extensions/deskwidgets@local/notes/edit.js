// Translate the visible caret back into the block list after a structural edit.
import {parse, serialize} from './markdown.js';
import * as Ink from './ink.js';

export const length = s => Array.from(s).length;
export const ending = raw => raw.match(/(?:\r\n?|\n)$/)?.[0] ?? '';

export function locate(blocks, index, before) {
    const lines = before.split('\n');
    let target = serialize(blocks.slice(0, index)).split('\n').length + lines.length - 2;
    const next = parse(serialize(blocks));
    for (const [i, block] of next.entries()) {
        const rows = block.raw.split('\n');
        const count = rows.length - (ending(block.raw) ? 1 : 0);
        if (target < count) {
            const prefix = target ? rows.slice(0, target).join('\n') + '\n' : '';
            const visible = block.type === 'code' ? prefix : Ink.parse(prefix).text;
            return [i, length(visible + lines.at(-1))];
        }
        target -= count;
    }
    return [next.length, 0];
}

export function splice(text, ink, from, to, left, right = '', wrap = false) {
    const chars = Array.from(text);
    const mid = wrap ? chars.slice(from, to).join('') : '';
    const next = chars.slice(0, from).join('') + left + mid + right + chars.slice(to).join('');
    const colours = [...ink.slice(0, from), ...Array(length(left)).fill(null),
        ...(wrap ? ink.slice(from, to) : []), ...Array(length(right)).fill(null), ...ink.slice(to)];
    return [next, colours, from + length(left + mid) + (mid ? length(right) : 0)];
}

// Remove only the separator before this block. The previous slice can itself
// contain multiple lines, including a run of blank lines.
export function joinPrevious(blocks, index) {
    const prev = blocks[index - 1];
    const eol = ending(prev.raw);
    if (!eol) return null;
    const left = prev.raw.slice(0, -eol.length);
    const joined = blocks.with(index - 1, {raw: left + blocks[index].raw});
    joined.splice(index, 1);
    const before = prev.type === 'code' ? left : Ink.parse(left).text;
    return {text: serialize(joined), position: locate(joined, index - 1, before)};
}
