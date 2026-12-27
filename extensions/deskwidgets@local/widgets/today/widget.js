// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import St from 'gi://St';
import {parse, cards, complete, serialize} from '../../board/model.js';
import {cleanTitle, dueOf, dueAt, dueState, dueLabel, dueTokens, dayOf} from '../../agents/model.js';
import {today, fileAt} from '../../notes/store.js';
import {scroll} from '../../dashboard/ui.js';
import {VERTICAL} from '../../box.js';
import {starter, row, text} from '../../host/starter.js';

const done = ({card, column}) => /x/i.test(card.status) || column === 'Done';

function state(task) {
    if (done(task)) return ['Done', '✓'];
    if (task.card.status === '!' || task.column === 'Blocked') return ['Blocked', '⛔'];
    if (task.card.status === '/' || task.column.startsWith('Doing')) return ['In progress', '◐'];
    // any other column (Todo, Review…) already says where it stands
    return [null, '○'];
}

export function create(context) {
    return starter(context, ({dashboard, body, small, large, preview, end, watch, after}) => {
        const folder = fileAt(dashboard.root, 'boards/index.md').get_parent();
        const list = new St.BoxLayout({...VERTICAL, style_class: 'dw-list', x_expand: true});
        const view = scroll(list);
        // a fixed height: a long list scrolls instead of stretching the card
        view.style = 'height: ' + (large ? 236 : 76) + 'px;';
        body.add_child(view);
        let timer = 0;

        function collect() {
            const tasks = [];
            if (!folder.query_exists(null))
                return null;
            const files = folder.enumerate_children('standard::name,standard::type', Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null);
            try {
                for (let file; (file = files.next_file(null));) {
                    const name = file.get_name();
                    if (!name.endsWith('.md') || file.get_file_type() !== Gio.FileType.REGULAR)
                        continue;
                    const doc = dashboard.document('boards/' + name);
                    const original = doc.text;
                    const board = parse(original);
                    for (const column of board.columns) {
                        if (column.name === 'Archive')
                            continue;
                        for (const card of cards(column)) {
                            const due = dueOf(card.text);
                            if (due)
                                tasks.push({card, board, doc, original, due, column: column.name, name: name.slice(0, -3)});
                        }
                    }
                }
            } finally {
                files.close(null);
            }
            return tasks.sort((a, b) => dueAt(a.due) - dueAt(b.due));
        }

        function item(task) {
            const {card, board, doc, original, due, column, name} = task;
            const [word, mark] = state(task);
            const line = row(list, false, 'dw-task');
            const box = new St.Button({label: mark, can_focus: !preview, style_class: 'dw-check',
                accessible_name: (done(task) ? 'Reopen ' : 'Complete ') + cleanTitle(card), y_align: Clutter.ActorAlign.START});
            box.reactive = !preview;
            box.connect('clicked', () => {
                if (preview || doc.conflict || doc.dirty || doc.text !== original || !doc.check())
                    return draw();
                complete(card, !done(task), today());
                if (!doc.edit(serialize(board), 0))
                    text(list, 'Board changed · try again');
                else
                    draw();
            });
            line.add_child(box);
            const info = row(line, true, 'dw-task-info');
            info.x_expand = true;
            const title = cleanTitle(card).replace(dueTokens, '').replace(/(?:^|\s)#[\p{L}\p{N}_-]+/gu, '').trim();
            const late = !done(task) && dueState(due) === 'overdue';
            const when = dueLabel(due);
            const where = name + ' › ' + column;
            const tone = 'dw-task-meta' + (late ? ' dw-late' : '');
            const extra = word && word !== column ? word : null;
            // a small card is too narrow for one line: when, then where (the mark shows the state)
            const meta = small ? [[when, tone], [where, 'dw-task-meta']]
                : [[[when, where, extra].filter(Boolean).join(' · '), tone]];
            for (const [value, style] of [[title || 'Untitled', 'dw-task-title'], ...meta]) {
                const label = text(info, value, style);
                label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
            }
        }

        function draw() {
            const top = view.vadjustment.value;
            list.destroy_all_children();
            const tasks = collect();
            const now = new Date();
            const day = dayOf(now);
            const groups = [['OVERDUE', []], ['TODAY', []], ['UPCOMING', []]];
            for (const task of tasks ?? []) {
                if (!done(task) && dueState(task.due, now) === 'overdue')
                    groups[0][1].push(task);
                else if (task.due.date === day)
                    groups[1][1].push(task);
                else if (!done(task) && task.due.date > day)
                    groups[2][1].push(task);
            }
            groups[1][1].sort((a, b) => done(a) - done(b));
            for (const [title, group] of groups) {
                if (!group.length)
                    continue;
                if (!small)
                    text(list, title + ' · ' + group.length, 'dw-group' + (title === 'OVERDUE' ? ' dw-late' : ''));
                group.forEach(item);
            }
            if (!list.get_n_children())
                text(list, tasks ? 'Nothing due' : 'No boards yet');
            view.vadjustment.value = top;

            // one timer: the next card falling due, or midnight
            const next = Math.min(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1),
                ...(tasks ?? []).map(t => +dueAt(t.due)).filter(t => t > now));
            const mine = ++timer;
            after(next - now + 50, () => mine === timer && draw());
        }
        let pending = false;
        const monitor = (folder.query_exists(null) ? folder : folder.get_parent()).monitor_directory(0, null);
        end(() => monitor.cancel());
        watch(monitor, 'changed', () => {
            if (pending)
                return;
            pending = true;
            after(180, () => { pending = false; draw(); });
        });
        draw();
    });
}
