// SPDX-License-Identifier: GPL-3.0-or-later
// Text colour kept inside plain Markdown as <span style="color:#rrggbb">…</span>, which
// Obsidian also renders. The editor shows the text without tags; `ink` holds one colour
// (or null) per character. No gi:// imports, so node can test it.
const tag = /<span style="color:(#[0-9a-f]{6})">|<\/span>/g;
// list, checkbox, quote and heading markers stay outside the tags so Markdown still reads them
const marker = /^\s*(?:(?:[-*+]|\d+\.)\s+(?:\[[ xX]\]\s+)?|#{1,6}\s+|>\s+)?/;

export function parse(markdown) {
    let text = '';
    const ink = [];
    let color = null, from = 0;
    const take = to => {
        for (const ch of markdown.slice(from, to)) {
            text += ch;
            ink.push(ch === '\n' ? null : color);
        }
    };
    for (const m of markdown.matchAll(tag)) {
        take(m.index);
        color = m[1] ?? null;
        from = m.index + m[0].length;
    }
    take(markdown.length);
    return {text, ink};
}

/** Runs of one colour, as [start, end, colour] in characters. */
export function runs(ink) {
    const found = [];
    for (let i = 0; i < ink.length; i++) {
        if (!ink[i]) continue;
        const last = found.at(-1);
        if (last && last[1] === i && last[2] === ink[i]) last[1]++;
        else found.push([i, i + 1, ink[i]]);
    }
    return found;
}

export function serialize(text, ink) {
    let at = 0;
    return text.split('\n').map(line => {
        const chars = Array.from(line);
        const colours = ink.slice(at, at + chars.length);
        at += chars.length + 1;
        for (let i = 0; i < Array.from(line.match(marker)[0]).length; i++) colours[i] = null;
        let out = '', from = 0;
        for (const [start, end, color] of runs(colours)) {
            out += chars.slice(from, start).join('') +
                '<span style="color:' + color + '">' + chars.slice(start, end).join('') + '</span>';
            from = end;
        }
        return out + chars.slice(from).join('');
    }).join('\n');
}

/** Colours after the text changed: what was typed or pasted gets the pen. `caret` settles repeated letters. */
export function retype(before, ink, after, pen, caret = -1) {
    const a = Array.from(before), b = Array.from(after);
    const shortest = Math.min(a.length, b.length);
    let head = 0, tail = 0;
    const limit = caret < 0 ? shortest : Math.min(shortest, caret);
    while (head < limit && a[head] === b[head]) head++;
    while (tail < shortest - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
    const added = b.slice(head, b.length - tail).map(ch => ch === '\n' ? null : pen);
    return [...ink.slice(0, head), ...added, ...ink.slice(a.length - tail)];
}
