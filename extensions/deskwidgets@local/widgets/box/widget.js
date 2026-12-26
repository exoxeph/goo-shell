// SPDX-License-Identifier: GPL-3.0-or-later
// A box something came in. The cat goes down in it: an ear, then two eyes.
import {furniture, oval, paint} from '../../host/furniture.js';

const CARD = [0.76, 0.59, 0.41, 1], DARK = [0.42, 0.31, 0.2, 1], SHADE = [0.62, 0.47, 0.32, 1], LINE = [0.3, 0.21, 0.13, 1];
const L = 32, R = 144, TOP = 48, FLOOR = 106;

const shape = (cr, points) => {
    cr.newPath();
    points.forEach(([x, y], i) => i ? cr.lineTo(x, y) : cr.moveTo(x, y));
    cr.closePath();
};

function back(cr) {
    oval(cr, 88, FLOOR + 2, 68, 7);
    paint(cr, [0, 0, 0, 0.28]);
    shape(cr, [[L + 12, TOP - 14], [R - 12, TOP - 14], [R, TOP], [R, TOP + 24], [L, TOP + 24], [L, TOP]]);
    paint(cr, DARK, LINE);
    // the flaps at the back and the sides
    shape(cr, [[L + 12, TOP - 14], [R - 12, TOP - 14], [R - 20, TOP - 30], [L + 20, TOP - 30]]);
    paint(cr, SHADE, LINE);
    shape(cr, [[L, TOP], [L + 12, TOP - 14], [L - 12, TOP - 8], [L - 24, TOP + 7]]);
    paint(cr, CARD, LINE);
    shape(cr, [[R, TOP], [R - 12, TOP - 14], [R + 12, TOP - 8], [R + 24, TOP + 7]]);
    paint(cr, CARD, LINE);
}

function front(cr) {
    shape(cr, [[L, TOP], [R, TOP], [R - 2, FLOOR], [L + 2, FLOOR]]);
    paint(cr, CARD, LINE);
    shape(cr, [[L, TOP], [R, TOP], [R + 5, TOP + 15], [L - 5, TOP + 15]]);
    paint(cr, SHADE, LINE);
    // a strip of tape and a paw somebody drew on it
    cr.rectangle(80, TOP + 16, 16, FLOOR - TOP - 17);
    paint(cr, [0.88, 0.76, 0.56, 0.75]);
    oval(cr, 120, 88, 5, 4);
    for (const [x, y] of [[113, 82], [118, 79], [123, 79], [127, 83]])
        oval(cr, x, y, 1.9, 2.3);
    paint(cr, LINE);
}

export const create = context => furniture(context, {high: 116, spot: [88, 94], back, front});
