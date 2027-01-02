// SPDX-License-Identifier: GPL-3.0-or-later
import GLib from 'gi://GLib';
import {starter, row, text} from '../../host/starter.js';

export function create(context) {
    return starter(context, ctx => {
        const {body, settings, small, large, after, face} = ctx;
        const zone = GLib.TimeZone.new_identifier(settings.zone.trim() || 'UTC');
        const name = zone ? zone.get_identifier().split('/').pop().replaceAll('_', ' ') : 'Invalid zone';
        if (face) {
            const show = face(ctx);
            const tick = () => {
                const now = GLib.DateTime.new_now_local();
                show({hours: now.format('%H'), minutes: now.format('%M'), date: now.format('%A, %e %B'), short: now.format('%a, %e %b'),
                    there: name, time: zone ? now.to_timezone(zone).format('%H:%M') : ''});
                after(60000 - Date.now() % 60000, tick);
            };
            return tick();
        }
        const strip = row(body);
        const here = row(strip, true);
        here.x_expand = true;
        const time = text(here, '', 'dw-figure');
        const date = text(here, '');
        let remote, day;
        if (!small) {
            const there = row(strip, true);
            text(there, name);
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
