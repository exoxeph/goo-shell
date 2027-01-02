// SPDX-License-Identifier: GPL-3.0-or-later
// What is due, in the looks: where the list goes, a line of it, and how many are left.
import St from 'gi://St';
import Clutter from 'gi://Clutter';

export function stealth({kit, body, small, preview}, view) {
    const box = kit.col(body, 'padding: 16px 18px 12px;', {y_expand: true});
    const {right} = kit.head(box, 'Today', '', {style: 'margin-bottom: 7px;'}), blocks = kit.skin === 'terminal';
    view.style_class = 'dw-scroll vfade';
    box.add_child(view);
    const {accent, onAccent, low} = kit.colors;
    return {
        left: n => (right.text = n ? `${n} left` : 'All done'),
        none: (list, says) => kit.text(list, says, {color: 'mid'}),
        task(list, {title, late, when, done, toggle}) {
            const line = kit.row(null, 'spacing: 12px;', {x_expand: true, y_align: Clutter.ActorAlign.CENTER});
            if (blocks) {
                kit.text(line, done ? '[x]' : '[ ]', {color: done ? 'accent' : 'mid'});
            } else {
                const tick = new St.Bin({style: `width: 17px; height: 17px; border-radius: 6px; border: 1.5px solid ${done ? accent : low};${done ? ` background-color: ${accent};` : ''}`,
                    y_align: Clutter.ActorAlign.CENTER});
                if (done)
                    tick.set_child(new St.Icon({icon_name: 'object-select-symbolic', icon_size: 13, style: `color: ${onAccent};`}));
                line.add_child(tick);
            }
            kit.text(line, title, {x_expand: true, color: done ? 'low' : 'hi', style: done ? 'text-decoration: line-through;' : ''});
            if (late && !small)
                kit.text(line, when, {size: 12, color: 'bad'});
            const button = new St.Button({child: line, x_expand: true, can_focus: !preview, reactive: !preview, style_class: 'sk-line',
                accessible_name: `${done ? 'Reopen' : 'Complete'} ${title}`});
            button.connect('clicked', toggle);
            list.add_child(button);
        },
    };
}

export {stealth as smoke, stealth as terminal};
