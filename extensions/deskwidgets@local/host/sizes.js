// SPDX-License-Identifier: GPL-3.0-or-later
// How big a card is in a look (looks/skins.js): cells of 96 with 12 between, so that cards of any size line up. Original's
// widths are in catalog.js, its cards are as high as what is in them. Free of GNOME.
export const GAP = 12, CELL = 96;
const span = n => n * (CELL + GAP) - GAP;

// [columns, rows] for small, medium and large
const TALL = [[2, 2], [3, 2], [4, 3]], FLAT = [[2, 1], [3, 1], [4, 2]];
const CELLS = {clock: TALL, weather: TALL, music: TALL, today: TALL, sticky: TALL, calendar: [[2, 2], [3, 3], [4, 4]],
    system: FLAT, wifi: FLAT, updates: FLAT, github: [[2, 2], [3, 2], [4, 2]], projects: [[2, 2], [3, 2], [4, 2]], focus: [[2, 1], [2, 2], [3, 2]],
    bed: [[2, 1]], box: [[2, 1]], bowl: [[2, 1]], post: [[2, 1]], sill: [[2, 2]], yarn: [[2, 1], [3, 1]]};

/** {width, height} of a card; without a height for what has no face in the looks, which is as high as what is in it. */
export function sizeOf(type, size) {
    const at = ['small', 'medium', 'large'].indexOf(size), cells = CELLS[type]?.[at];
    return cells ? {width: span(cells[0]), height: span(cells[1])} : {width: span(at + 2)};
}
