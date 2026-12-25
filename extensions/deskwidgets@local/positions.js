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

export function position(saved, width, height, snap = false) {
    const fit = (v, fallback, max) => {
        const n = Number.isFinite(v) ? v : fallback;
        return Math.max(0, Math.min(Math.floor(max), snap ? Math.round(n / 16) * 16 : n));
    };
    return {x: fit(saved?.x, 40, width), y: fit(saved?.y, 60, height)};
}

// Preferred slots in the five-column Floating islands layout. Existing positions always win.
const slots = {clock: [1, 0], weather: [2, 0], today: [3, 0], calendar: [3, 1],
    system: [4, 1], music: [3, 2], sticky: [1, 2]};

export function freeSpot(width, height, area, others, type) {
    const fits = (x, y) => x >= 0 && y >= 0 && x + width <= area.width && y + height <= area.height &&
        others.every(r => x + width + 16 <= r.x || y + height + 16 <= r.y ||
            x >= r.x + r.width + 16 || y >= r.y + r.height + 16);
    const columns = Math.max(1, Math.floor((area.width - 80) / 224));
    const [col, row] = slots[type] ?? [-1, -1];
    const x = 48 + (col >= 3 ? columns - 5 + col : col) * 224;
    const y = 64 + row * 192;
    if (fits(x, y))
        return {x, y};
    for (const [dx, dy, left, top] of [[224, 192, 48, 64], [16, 16, 16, 16]]) {
        for (let py = top; py + height <= area.height; py += dy) {
            for (let px = left; px + width <= area.width; px += dx) {
                if (fits(px, py))
                    return {x: px, y: py};
            }
        }
    }
    return {x: 16, y: 16};
}

// Where to draw a card whose place is off this screen: kept inside it, and moved to a free spot if being pushed
// inside put it on top of another. Cards you dragged over each other stay. The saved place is never changed, so a
// bigger screen gets your layout back.
export function fitted(coords, pos, width, height, area, others, type) {
    const pushed = Number.isFinite(coords?.x) && Number.isFinite(coords?.y) && (coords.x !== pos.x || coords.y !== pos.y);
    const covers = r => pos.x < r.x + r.width && pos.x + width > r.x && pos.y < r.y + r.height && pos.y + height > r.y;
    return pushed && others.some(covers) ? freeSpot(width, height, area, others, type) : pos;
}
