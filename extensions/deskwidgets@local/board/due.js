// SPDX-License-Identifier: GPL-3.0-or-later
// Due date and time buttons for the card editor. They rewrite the tokens on the
// card's first line, so the text stays the only place the date lives.
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import {add, box, button, label} from '../dashboard/ui.js';
import {dueOf, setDue, dayOf, shiftDay, validTime} from '../agents/model.js';

export function dueControls(input) {
    const current = () => dueOf(input.get_text().split('\n')[0]);
    function set(date, time) {
        const [first, ...rest] = input.get_text().split('\n');
        const titled = setDue(first, null).trim();
        const next = setDue(first, date, time);
        // with no title yet, leave room in front of the date to type one
        input.set_text([titled || !next ? next : ' ' + next, ...rest].join('\n'));
        if (!titled)
            input.clutter_text.set_cursor_position(0);
    }
    const pick = date => set(date, current()?.time);
    const step = days => pick(shiftDay(current()?.date ?? dayOf(), days));
    const at = time => set(current()?.date ?? dayOf(), time);
    const nudge = minutes => {
        const [h, m] = (current()?.time ?? '09:00').split(':').map(Number);
        const total = (h * 60 + m + minutes + 1440) % 1440;
        at(String(Math.floor(total / 60)).padStart(2, '0') + ':' + String(total % 60).padStart(2, '0'));
    };
    const time = new St.Entry({style_class: 'db-editor db-time', hint_text: 'HH:MM', can_focus: true});
    let loading = false;
    time.clutter_text.connect('text-changed', () => {
        const value = time.get_text().trim().padStart(5, '0');
        if (!loading && validTime(value) && value !== current()?.time) at(value);
    });
    // show what the card says, without fighting someone who is typing a time
    function sync() {
        if (time.clutter_text.has_key_focus()) return;
        loading = true;
        time.set_text(current()?.time ?? '');
        loading = false;
    }
    const id = input.clutter_text.connect('text-changed', sync);
    time.connect('destroy', () => { if (input.clutter_text) input.clutter_text.disconnect(id); });
    sync();
    const tomorrow = () => shiftDay(dayOf(), 1);
    const root = box(true, 'db-due', {name: 'dashboard-due-controls'});
    add(root,
        add(box(), label('DUE', 'db-heading'), button('Today', () => pick(dayOf())),
            button('Tomorrow', () => pick(tomorrow())), button('Next week', () => pick(shiftDay(dayOf(), 7))),
            button('−1 day', () => step(-1)), button('+1 day', () => step(1)),
            button('No date', () => set(null))),
        add(box(), label('TIME', 'db-heading'), time, button('−30 m', () => nudge(-30)),
            button('+30 m', () => nudge(30)), button('No time', () => set(current()?.date, null))));
    for (const row of root.get_children()) row.y_align = Clutter.ActorAlign.CENTER;
    return root;
}
