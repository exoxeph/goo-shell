// SPDX-License-Identifier: GPL-3.0-or-later
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {starter, text} from '../../host/starter.js';

function month(now) {
    const year = now.getFullYear(), m = now.getMonth();
    const cells = Array((new Date(year, m, 1).getDay() + 6) % 7).fill('  ');
    for (let n = 1; n <= new Date(year, m + 1, 0).getDate(); n++)
        cells.push(String(n).padStart(2));
    const lines = ['Mo Tu We Th Fr Sa Su'];
    while (cells.length)
        lines.push(cells.splice(0, 7).join(' '));
    return lines.join('\n');
}

export function create(context) {
    const card = starter(context, ctx => {
        const {body, clear, small, large, watch, after, face} = ctx;
        const source = Main.panel.statusArea.dateMenu?._eventSource;
        function draw() {
            clear();
            const now = new Date();
            const when = event => event.date <= from && event.end >= until ? 'All day' :
                event.date.toLocaleTimeString(undefined, {hour: '2-digit', minute: '2-digit'});
            const from = new Date(now.getFullYear(), now.getMonth(), now.getDate());
            const until = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
            const events = small ? [] : source?.getEvents?.(from, until) ?? [];
            if (face)
                return face(ctx, {now, events: events.map(event => [when(event), event.summary])});
            if (small) {
                text(body, String(now.getDate()), 'dw-figure');
                text(body, now.toLocaleDateString(undefined, {weekday: 'long'}));
                return;
            }
            text(body, now.toLocaleDateString(undefined, {weekday: 'long', day: 'numeric', month: 'long'}), 'dw-strong');
            if (large)
                text(body, month(now), 'dw-month');
            if (!events.length)
                text(body, source?.isLoading ? 'Loading events…' : 'No events today');
            for (const event of events.slice(0, large ? 3 : 2))
                text(body, when(event) + '    ' + event.summary);
        }
        if (source && !small)
            watch(source, 'changed', draw);
        function refresh() {
            draw();
            const now = new Date();
            after(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now, refresh);
        }
        refresh();
    });
    // above today's column
    return {...card, lean: () => ((new Date().getDay() + 6) % 7 + 0.5) / 7};
}
