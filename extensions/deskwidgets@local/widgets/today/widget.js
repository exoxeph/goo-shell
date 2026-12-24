// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
import Clutter from 'gi://Clutter';
import {parse, cards, complete, serialize} from '../../board/model.js';
import {today, fileAt} from '../../notes/store.js';
import {starter, text, action} from '../../host/starter.js';

export function create(context) {
    return starter(context, ({dashboard, body, clear, empty, small, large, preview, end, watch, after}) => {
        const folder = fileAt(dashboard.root, 'boards/index.md').get_parent();
        function draw() {
            clear();
            const tasks = [];
            if (!folder.query_exists(null))
                return empty('No boards yet');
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
                            if (card.text.includes('@{' + today() + '}'))
                                tasks.push({card, board, doc, original});
                        }
                    }
                }
            } finally {
                files.close(null);
            }
            const done = task => /x/i.test(task.card.status);
            const open = tasks.filter(t => !done(t));
            if (small) {
                text(body, open.length + ' / ' + tasks.length, 'dw-figure');
                text(body, 'Cards left');
                return;
            }
            if (!tasks.length)
                return empty('No cards due today');
            for (const task of [...open, ...tasks.filter(done)].slice(0, large ? 7 : 3)) {
                const {card, board, doc, original} = task;
                const title = card.text.replace(/@\{[^}]+\}|<!--.*?-->/g, '').trim();
                const button = action(body, (done(task) ? '✓   ' : '○   ') + title, () => {
                    if (preview || doc.conflict || doc.dirty || doc.text !== original || !doc.check())
                        return draw();
                    complete(card, !done(task), today());
                    if (!doc.edit(serialize(board), 0))
                        empty('Board changed · reopen to retry');
                    else
                        draw();
                });
                button.get_child().x_align = Clutter.ActorAlign.START;
                button.reactive = !preview;
            }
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
        function midnight() {
            draw();
            const now = new Date();
            after(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now, midnight);
        }
        midnight();
    });
}
