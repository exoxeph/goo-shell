// SPDX-License-Identifier: GPL-3.0-or-later
import GLib from 'gi://GLib';
import {starter, row, text} from '../../host/starter.js';

export function create(context) {
    return starter(context, ({body, settings, small, large, after}) => {
        const zone = GLib.TimeZone.new_identifier(settings.zone.trim() || 'UTC');
        const strip = row(body);
        const here = row(strip, true);
        here.x_expand = true;
        const time = text(here, '', 'dw-figure');
        const date = text(here, '');
        let remote, day;
        if (!small) {
            const there = row(strip, true);
            text(there, zone ? zone.get_identifier().split('/').pop().replaceAll('_', ' ') : 'Invalid zone');
            remote = text(there, '', 'dw-strong');
            if (large)
                day = text(body, '');
        }
        function tick() {
            const now = GLib.DateTime.new_now_local();
            time.text = now.format('%H:%M');
            date.text = now.format('%a, %e %b');
            if (remote && zone) {
                const other = now.to_timezone(zone);
                remote.text = other.format('%H:%M');
                if (day)
                    day.text = other.format('%A, %e %B  ·  %Z');
            }
            after(60000 - Date.now() % 60000, tick);
        }
        tick();
    });
}
