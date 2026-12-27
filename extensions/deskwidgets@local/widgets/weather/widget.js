// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import {weatherFeed} from './forecast.js';
import {starter, row, text} from '../../host/starter.js';

// what the weather is to a cat, by the icon for it
const FEELS = [[/storm/, 'storm'], [/snow/, 'snow'], [/showers/, 'rain'], [/clear-symbolic|few-clouds-symbolic/, 'sun']];

export function create(context) {
    let current;
    let cached;
    let place = '';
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
            current?.paint(data);
        },
    });
    const card = starter(context, ctx => {
        const {body, header, clear, end, empty, small, large, guard} = ctx;
        const city = text(header, place, 'dw-location');
        city.visible = context.settings['show-place'] && !small;
        city.x_align = Clutter.ActorAlign.END;
        end(() => city.destroy());
        function paint(data) {
            clear();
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
