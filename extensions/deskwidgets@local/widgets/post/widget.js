// SPDX-License-Identifier: GPL-3.0-or-later
// A scratching post, so that it leaves the widgets alone.
import {ink} from '../../dashboard/tone.js';
import {furniture, oval, paint, slab} from '../../host/furniture.js';

const X = 112, TOP = 16, FLOOR = 108;

function back(cr, {color: [r, g, b]}) {
    oval(cr, 90, FLOOR + 4, 66, 9);
    paint(cr, [0, 0, 0, 0.28]);
    oval(cr, 90, FLOOR, 62, 10);
    paint(cr, ink([0.2, 0.2, 0.24, 1]), ink([0.42, 0.42, 0.48, 1]));
    slab(cr, X - 11, TOP, 22, FLOOR - TOP, 5);
    paint(cr, [0.8, 0.67, 0.47, 1], [0.38, 0.29, 0.18, 1]);
    // rope, wound round it; frayed where the paws go
    cr.setLineWidth(1.4);
    cr.setSourceRGBA(0.55, 0.42, 0.26, 1);
    for (let y = TOP + 9; y < FLOOR - 3; y += 5) {
        cr.moveTo(X - 10, y);
        cr.curveTo(X - 4, y + 3, X + 4, y + 3, X + 10, y);
    }
    cr.stroke();
    cr.setLineWidth(1);
    for (const [x, y, d] of [[-11, 46, -4], [-11, 53, -5], [-11, 57, -3], [-10, 64, -5]]) {
        cr.moveTo(X + x, y);
        cr.lineTo(X + x + d, y + 4);
    }
    cr.stroke();
    slab(cr, X - 19, TOP - 8, 38, 11, 5.5);
    paint(cr, [r, g, b, 1], [r * 0.5, g * 0.5, b * 0.5, 1]);
    cr.setLineWidth(1.2);
    cr.setSourceRGBA(...ink([0.7, 0.7, 0.75, 1]));
    cr.moveTo(X + 16, TOP + 3);
    cr.lineTo(X + 18, TOP + 26);
    cr.stroke();
    oval(cr, X + 18, TOP + 31, 5.5, 5.5);
    paint(cr, [r, g, b, 1], [r * 0.5, g * 0.5, b * 0.5, 1], 1.5);
}

export const create = context => furniture(context, {high: 122, spot: [76, FLOOR + 1], back});
