// SPDX-License-Identifier: GPL-3.0-or-later
// The month in the looks; the small one has today and its week.
import Clutter from 'gi://Clutter';

const {CENTER} = Clutter.ActorAlign;
const DAYS = 'MTWTFSS';

export function stealth({kit, body, small, large}, {now, events}) {
    const box = kit.col(body, 'padding: 16px 16px 12px;', {y_expand: true});
    const month = now.toLocaleDateString(undefined, {month: 'long'}), date = now.getDate(), weekday = (now.getDay() + 6) % 7;
    const cell = (line, value, look = {}) => kit.text(line, value, {size: 13, x_expand: true, x_align: CENTER, ...look});
    const today = {color: kit.colors.onAccent, weight: 700, style: `background-color: ${kit.colors.accent}; border-radius: ${kit.skin === 'terminal' ? 2 : 10}px; width: 30px; padding: ${kit.skin === 'terminal' ? 2 : 5}px 0; text-align: center;`};
    const week = (style, cells) => {
        const line = kit.row(box, style, {y_expand: !small});
        line.layout_manager.homogeneous = true;
        cells.forEach(([value, look]) => cell(line, value, look));
    };
    kit.head(box, kit.skin === 'terminal' && !small ? 'calendar' : month, small ? '' : kit.skin === 'terminal' ? month.toLowerCase() : String(now.getFullYear()),
        {style: 'padding: 0 4px 6px;', color: 'low'});
    if (small) {
        const day = kit.row(box, 'padding: 0 4px;');
        kit.figure(day, String(date), {size: 62, line: 58, track: -0.05, color: 'accent'});
        kit.text(box, now.toLocaleDateString(undefined, {weekday: 'long'}), {color: 'mid', style: 'padding: 6px 4px 0;'});
        kit.spring(box);
        week('', [...DAYS].map((_, i) => [String(new Date(now.getFullYear(), now.getMonth(), date - weekday + i).getDate()),
            {size: 12, ...i === weekday ? {weight: 700, color: 'accent'} : {color: i > 4 ? 'low' : 'mid'}}]));
        return;
    }
    week('', [...DAYS].map(day => [day, {color: 'low'}]));
    const first = (new Date(now.getFullYear(), now.getMonth(), 1).getDay() + 6) % 7, days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    for (let at = -first; at < days; at += 7) {
        week('', Array.from({length: 7}, (_, i) => [at + i, i]).map(([n, i]) => n < 0 || n >= days ? ['', {}]
            : [String(n + 1), n + 1 === date ? today : {color: i > 4 ? 'low' : 'hi'}]));
    }
    if (!large)
        return;
    const list = kit.col(box, 'padding: 10px 4px 2px; spacing: 5px;');
    for (const [when, what] of events.slice(0, 2)) {
        const line = kit.row(list, 'spacing: 10px;');
        kit.text(line, when, {color: 'accent', weight: 600});
        kit.text(line, what, {x_expand: true});
    }
    if (!events.length)
        kit.text(list, 'No events today', {color: 'mid'});
}

export {stealth as smoke, stealth as terminal};
