// Shared by the note wall, sticky and block reader. Keep one record per source line.
import {parse, inline} from './markdown.js';

const escape = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const tags = {bold: 'b', italic: 'i', strike: 's', code: 'tt', link: 'u'};
export const yellow = '#f5dc75';
/** `tint` turns the colours for the theme that is on. */
export function prose(text, links = [], tint = color => color) {
    let plain = '', markup = '';
    function visit(parts) {
        for (const part of parts) {
            const {type, raw, color, children, url} = part;
            if (type === 'done') continue;
            if (url) links.push(part);
            let tag = tags[type];
            if (color) tag = 'span foreground="' + tint(color) + '"';
            if (type === 'highlight') tag = 'span foreground="#15151a" background="' + (part.shade ?? yellow) + '"';
            if (tag) markup += '<' + tag + '>';
            if (children?.length) visit(children);
            else {
                const value = part.text ?? raw;
                plain += value;
                markup += escape(value);
            }
            if (tag) markup += '</' + tag.split(' ')[0] + '>';
        }
    }
    visit(inline(text));
    return {plain, markup};
}

export const rows = raw => raw.replace(/(?:\r\n?|\n)$/, '').split(/\r\n?|\n/);
export const cells = line => line.trim().replace(/^\||\|$/g, '').split('|').map(s => s.trim());
export const lead = /^\s*(?:(?:[-+*]|\d+[.)])\s+(?:\[[ xX]\]\s*)?|#{1,6}(?:\s+|$)|>\s*(?:\[![\w-]+\]\s*)?)/;
export function lines(markdown) {
    const result = [];
    for (const block of parse(markdown)) {
        const list = rows(block.raw);
        list.forEach((line, i) => {
            if (block.type === 'code') {
                const plain = !i || (block.closed && i === list.length - 1) ? '' : line;
                result.push({plain, markup: escape(plain), code: true});
                return;
            }
            if (block.type === 'divider') line = '';
            if (block.type === 'table') line = i === 1 ? '' : cells(line).join('   ');
            const record = prose(line.replace(lead, ''));
            if (block.checked != null) record.markup = (block.checked ? '☑ ' : '☐ ') + record.markup;
            result.push(record);
        });
    }
    if (!markdown || markdown.endsWith('\n')) result.push({plain: '', markup: ''});
    return result;
}

export function continuation(line) {
    const m = line.match(/^([ \t]*)([-+*]|\d+[.)])\s+(\[[ xX]\]\s*)?(.*)$/);
    if (!m) return null;
    if (!m[4]) return '';
    return m[1] + m[2].replace(/^\d+/, n => String(Number(n) + 1)) + ' ' + (m[3] ? '[ ] ' : '');
}

// Simple line lexer for fenced examples. Return offsets for the editable view too.
export function tokens(line, language) {
    const python = /^(py|python|sh|bash|ruby|rb|yaml|yml)$/i.test(language);
    const words = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`[^`]*`|\/\/.*|#.*|\b\d+(?:\.\d+)?\b|\b(?:const|let|var|function|class|def|async|await|for|while|if|else|try|catch|throw|return|import|export|from|in|of|new|true|false|null|None|True|False|print|echo|fi|then|do|done|fn|pub|use|int|void)\b/g;
    const found = [];
    for (const m of line.matchAll(words)) {
        const s = m[0];
        if (s.startsWith('#') && !python) continue;
        const color = /^[#/]/.test(s) ? '#8893a5' : /^["'`]/.test(s) ? '#90dfbd'
            : /^\d/.test(s) ? '#ffc780' : '#bbabff';
        found.push({start: m.index, end: m.index + s.length, color});
    }
    return found;
}

/** `tint` as above. */
export function codeMarkup(line, language, tint = color => color) {
    let out = '', at = 0;
    for (const {start, end, color} of tokens(line, language)) {
        out += escape(line.slice(at, start)) + '<span foreground="' + tint(color) + '">' + escape(line.slice(start, end)) + '</span>';
        at = end;
    }
    return out + escape(line.slice(at));
}

// Map a rendered character boundary back into editable Markdown. The caller
// removes pen tags first because block entries represent those as attributes.
export function sourcePosition(line, position) {
    const prefix = line.match(lead)?.[0] ?? '';
    const stops = [];
    function visit(parts) {
        for (const part of parts) {
            if (part.type === 'done') continue;
            if (part.children?.length) {
                visit(part.children);
                continue;
            }
            const value = part.text ?? part.raw;
            let i = part.start + part.raw.indexOf(value);
            for (const ch of value) {
                stops.push(i);
                i += ch.length;
            }
        }
    }
    visit(inline(line.slice(prefix.length), prefix.length));
    return Array.from(line.slice(0, stops[position] ?? line.length)).length;
}
