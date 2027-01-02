// SPDX-License-Identifier: GPL-3.0-or-later
// What is only on this laptop, in the looks: a line for each project, or how many there are.
import {addLine} from './line.js';

export function stealth({kit, body, small, large}, act) {
    const blocks = kit.skin === 'terminal';
    const look = {
        name: (parent, name, {waits}) => kit.text(parent, name, {color: waits ? 'hi' : 'mid', weight: waits ? 500 : 400}),
        branch: (parent, branch) => kit.text(parent, branch, {size: 12, color: 'low'}),
        says: (parent, says, {waits, error}) => kit.text(parent, says, {size: blocks ? 12 : 13, color: error ? 'low' : waits ? 'accent' : 'low'}),
        tool: (parent, icon, title, run) => kit.button(parent, icon, title, run, {size: 15, side: 26}),
    };
    return ({safe, count, title, right, lines: [first, ...rest]}) => {
        const box = kit.col(body, 'padding: 16px 18px 12px;', {y_expand: true});
        if (small) {
            kit.head(box, safe ? 'Backed up' : 'Only here', '', {style: 'padding-bottom: 8px;'});
            if (safe)
                kit.icon(box, 'object-select-symbolic', 54, 'accent', {x_align: 1, x_expand: true});
            else
                kit.figure(box, String(count), {size: 64, line: 58, track: -0.03});
            box.add_child(kit.col(null, '', {y_expand: true}));
            kit.text(box, safe ? right : first.name, {weight: 500});
            kit.text(box, safe ? 'nothing is only here' : first.says, {size: 13, color: 'mid'});
            return;
        }
        const {right: label} = kit.head(box, title, right, {style: 'padding-bottom: 9px;', ...!safe && {color: 'accent', weight: 600}});
        const list = kit.col(box, 'spacing: 2px;', {y_expand: true});
        for (const line of [first, ...rest].filter(Boolean))
            addLine(list, line, {look, act, roomy: large, preview: act.preview, hint: says => (label.text = says ?? right)});
    };
}

export {stealth as smoke, stealth as terminal};
