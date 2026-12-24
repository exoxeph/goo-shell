import St from 'gi://St';
import GLib from 'gi://GLib';
import {add, box, button, label, wrap} from '../dashboard/ui.js';
import {assignee, assign, working, valid, dueOf, setDue, dayOf, shiftDay} from '../agents/model.js';
import {template} from './model.js';

export function settings(view) {
    const {host, name, model} = view;
    const entry = (hint_text, text = '') => new St.Entry({hint_text, text, can_focus: true, style_class: 'db-editor'});
    const title = entry('Board name');
    const aliases = entry('Short names, separated by commas',host.directory.find(b => b.name === name)?.aliases.join(', ') || '');
    const status = label('');
    return add(box(true), label('NEW BOARD'), title, button('New board', () => {
        const value = title.get_text().trim();
        if (!valid(value) || host.directory.some(b => b.name.toLowerCase() === value.toLowerCase())) {
            status.text = 'Choose a unique name without spaces or slashes';
            return;
        }
        const doc = host.document('boards/' + value + '.md');
        if (doc.file.query_exists(null) || !doc.edit(template, 0)) return;
        host.directory.push({name: value, aliases: []});
        view.select(value);
    }), status, label(name + '  ·  ALIASES'), aliases, button('Save board settings', () => {
        const names = aliases.get_text().split(',').map(s => s.trim()).filter(Boolean);
        if (!names.every(valid)) {
            status.text = 'Check aliases';
            return;
        }
        if (model.prefix[0] !== '---') model.prefix.unshift('---','kanban-plugin: board','---');
        model.prefix = model.prefix.filter(s => !/^aliases:/.test(s));
        model.prefix.splice(1, 0, 'aliases: [' + names.join(', ') + ']');
        host.directory = [...host.directory.filter(b => b.name !== name), {name, aliases: names}];
        view.save();
    }));
}

export function badge(name, stale = false) {
    const kind = /^claude(?: code)?$/i.test(name) ? 'claude' : /^codex$/i.test(name) ? 'codex' : 'other';
    const icon = kind === 'claude' ? 'C' : kind === 'codex' ? 'X' : Array.from(name)[0].toUpperCase();
    return label(icon, 'db-chip db-' + (stale ? 'stale' : kind));
}

export function controls(view, tile, card) {
    const current = () => working(card, view.host.testTime ?? Date.now());
    const active = current();
    const name = active?.agent ?? assignee(card);
    if (name) {
        const icon = badge(name, active?.stale);
        const row = add(box(false, 'db-compact-row'), icon, label(name, active?.stale ? 'db-stale-text' : 'db-label'));
        add(tile, row);
        if (active) {
            const elapsed = wrap('', 'db-label');
            add(tile, elapsed);
            const tick = () => {
                const status = current();
                if (!status) return GLib.SOURCE_CONTINUE;
                elapsed.text = status.stale ? 'last update ' + status.age + ' min ago' : 'since ' + status.elapsed + ' min';
                if (status.stale) {
                    icon.style_class = 'db-chip db-stale';
                    row.get_last_child().style_class = elapsed.style_class = 'db-stale-text';
                } else if (icon.mapped) {
                    icon.ease({opacity: 150, duration: 800, autoReverse: true, repeatCount: 1});
                }
                return GLib.SOURCE_CONTINUE;
            };
            tick();
            if (view.host.opened && !active.stale)
                view.ticks.push(GLib.timeout_add_seconds(GLib.PRIORITY_LOW, 3, tick));
            else if (view.host.opened)
                view.ticks.push(GLib.timeout_add_seconds(GLib.PRIORITY_LOW, 60, tick));
        }
    }
    if (name || card.details.some(s => s.startsWith('  > ')))
        add(tile, button('Details', () => view.details(card), 'db-detail-link'));
    if (view.menu === card) {
        add(tile, label('DUE'));
        const due = dueOf(card.text);
        const today = dayOf();
        for (const [title, date] of [['Today', today], ['Tomorrow', shiftDay(today, 1)],
            ['Next week', shiftDay(today, 7)], ['No date', null]]) {
            add(tile, button(title, () => {
                card.text = setDue(card.text, date, date && due?.time);
                view.save();
            }));
        }
        add(tile, label('ASSIGN TO'));
        for (const person of ['Claude Code','Codex','Me'])
            add(tile, button(person, () => {
                assign(card, person === 'Me' ? null : person);
                view.save();
            }));
    }
}
