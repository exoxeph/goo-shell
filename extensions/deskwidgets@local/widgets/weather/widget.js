// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import {weatherFeed} from '../../../islehome@local/weather.js';
import {starter, row, text} from '../../host/starter.js';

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
    return starter(context, ctx => {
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
                    col.add_child(new St.Icon({icon_name: 'weather-' + h.symbol + '-symbolic', icon_size: 22}));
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
}
