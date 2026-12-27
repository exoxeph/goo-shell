// SPDX-License-Identifier: GPL-3.0-or-later
export function readPositions(json) {
    try {
        const values = JSON.parse(json);
        if (values && typeof values === 'object' && !Array.isArray(values))
            return values;
    } catch {
        // A manual settings edit should never make the desktop unusable.
    }
    return {};
}

// `left`: room kept free at the screen's left edge, for the desktop pods.
export function position(saved, width, height, snap = false, left = 0) {
    const fit = (v, fallback, max, min = 0) => {
        const n = Number.isFinite(v) ? v : fallback;
        return Math.max(0, Math.min(Math.floor(max), Math.max(min, snap ? Math.round(n / 16) * 16 : n)));
    };
    return {x: fit(saved?.x, 40, width, left), y: fit(saved?.y, 60, height)};
}

// Preferred slots in the five-column Floating islands layout. Existing positions always win.
const slots = {clock: [1, 0], weather: [2, 0], today: [3, 0], calendar: [3, 1],
    system: [4, 1], music: [3, 2], sticky: [1, 2]};

const CELLS = {tiny: [70, 80], small: [90, 90], standard: [120, 106], large: [130, 138]};

/** The first `n` places of the desktop icons' grid: from a corner such as "bottom-right", down or up, then across. */
export function iconCells(width, height, n, size, corner) {
    const [w, h] = CELLS[size] ?? CELLS.standard;
    const columns = Math.max(1, Math.floor(width / (w + 8))), rows = Math.max(1, Math.floor(height / (h + 8)));
    const [cw, ch] = [width / columns, height / rows];
    return Array.from({length: Math.min(n, columns * rows)}, (_, i) => {
        const col = Math.floor(i / rows), row = i % rows;
        return {x: (corner.endsWith('right') ? columns - 1 - col : col) * cw,
            y: (corner.startsWith('bottom') ? rows - 1 - row : row) * ch, width: cw, height: ch};
    });
}

// `area.icons`: gives the desktop icons' rectangles. They are kept clear unless that leaves no room at all.
export function freeSpot(width, height, area, others, type) {
    const icons = area.icons?.() ?? [];
    return (icons.length && spot(width, height, area, others, type, icons)) ||
        spot(width, height, area, others, type, []) || {x: Math.max(16, area.left ?? 0), y: 16};
}

function spot(width, height, area, others, type, icons) {
    const start = area.left ?? 0;
    const fits = (x, y) => x >= start && y >= 0 && x + width <= area.width && y + height <= area.height &&
        others.every(r => x + width + 16 <= r.x || y + height + 16 <= r.y ||
            x >= r.x + r.width + 16 || y >= r.y + r.height + 16) &&
        icons.every(r => x + width <= r.x || y + height <= r.y || x >= r.x + r.width || y >= r.y + r.height);
    const first = Math.max(48, start);
    const columns = Math.max(1, Math.floor((area.width - 32 - first) / 224));
    const [col, row] = slots[type] ?? [-1, -1];
    const x = first + (col >= 3 ? columns - 5 + col : col) * 224;
    const y = 64 + row * 192;
    if (fits(x, y))
        return {x, y};
    for (const [dx, dy, left, top] of [[224, 192, first, 64], [16, 16, Math.max(16, start), 16]]) {
        for (let py = top; py + height <= area.height; py += dy) {
            for (let px = left; px + width <= area.width; px += dx) {
                if (fits(px, py))
                    return {x: px, y: py};
            }
        }
    }
    return null;
}

// Where to draw a card whose place is off this screen: kept inside it, and moved to a free spot if being pushed
// inside put it on top of another or of the desktop icons. A card that an earlier pushed one landed on moves over beside it. Cards you dragged
// over each other stay. The saved place is never changed, so a bigger screen gets your layout back.
// `others` are the cards already placed; `was` is where one was saved, if it was pushed.
const known = p => Number.isFinite(p?.x) && Number.isFinite(p?.y);
export const pushed = (coords, pos) => known(coords) && (coords.x !== pos.x || coords.y !== pos.y);

export function fitted(coords, pos, width, height, area, others, type) {
    const on = (p, r) => p.x < r.x + r.width && p.x + width > r.x && p.y < r.y + r.height && p.y + height > r.y;
    if (pushed(coords, pos))
        return [...others, ...area.icons?.() ?? []].some(r => on(pos, r)) ? freeSpot(width, height, area, others, type) : pos;
    const intruder = known(coords) && others.find(r => r.was && on(pos, r) && !on(pos, {...r, ...r.was}));
    if (!intruder)
        return pos;
    const beside = {x: intruder.x + intruder.width + 16, y: pos.y};
    return beside.x + width <= area.width && !others.some(r => on(beside, r)) ? beside
        : freeSpot(width, height, area, others, type);
}
