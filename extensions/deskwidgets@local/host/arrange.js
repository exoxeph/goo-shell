// SPDX-License-Identifier: GPL-3.0-or-later
// Puts the widgets you have in order, once, when you ask for it: along the bottom, at a side, or under a big clock. Free of GNOME.
import {CELL, GAP} from './sizes.js';

export const PLANS = [['shelf', 'Shelf'], ['left', 'Left'], ['right', 'Right'], ['big', 'Big clock']];

const STEP = CELL + GAP, SIDE = 28, EDGE = 18;
// what comes first, from the corner; anything else after these
const ORDER = ['clock', 'sill', 'music', 'today', 'calendar', 'weather', 'github', 'projects', 'focus', 'wifi', 'box', 'updates', 'bowl', 'system', 'bed'];
const rank = ({type}) => ORDER.includes(type) ? ORDER.indexOf(type) : ORDER.length;
const cells = length => Math.ceil((length + GAP) / STEP);
const hits = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Each of `items` in the first place it fits in a grid at (x0, y0), going along the rows, or `down` the columns; nothing on `taken`. */
function pack(items, {x0, y0, cols, rows, down}, taken) {
    const placed = [];
    for (const {id, width, height} of items) {
        for (let n = 0; n < cols * rows; n++) {
            const [col, row] = down ? [Math.floor(n / rows), n % rows] : [n % cols, Math.floor(n / cols)];
            const at = {id, x: x0 + col * STEP, y: y0 + row * STEP, width, height};
            if (col + cells(width) > cols || row + cells(height) > rows || [...taken, ...placed].some(r => hits(at, r)))
                continue;
            placed.push(at);
            break;
        }
    }
    return placed;
}

// The grids a plan may take, the one it wants most first: it grows until all fit.
function* grids(plan, side, {width, height, left, right}) {
    const from = Math.max(SIDE, left), to = width - Math.max(SIDE, right);
    const most = Math.floor((to - from + GAP) / STEP), high = Math.floor((height - 2 * EDGE + GAP) / STEP);
    const across = cols => side === 'left' ? from : to - cols * STEP + GAP;
    if (plan === 'shelf' || plan === 'big') {
        for (let rows = Math.min(2, high); rows <= high; rows++) {
            for (let cols = 1; cols <= (plan === 'big' && rows < high ? Math.min(8, most) : most); cols++) {
                const wide = cols * STEP - GAP, middle = Math.min(Math.max((width - wide) / 2, from), to - wide);
                yield {x0: Math.round(plan === 'big' ? across(cols) : middle), y0: height - EDGE - rows * STEP + GAP, cols, rows, down: true};
            }
        }
    } else {
        for (let cols = Math.min(3, most); cols <= most; cols++) {
            for (let rows = 1; rows <= high; rows++)
                yield {x0: across(cols), y0: Math.round((height - rows * STEP + GAP) / 2), cols, rows, down: false};
        }
    }
}

/**
 * Places for `items` ({id, type, width, height}) in `area` ({width, height, left and right: what the pods take there, icons: rectangles to
 * keep clear}); `calm`: the quiet side of the wallpaper, where a big clock goes. {places: {id: {x, y}}, left: ids that found no room}.
 */
export function arrange(plan, items, area, calm) {
    const order = [...items].sort((a, b) => rank(a) - rank(b)), places = {}, taken = [...area.icons];
    // the side without the pods
    const side = plan === 'left' || plan === 'right' ? plan : area.right ? 'left' : 'right';
    const clock = plan === 'big' && order.find(({type}) => type === 'clock');
    if (clock) {
        const [from, to] = [Math.max(SIDE, area.left), area.width - Math.max(SIDE, area.right) - clock.width];
        const at = {x: Math.round(calm === 'left' ? from : calm === 'right' ? to : (area.width - clock.width) / 2), y: Math.round(area.height * 0.05), width: clock.width, height: clock.height};
        if (at.x >= from && at.x <= to && !taken.some(r => hits(at, r))) {
            taken.push(at);
            places[clock.id] = {x: at.x, y: at.y};
            order.splice(order.indexOf(clock), 1);
        }
    }
    let best = [];
    for (const grid of grids(plan, side, area)) {
        const placed = pack(order, grid, taken);
        if (placed.length > best.length)
            best = placed;
        if (best.length === order.length)
            break;
    }
    for (const {id, x, y} of best)
        places[id] = {x, y};
    return {places, left: items.filter(({id}) => !places[id]).map(({id}) => id)};
}

/** 'left', 'center' or 'right': the third of a picture ({pixels, width, height, rowstride, channels}) with the least going on in its upper half. */
export function calmest({pixels, width, height, rowstride, channels}) {
    const busy = [0, 0, 0];
    for (let y = 1; y < height / 2; y++) {
        for (let x = 1; x < width; x++) {
            const i = y * rowstride + x * channels;
            for (let c = 0; c < 3; c++)
                busy[Math.min(2, Math.floor(x * 3 / width))] += Math.abs(pixels[i + c] - pixels[i + c - channels]) + Math.abs(pixels[i + c] - pixels[i + c - rowstride]);
        }
    }
    return ['left', 'center', 'right'][busy.indexOf(Math.min(...busy))];
}
