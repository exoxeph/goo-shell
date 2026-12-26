// SPDX-License-Identifier: GPL-3.0-or-later
// A bowl that is never empty. The cat comes by at its hours; nobody has to fill it.
import {ink} from '../../dashboard/tone.js';
import {furniture, oval, paint, slab} from '../../host/furniture.js';

const X = 122, Y = 88;

function back(cr) {
    slab(cr, 18, 92, 142, 16, 8);
    paint(cr, ink([0.2, 0.2, 0.24, 1]), ink([0.42, 0.42, 0.48, 1]));
    oval(cr, X, Y, 26, 7.5);
    paint(cr, ink([0.12, 0.12, 0.14, 1]));
    for (const [x, y] of [[-14, 0], [-7, -3], [0, -4.5], [8, -3], [14, 0], [-10, 2], [-2, 0.5], [5, 1], [11, 2.5]]) {
        oval(cr, X + x, Y + y, 4.2, 3.2);
        paint(cr, [0.72, 0.48, 0.27, 1], [0.45, 0.28, 0.14, 1], 1);
    }
}

function front(cr, {color: [r, g, b]}) {
    cr.newPath();
    cr.moveTo(X - 27, Y);
    cr.curveTo(X - 18, Y + 9, X + 18, Y + 9, X + 27, Y);
    cr.curveTo(X + 27, Y + 9, X + 32, Y + 15, X + 32, Y + 17);
    cr.curveTo(X + 20, Y + 21, X - 20, Y + 21, X - 32, Y + 17);
    cr.curveTo(X - 32, Y + 15, X - 27, Y + 9, X - 27, Y);
    cr.closePath();
    paint(cr, [r, g, b, 1], [r * 0.5, g * 0.5, b * 0.5, 1]);
    // a fish on it
    oval(cr, X - 2, Y + 13, 7, 3);
    paint(cr, [1, 1, 1, 0.85]);
    cr.moveTo(X + 4, Y + 13);
    cr.lineTo(X + 10, Y + 10);
    cr.lineTo(X + 10, Y + 16);
    cr.closePath();
    paint(cr, [1, 1, 1, 0.85]);
}

export const create = context => furniture(context, {high: 112, spot: [82, 101], back, front});
