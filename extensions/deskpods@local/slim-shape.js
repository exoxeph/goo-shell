// The slim pods of a look (deskwidgets, looks/skins.js) in numbers: one rail at the edge with a row for each pod, and beside it the pod that
// is open. For the left edge; mirrored() is the other one. Free of GNOME, in logical pixels.
import {clamp} from './folds.js';

/** row, plus, more: how high a pod, the + and what is folded away are. gap: between the rail and an open pod. */
export const SHAPES = {
    stealth: {wide: 66, row: 58, plus: 32, more: 22, pad: 8, round: 18, body: 22, gap: 12},
    smoke: {wide: 66, row: 58, plus: 32, more: 22, pad: 8, round: 14, body: 16, gap: 12},
    terminal: {wide: 128, row: 34, plus: 28, more: 24, pad: 10, round: 7, body: 7, gap: 12},
};
export const BODY = [414, 286];
const MARGIN = 12;

/** How wide the window is that has all of it. */
export const across = ({wide, gap}) => wide + gap + BODY[0];

/** How many pods have a row; the same for every offset, so that scrolling never changes it. */
export function capacity({row, plus, more, pad}, height, count) {
    const free = height - 2 * (MARGIN + pad) - plus;
    const slots = Math.floor(free / row);
    return Math.min(count, Math.max(1, count > slots ? Math.floor((free - 2 * more) / row) : slots));
}

/** {y, h, rows}: the rail, and in it {i, y (its middle), h}; `more` pods are folded away above (ridge -1) or below (1), the last row is the +. */
export function layout(shape, height, count, offset) {
    const slots = capacity(shape, height, count), first = clamp(Math.round(offset), 0, count - slots), after = count - first - slots;
    const list = [...first ? [{i: first - 1, h: shape.more, more: first, ridge: -1}] : [],
        ...Array.from({length: slots}, (_, k) => ({i: first + k, h: shape.row})),
        ...after ? [{i: first + slots, h: shape.more, more: after, ridge: 1}] : [], {i: count, h: shape.plus}];
    const h = list.reduce((sum, r) => sum + r.h, 2 * shape.pad), y = Math.round((height - h) / 2);
    let at = y + shape.pad;
    return {y, h, rows: list.map(r => ({...r, w: shape.wide, y: (at += r.h) - r.h / 2}))};
}

/** Where the pod opens whose row is at `y`. */
export const beside = ({wide, gap}, height, y) => ({x: wide + gap, y: Math.round(clamp(y - BODY[1] / 2, MARGIN, Math.max(MARGIN, height - BODY[1] - MARGIN))), w: BODY[0], h: BODY[1]});

/** `rect` at the other edge of a window that is `width` wide. */
export const mirrored = (rect, width) => ({...rect, x: width - rect.x - rect.w});

/** The lines of pixels a rect with corners [upper left, upper right, lower right, lower left] covers, for the input region. */
export function covered({x, y, w, h}, corners) {
    const runs = [], cut = (r, from) => (from >= r ? 0 : Math.round(r - Math.sqrt(r * r - (r - from - 0.5) ** 2)));
    for (let j = 0; j < h; j++) {
        const [a, b] = j < h / 2 ? [corners[0], corners[1]] : [corners[3], corners[2]], from = Math.min(j, h - 1 - j);
        const run = {x: x + cut(a, from), width: w - cut(a, from) - cut(b, from)}, last = runs.at(-1);
        if (last?.x === run.x && last.width === run.width)
            last.height++;
        else
            runs.push({...run, y: y + j, height: 1});
    }
    return runs;
}
