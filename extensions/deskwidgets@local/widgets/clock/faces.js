// SPDX-License-Identifier: GPL-3.0-or-later
// The clock in the looks. Each builds it once and gives the function that shows {hours, minutes, date, short, there, time}.
import {channels} from '../../looks/tokens.js';

export function stealth({kit, body, small, large}) {
    const box = kit.col(body, 'padding: 16px 18px;', {y_expand: true});
    const type = small ? {size: 88, line: 74} : large ? {size: 146, line: 134} : {size: 104, line: 96};
    const digits = kit[small ? 'col' : 'row'](box, small ? '' : `spacing: ${large ? 16 : 12}px;`);
    const [hours, minutes] = ['hi', 'accent'].map(color => kit.figure(digits, '', {...type, track: -0.065, color}));
    kit.spring(box);
    const foot = kit.row(box);
    const date = kit.text(foot, '', {size: small ? 14 : 16, weight: 600});
    let there;
    if (!small) {
        kit.spring(foot);
        there = kit.text(foot, '', {color: 'mid'});
    }
    return now => {
        hours.text = now.hours;
        minutes.text = now.minutes;
        date.text = small ? now.short : now.date;
        if (there)
            there.text = now.there ? `${now.there}  ${now.time}` : '';
    };
}

/** Thin figures straight on the wallpaper. */
export function smoke({kit, body, small, large}) {
    const box = kit.col(body, 'padding: 0 4px;', {y_expand: true});
    kit.spring(box);
    const size = small ? 70 : large ? 148 : 108;
    const time = kit.figure(box, '', {size, line: Math.round(size * 0.86), track: -0.065});
    const date = kit.text(box, '', {size: small ? 15 : 18, weight: 500, style: `padding: ${small ? 6 : 12}px 0 14px ${small ? 2 : 6}px;`});
    return now => {
        time.text = `${now.hours}:${now.minutes}`;
        date.text = small ? now.short : now.date;
    };
}
smoke.bare = true;

// three wide, five high
const DIGITS = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001', '111100111001111',
    '111100111101111', '111001001001001', '111101111101111', '111101111001111'];

/** Figures of blocks: hours and minutes beside each other, or under each other in the small one. */
export function terminal({kit, body, small}) {
    const {left, right} = kit.head(body, 'clock');
    const [cols, rows] = small ? [9, 11] : [19, 5], {hi, accent, up} = kit.colors;
    const places = small ? [[1, 0], [5, 0], [1, 6], [5, 6]] : [[1, 0], [5, 0], [11, 0], [15, 0]];
    let shown = '';
    const area = kit.draw(body, {x_expand: true, y_expand: true}, (cr, width, height) => {
        const pitch = Math.min((width - 28) / cols, (height - 28) / rows), side = pitch - 3;
        const [x, y] = [(width - pitch * cols + 3) / 2, (height - pitch * rows + 3) / 2], on = new Map();
        [...shown].forEach((digit, i) => [...DIGITS[digit]].forEach((bit, at) =>
            bit === '1' && on.set(`${places[i][0] + at % 3},${places[i][1] + Math.floor(at / 3)}`, i > 1 ? accent : hi)));
        if (!small)
            [1, 3].forEach(row => on.set(`9,${row}`, hi));
        for (let row = 0; row < rows; row++) {
            for (let col = 0; col < cols; col++) {
                cr.rectangle(x + col * pitch, y + row * pitch, side, side);
                cr.setSourceRGBA(...channels(on.get(`${col},${row}`) ?? up));
                cr.fill();
            }
        }
    });
    return now => {
        left.text = small ? '' : 'clock';
        left.visible = !small;
        right.text = small ? now.short : now.date;
        if (shown !== now.hours + now.minutes) {
            shown = now.hours + now.minutes;
            area.queue_repaint();
        }
    };
}
