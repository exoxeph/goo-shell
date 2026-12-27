// SPDX-License-Identifier: GPL-3.0-or-later
// A round bed with a cushion in the wallpaper's colour. It gives under the cat, and one can see where it lay.
import {ink} from '../../dashboard/tone.js';
import {furniture, oval, paint} from '../../host/furniture.js';

const X = 88, Y = 52;
const shell = () => ink([0.2, 0.2, 0.24, 1]), edge = () => ink([0.42, 0.42, 0.48, 1]);

function back(cr, {color: [r, g, b], sat, used}) {
    oval(cr, X, 82, 72, 9);
    paint(cr, [0, 0, 0, 0.28]);
    oval(cr, X, Y, 76, 31);
    paint(cr, shell(), edge());
    oval(cr, X, Y + 1, 60, 20);
    paint(cr, [r * 0.62, g * 0.62, b * 0.62, 1]);
    const sunk = sat ? 5 : used ? 2 : 0;
    oval(cr, X, Y + 3 + sunk * 0.6, 58, 18 - sunk * 0.5);
    paint(cr, [r, g, b, 1]);
    oval(cr, X, Y - 3, 40, 6);
    paint(cr, [1, 1, 1, 0.13]);
    if (sunk) {
        oval(cr, X, Y + 5 + sunk * 0.4, 33, 9);
        paint(cr, [r * 0.8, g * 0.8, b * 0.8, 1]);
    }
}

// the near half of the rim, thick and soft
function front(cr) {
    cr.newPath();
    oval(cr, X, Y + 1, 76, 33, 0, Math.PI);
    cr.curveTo(X - 76, Y - 9, X - 60, Y - 9, X - 58, Y + 4);
    cr.curveTo(X - 46, Y + 23, X + 46, Y + 23, X + 58, Y + 4);
    cr.curveTo(X + 60, Y - 9, X + 76, Y - 9, X + 76, Y + 1);
    cr.closePath();
    paint(cr, shell(), edge());
    cr.setLineWidth(1.5);
    cr.setSourceRGBA(...edge());
    for (const [x, tilt] of [[-44, -5], [-15, -1.5], [15, 1.5], [44, 5]]) {
        cr.moveTo(X + x, Y + 21 - Math.abs(x) * 0.12);
        cr.lineTo(X + x + tilt, Y + 28 - Math.abs(x) * 0.12);
    }
    cr.stroke();
}

export const create = context => furniture(context, {high: 94, spot: [X, Y + 13], back, front});
