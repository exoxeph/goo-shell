// SPDX-License-Identifier: GPL-3.0-or-later
// The computer's readings in the looks. Built once; gives the function that shows them.
import Clutter from 'gi://Clutter';

const {CENTER} = Clutter.ActorAlign;
const MORE = [['ram', 'Memory used'], ['temperature', 'Core'], ['battery', 'Battery']];

/** `shows`: [key, label, function that draws a share], `more`: [key, label]. */
const telling = (shows, more) => data => {
    for (const [key, label, draw, unit = ''] of shows) {
        const share = parseFloat(data[key]), says = Number.isFinite(share) ? `${share}${unit}` : '—';
        if (label.text !== says)
            label.text = says;
        draw((share || 0) / 100);
    }
    for (const [key, label] of more) {
        if (label.text !== data[key])
            label.text = data[key];
    }
};

function rest(kit, box) {
    return MORE.map(([key, name]) => {
        const row = kit.row(box, 'padding-top: 7px;');
        kit.text(row, name, {color: 'mid', x_expand: true});
        return [key, kit.text(row, '', {weight: 600})];
    });
}

export function stealth({kit, body, small, large}) {
    const box = kit.col(body, `padding: ${small ? '14px 16px' : '16px 18px'};`, {y_expand: true});
    const line = kit.row(box, `spacing: ${small ? 12 : 18}px;`, {y_expand: !large, y_align: CENTER});
    line.layout_manager.homogeneous = true;
    const shows = [['cpu', small ? 'CPU' : 'Processor'], ['percent', small ? 'RAM' : 'Memory'], ['disk', 'Disk']].map(([key, name]) => {
        const col = kit.col(line, '', {x_expand: true});
        const value = kit.row(col);
        const number = kit.text(value, '', {size: small ? 19 : 24, weight: 600});
        kit.text(value, '%', {size: 13, color: 'low', style: 'padding-top: 3px;'});
        kit.text(col, name, {size: 12, color: 'mid', style: `padding-bottom: ${small ? 5 : 7}px;`});
        return [key, number, kit.meter(col)];
    });
    if (large)
        kit.spring(box);
    return telling(shows, large ? rest(kit, box) : []);
}

export function smoke({kit, body, small, large}) {
    const box = kit.col(body, `padding: ${small ? '0 14px' : large ? '18px 22px 16px' : '0 24px'};`, {y_expand: true});
    const line = kit.row(box, '', {y_expand: true, y_align: CENTER}), side = small ? 50 : 62;
    const shows = [['cpu', 'CPU'], ['percent', 'RAM'], ['disk', 'Disk']].map(([key, name], i) => {
        if (i)
            kit.spring(line);
        const around = kit.stack(line, {x_expand: false, y_expand: false}), draw = kit.ring(around, side, small ? 4 : 5);
        const inside = kit.col(around, '', {x_expand: true, y_expand: true, x_align: CENTER, y_align: CENTER});
        const label = kit.text(inside, '', {size: small ? 13 : 16, weight: 500, x_align: CENTER});
        kit.text(inside, name, {size: small ? 9 : 10, color: 'mid', x_align: CENTER});
        return [key, label, draw];
    });
    return telling(shows, large ? rest(kit, box) : []);
}

export function terminal({kit, body, small, large}) {
    kit.head(body, 'system');
    const box = kit.col(body, `padding: ${large ? 18 : 11}px 16px ${large ? 14 : 8}px;`, {y_expand: true});
    const shows = [['cpu', 'cpu'], ['percent', 'mem'], ['disk', 'disk']].map(([key, name]) => {
        const line = kit.row(box, 'spacing: 10px;', {y_expand: true});
        kit.text(line, name, {style: 'min-width: 34px;', size: small ? 13 : 14});
        const draw = kit.meter(line);
        return [key, kit.text(line, '', {style: 'min-width: 34px; text-align: right;', size: small ? 13 : 14}), draw, '%'];
    });
    return telling(shows, large ? rest(kit, box) : []);
}
