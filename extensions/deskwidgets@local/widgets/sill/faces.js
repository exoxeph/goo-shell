// SPDX-License-Identifier: GPL-3.0-or-later
// The window in the looks, with the sky of the hour in it. What a face is: host/dressed.js.
import Cairo from 'cairo';
import {trace} from '../../host/path.js';
import {channels} from '../../looks/tokens.js';

// hour: the sky at the top and at the bottom
const SKIES = [[0, '#0b0e1c', '#1a1f38'], [5, '#151a33', '#3f3a5c'], [6.5, '#49587f', '#d99a7c'], [8.5, '#5c84ab', '#a9c3d2'], [16, '#527aa2', '#a5bfcf'],
    [17.6, '#565177', '#d98a68'], [19, '#1f2140', '#54406a'], [21, '#0b0e1c', '#1a1f38'], [24, '#0b0e1c', '#1a1f38']];
const STARS = [[36, 34, 1.1], [58, 62, 0.8], [84, 28, 1.2], [118, 48, 0.9], [140, 30, 1], [168, 66, 1], [46, 92, 0.8], [150, 96, 1.1], [100, 82, 0.8]];
const DAY = '#ffe3a8', NIGHT = '#e9ecf4';

const css = (color, share = 1) => `rgb(${color.map(v => Math.round(v * share * 255))})`;

/** {top, low: colours of the sky; day, x, y: the sun or the moon}. */
function outside() {
    const now = new Date(), hour = now.getHours() + now.getMinutes() / 60, i = SKIES.findIndex(([h]) => h > hour), [a, b] = [SKIES[i - 1], SKIES[i]];
    const t = (hour - a[0]) / (b[0] - a[0]), [top, low] = [1, 2].map(k => channels(a[k]).slice(0, 3).map((v, n) => v + (channels(b[k])[n] - v) * t));
    const day = hour > 6.6 && hour < 17.3, along = day ? (hour - 6.6) / 10.7 : ((hour + 6.7) % 24) / 13.3;
    return {top, low, day, x: 34 + along * 136, y: 112 - Math.sin(along * Math.PI) * 72};
}

function view(pen, clip) {
    const {cr} = pen, {top, low, day, x, y} = outside();
    cr.save();
    pen.fill(clip, css(low));
    clipTo(pen, clip);
    const fade = new Cairo.LinearGradient(0, 0, 0, 204);
    fade.addColorStopRGBA(0, ...top, 1);
    fade.addColorStopRGBA(1, ...low, 1);
    cr.setSource(fade);
    cr.paint();
    if (!day)
        STARS.forEach(([sx, sy, r]) => pen.oval(sx, sy, r, r, '#ffffff', 0.75));
    pen.oval(x, y, 19, 19, day ? '#ffe9b8' : '#ffffff', 0.12);
    pen.oval(x, y, 11, 11, day ? DAY : NIGHT);
    pen.fill('M0 158C30 128 62 132 92 150C122 168 160 128 204 146V204H0Z', css(low, 0.42));
    pen.fill('M0 176C40 152 90 168 120 166C150 164 180 156 204 168V204H0Z', css(low, 0.24));
    cr.restore();
}

function clipTo({cr}, path) {
    trace(cr, path);
    cr.clip();
}

export const stealth = {
    at: [102, 180],
    back(pen) {
        view(pen, 'M23 9H181A14 14 0 0 1 195 23V173A5 5 0 0 1 190 178H14A5 5 0 0 1 9 173V23A14 14 0 0 1 23 9Z');
        pen.fill('M99 8H105V180H99ZM8 74H196V80H8Z', 'body');
    },
};

export const smoke = {
    bare: true, at: [102, 190],
    back(pen) {
        const arch = 'M26 190V80A76 76 0 0 1 102 4A76 76 0 0 1 178 80V190';
        view(pen, `${arch}Z`);
        pen.line(arch, 'rim', 1.4);
        pen.line('M102 4V190M26 92H178', 'thin', 1.4);
        pen.line('M12 190.5H192', 'rim', 1.4);
    },
};

export const terminal = {
    name: 'window', at: [102, 180],
    back(pen) {
        const {cr} = pen, {top, low, day, ...sun} = outside(), snap = (v, from) => from + Math.round((v - from) / 8) * 8, x = snap(sun.x, 17), y = snap(sun.y, 21);
        for (let j = 0; j < 20; j++) {
            for (let i = 0; i < 22; i++) {
                const [left, up] = [14 + i * 8, 18 + j * 8], hill = 13.5 + Math.sin(i / 3.2) * 1.6 + Math.sin(i / 7 + 1) * 1.5;
                const share = Math.min(1, (j + (i * 7 + j * 3) % 5 * 0.5) / 16);
                const color = j > hill ? low.map(v => v * (j > hill + 3 ? 0.2 : 0.34)) : Math.hypot(left + 3 - x, up + 3 - y) < 17 ? channels(day ? DAY : NIGHT)
                    : !day && [13, 57, 85, 122, 170, 214, 236, 261].includes(j * 22 + i) ? [0.78, 0.8, 0.86] : top.map((v, n) => v + (low[n] - v) * share);
                cr.rectangle(left, up, 6.8, 6.8);
                cr.setSourceRGBA(...color.slice(0, 3), 1);
                cr.fill();
            }
        }
        pen.blocks(['g'.repeat(24)], 6, 181);
    },
};
