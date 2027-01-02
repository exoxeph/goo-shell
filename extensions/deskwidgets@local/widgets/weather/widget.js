// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import {weatherFeed} from './forecast.js';
import {starter, row, text} from '../../host/starter.js';

// what the weather is to a cat, by the icon for it
const FEELS = [[/storm/, 'storm'], [/snow/, 'snow'], [/showers/, 'rain'], [/clear-symbolic|few-clouds-symbolic/, 'sun']];

// the last forecast, for the card that comes with the next wallpaper: it shows this until its own is there
let last = null;
const FRESH = 30 * 60e6;

export function create(context) {
    let current;
    const known = last && GLib.get_monotonic_time() - last.at < FRESH ? last : null;
    let cached = known?.data;
    let place = known?.place ?? '';
    let message = 'Loading forecast…';
    const feed = weatherFeed({
        city: {set text(value) {
            place = value;
            if (current)
                current.city.text = value;
        }},
        status: {set text(value) {
            cached = null;
            message = value;
            current?.empty(value);
        }},
        paint(data) {
            cached = data;
            last = {data, place, at: GLib.get_monotonic_time()};
            current?.paint(data);
        },
    });
    const card = starter(context, ctx => {
        const {body, header, clear, end, empty, small, large, guard, face} = ctx;
        const named = context.settings['show-place'] && !small, city = face ? {text: place} : text(header, place, 'dw-location');
        if (!face) {
            city.visible = named;
            city.x_align = Clutter.ActorAlign.END;
            end(() => city.destroy());
        }
        function paint(data) {
            clear();
            if (face)
                return face(ctx, {...data, place: named ? city.text : ''});
            const line = row(body);
            text(line, data.temp, 'dw-figure').x_expand = true;
            if (!small)
                text(line, 'High ' + data.range.replace(' / ', '\nLow '));
            text(body, small ? data.condition : data.condition + ' · ' + data.feels);
            if (large) {
                const hours = row(body);
                for (const h of data.hours) {
                    const col = row(hours, true);
                    col.x_expand = true;
                    text(col, h.time);
                    col.add_child(new St.Icon({icon_name: h.symbol, icon_size: 22}));
                    text(col, h.temp, 'dw-strong');
                    text(col, h.humidity);
                }
            }
        }
        current = {city, paint: guard(paint), empty: guard(empty)};
        if (cached)
            paint(cached);
        else
            empty(message);
        end(() => {
            current = null;
            feed.stop();
        });
        feed.start();
    });
    return {...card, feel: () => FEELS.find(([icon]) => icon.test(cached?.symbol ?? ''))?.[1] ?? null};
}
