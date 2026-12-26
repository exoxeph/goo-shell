// SPDX-License-Identifier: GPL-3.0-or-later
// A window with the sky of the hour in it, and a sill to sit on and look out.
import Cairo from 'cairo';
import {ink} from '../../dashboard/tone.js';
import {furniture, oval, paint, slab} from '../../host/furniture.js';

// hour: the sky at the top and at the bottom
const SKIES = [[0, [0.03, 0.04, 0.12], [0.09, 0.11, 0.24]], [5, [0.07, 0.09, 0.22], [0.24, 0.2, 0.36]], [6.5, [0.33, 0.42, 0.68], [0.98, 0.68, 0.5]],
    [8.5, [0.36, 0.62, 0.92], [0.74, 0.88, 0.98]], [16, [0.3, 0.58, 0.9], [0.72, 0.87, 0.97]], [18.2, [0.36, 0.33, 0.62], [0.98, 0.56, 0.36]],
    [20, [0.1, 0.11, 0.28], [0.3, 0.22, 0.42]], [22, [0.03, 0.04, 0.12], [0.09, 0.11, 0.24]], [24, [0.03, 0.04, 0.12], [0.09, 0.11, 0.24]]];
const L = 22, R = 154, TOP = 8, SILL = 112;

function sky(hour) {
    const i = SKIES.findIndex(([h]) => h > hour), [a, b] = [SKIES[i - 1], SKIES[i]], t = (hour - a[0]) / (b[0] - a[0]);
    return [1, 2].map(k => a[k].map((v, n) => v + (b[k][n] - v) * t));
}

function back(cr) {
    const now = new Date(), hour = now.getHours() + now.getMinutes() / 60, [high, low] = sky(hour);
    slab(cr, L, TOP, R - L, SILL - TOP, 10);
    cr.save();
    cr.clip();
    const fade = new Cairo.LinearGradient(0, TOP, 0, SILL);
    fade.addColorStopRGBA(0, ...high, 1);
    fade.addColorStopRGBA(1, ...low, 1);
    cr.setSource(fade);
    cr.paint();
    // the sun from six to seven, the moon the rest of the night, on the same path
    const day = hour > 6 && hour < 19, along = day ? (hour - 6) / 13 : ((hour + 5) % 24) / 11, x = L + 12 + along * (R - L - 24), y = 78 - Math.sin(along * Math.PI) * 48;
    if (!day) {
        for (const [sx, sy, r] of [[36, 24, 1], [58, 44, 0.8], [76, 20, 1.2], [104, 36, 0.8], [126, 22, 1], [142, 50, 0.9], [44, 66, 0.8], [118, 60, 1.1]]) {
            oval(cr, sx, sy, r, r);
            paint(cr, [1, 1, 1, 0.8]);
        }
    }
    oval(cr, x, y, 15, 15);
    paint(cr, day ? [1, 0.9, 0.6, 0.25] : [1, 1, 1, 0.08]);
    oval(cr, x, y, 9, 9);
    paint(cr, day ? [1, 0.93, 0.7, 1] : [0.93, 0.94, 0.98, 1]);
    // hills
    const dim = day ? 0.55 : 0.2;
    for (const [cx, cy, rx, ry, k] of [[50, 124, 62, 34, 0.9], [132, 126, 58, 30, 0.7]]) {
        oval(cr, cx, cy, rx, ry);
        paint(cr, [0.32 * dim * k * 1.6, 0.55 * dim * k * 1.6, 0.42 * dim * k * 1.6, 1]);
    }
    cr.restore();
    const wood = ink([0.86, 0.86, 0.9, 1]);
    cr.setSourceRGBA(...wood);
    cr.setLineWidth(6);
    slab(cr, L, TOP, R - L, SILL - TOP, 10);
    cr.stroke();
    cr.setLineWidth(3.5);
    cr.moveTo(88, TOP);
    cr.lineTo(88, SILL);
    cr.moveTo(L, 50);
    cr.lineTo(R, 50);
    cr.stroke();
    slab(cr, 8, SILL - 6, 160, 13, 5);
    paint(cr, wood, ink([0.55, 0.55, 0.62, 1]), 1.5);
}

export const create = context => furniture(context, {high: 122, spot: [88, SILL], back, often: 10});
