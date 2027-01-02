// SPDX-License-Identifier: GPL-3.0-or-later
// The forecast in the looks.
import Clutter from 'gi://Clutter';

const {CENTER} = Clutter.ActorAlign;

export function stealth({kit, body, small, large}, data) {
    const top = kit.row(body, 'padding: 16px 20px 0;');
    const now = kit.col(top, 'spacing: 8px;', {x_expand: true});
    kit.figure(now, data.temp, {size: large ? 62 : 50, line: large ? 54 : 44, track: -0.05});
    kit.text(now, small ? data.condition : `${data.condition}, ${data.feels.toLowerCase()}`, {color: 'mid'});
    if (large)
        kit.text(now, [data.place, `high ${data.range.replace(' / ', ', low ')}`].filter(Boolean).join('  '), {color: 'low'});
    kit.icon(top, data.symbol, large ? 58 : small ? 34 : 42, 'accent', {y_align: Clutter.ActorAlign.START});
    kit.spring(body);
    const flat = small || !data.hours.length, temps = data.line;
    kit.spark(body, large ? 84 : small ? 56 : 58, flat)([temps, Math.min(...temps) - 3, Math.max(...temps) + 1]);
    if (flat)
        return;
    const hours = kit.row(body, 'padding: 8px 14px 13px;');
    for (const {time, temp, symbol, humidity} of [{time: 'now', temp: data.temp, symbol: data.symbol}, ...data.hours]) {
        const one = kit.col(hours, large ? 'spacing: 5px;' : '', {x_expand: true});
        const center = {x_align: CENTER, size: 12};
        kit.text(one, temp, {...center, size: large ? 15 : 13, weight: 600});
        if (large)
            kit.icon(one, symbol, 18, 'mid', {x_align: CENTER});
        kit.text(one, time, {...center, color: 'low'});
        if (large)
            kit.text(one, humidity ?? '', {...center, color: 'low'});
    }
}

export const smoke = stealth;

export function terminal({kit, body, small, large}, data) {
    kit.head(body, 'weather', small ? data.temp : `${data.condition.toLowerCase()} ${data.temp}`);
    const box = kit.col(body, `padding: ${large ? 20 : 14}px 18px 12px;`, {y_expand: true}), degrees = value => parseFloat(value) || 0;
    const rows = [{time: 'now', temp: data.temp}, ...data.hours].slice(0, large ? 5 : 6), all = rows.map(({temp}) => degrees(temp));
    const [least, most] = [Math.min(...all) - 3, Math.max(...all) + 1];
    for (const {time, temp, humidity} of rows) {
        const line = kit.row(box, 'spacing: 12px;', {y_expand: true});
        kit.text(line, time.replace(/:00$/, ''), {color: 'low', style: 'min-width: 28px;'});
        kit.text(line, temp, {style: 'min-width: 28px;'});
        kit.meter(line)((degrees(temp) - least) / (most - least));
        if (large)
            kit.text(line, humidity ?? '', {color: 'low', style: 'min-width: 36px; text-align: right;'});
    }
    if (!large)
        return;
    const more = [data.feels, `high ${data.range.replace(' / ', ', low ')}`, data.place].filter(Boolean);
    kit.text(box, more.join(', ').toLowerCase(), {color: 'mid', style: 'padding-top: 8px;'});
}
