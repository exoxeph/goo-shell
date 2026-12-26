// The light theme's one rule: a colour's brightness turned over, its hue kept. Black goo becomes white, pale text dark, red stays red.
// Numbers and text only, no GNOME in here.

const grey = ([r, g, b]) => 0.299 * r + 0.587 * g + 0.114 * b;
const INK = 0.34;       // how bright a strong colour may be to be read on white

/** [r, g, b], each 0 to 1. */
export function flip(colour) {
    const light = grey(colour), high = Math.max(...colour), strong = high ? 1 - Math.min(...colour) / high : 0;
    // plain turning makes a bright yellow nearly black: a strong colour stays as bright as can still be read
    const wanted = 1 - light + strong * Math.max(0, INK - (1 - light));
    const moved = colour.map(v => v - light);
    const fits = moved.map(v => v > 0 ? (1 - wanted) / v : v < 0 ? wanted / -v : 1);
    const share = Math.min(1, ...fits);
    return moved.map(v => Math.max(0, Math.min(1, wanted + v * share)));
}

const NAMES = {white: '#ffffff', black: '#000000'};
const byte = v => Math.round(v * 255);
const parts = hex => (hex.length < 6 ? [...hex].map(c => c + c) : hex.match(/../g)).map(v => parseInt(v, 16) / 255);
const COLOUR = /url\([^)]*\)|#([0-9a-f]{6}|[0-9a-f]{3})(?![\w-])|rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(,[^)]*)?\)|(?<![\w-])(white|black)(?![\w-])/gi;

function turned(text) {
    return text.replace(COLOUR, (all, hex, r, g, b, alpha, name) => {
        if (r !== undefined)
            return `${alpha ? 'rgba' : 'rgb'}(${flip([r, g, b].map(v => v / 255)).map(byte).join(', ')}${alpha ? `, ${alpha.slice(1).trim()}` : ''})`;
        const from = hex ?? NAMES[name?.toLowerCase()]?.slice(1);
        return from ? `#${flip(parts(from)).map(v => byte(v).toString(16).padStart(2, '0')).join('')}` : all;
    });
}

/** The colours in a value or in declarations, turned over. What casts a shadow or glows still does. */
export function flipped(text) {
    return text.split(/((?:box|text)-shadow\s*:[^;]*)/).map((part, i) => i % 2 && !part.includes('inset') ? part : turned(part)).join('');
}

/** A stylesheet for the light theme. A rule after the comment "both tones" stays as it is, and so do those of the top bar, which is
 *  turned over as a whole. */
export function flippedSheet(css) {
    let keep = false;
    return css.replace(/\/\*[\s\S]*?\*\/|[^{}/]*\{[^}]*\}/g, piece => {
        if (piece.startsWith('/*')) {
            keep ||= piece.includes('both tones');
            return piece;
        }
        const at = piece.indexOf('{'), names = piece.slice(0, at);
        const rule = keep || names.trim().startsWith('#panel') ? piece : names + flipped(piece.slice(at));
        keep = false;
        return rule;
    });
}
