// SPDX-License-Identifier: GPL-3.0-or-later
// The forecast of Isle Home's card and the desktop's weather widget, asked again every half hour while it is shown.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {UNSET, forecast, sky, weatherPlace} from './sky.js';

const interval = 30 * 60;
const QUERY = 'current=temperature_2m,apparent_temperature,weather_code,is_day' +
    '&hourly=temperature_2m,weather_code,is_day,relative_humidity_2m' +
    '&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=2';

function temperature(value) {
    if (!Number.isFinite(value))
        throw new Error('Missing temperature');
    return Math.round(value) + '°';
}

function readings({current, hourly, daily}) {
    const next = hourly.time.findIndex(time => time > current.time);
    if (next < 0 || next + 3 >= hourly.time.length)
        throw new Error('Missing forecast');
    const [condition, symbol] = sky(current.weather_code, current.is_day);
    return {
        temp: temperature(current.temperature_2m),
        feels: 'Feels like ' + temperature(current.apparent_temperature),
        condition, symbol,
        range: temperature(daily.temperature_2m_max[0]) + ' / ' + temperature(daily.temperature_2m_min[0]),
        // from the hour that has begun
        line: hourly.temperature_2m.slice(Math.max(0, next - 1), next + 16).filter(Number.isFinite),
        hours: [next, next + 1, next + 2, next + 3].map(i => ({
            humidity: Number.isFinite(hourly.relative_humidity_2m[i]) ? hourly.relative_humidity_2m[i] + '%' : '—',
            time: hourly.time[i].slice(11, 16),
            temp: temperature(hourly.temperature_2m[i]),
            symbol: sky(hourly.weather_code[i], hourly.is_day[i])[1],
        })),
    };
}

/** `paint` gets the readings, `city` and `status` their `text` set. `ages`: the status says how old the readings are. */
export function weatherFeed({paint, status, city, ages = false}) {
    let fetched = 0;
    let due = 0;
    let timer = 0;
    let pending = null;
    const seconds = () => GLib.get_real_time() / 1e6;
    function schedule() {
        const wait = Math.ceil(due - seconds());
        if (wait <= 0) {
            ask();
            return;
        }
        let delay = wait;
        if (ages && fetched) {
            const elapsed = Math.max(0, Math.floor(seconds() - fetched));
            status.text = Math.floor(elapsed / 60) + ' min ago';
            delay = Math.min(wait, 60 - elapsed % 60);
        }
        timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, delay, () => {
            timer = 0;
            schedule();
            return GLib.SOURCE_REMOVE;
        });
    }
    async function ask() {
        const place = weatherPlace();
        city.text = place?.name ?? 'Weather';
        if (!place) {
            status.text = UNSET;
            fetched = 0;
            due = seconds() + 60;
            schedule();
            return;
        }
        const cancel = pending = new Gio.Cancellable();
        try {
            const data = await forecast(place, QUERY, cancel);
            if (pending !== cancel)
                return;
            paint(readings(data));
            fetched = seconds();
        } catch (error) {
            if (pending !== cancel)
                return;
            status.text = fetched ? 'Stale' : 'Offline';
            fetched = 0;
            console.log('islehome: weather unavailable (' + error.message + ')');
        }
        pending = null;
        due = seconds() + interval;
        schedule();
    }
    return {
        start: schedule,
        stop() {
            if (timer)
                GLib.Source.remove(timer);
            timer = 0;
            pending?.cancel();
            pending = null;
        },
    };
}
