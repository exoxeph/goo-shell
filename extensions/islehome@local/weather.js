// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';
import St from 'gi://St';
import {box, card, center, icon, label} from './widgets.js';

const interval = 30 * 60;
const UNSET = 'Set your city in GNOME Weather';

// The city chosen in GNOME Weather (the same one the top bar's clock menu shows). GNOME keeps its
// coordinates in radians; null when no city has been set.
export function weatherPlace() {
    try {
        const settings = new Gio.Settings({schema_id: 'org.gnome.shell.weather'});
        const [, [name, , , own, parent]] = settings.get_value('locations').recursiveUnpack()[0];
        const [lat, lon] = (own.length ? own : parent)[0];
        const deg = r => Math.round(r * 18000 / Math.PI) / 100;
        return {name, lat: deg(lat), lon: deg(lon)};
    } catch {
        return null;
    }
}

const forecastUrl = place => 'https://api.open-meteo.com/v1/forecast' +
    `?latitude=${place.lat}&longitude=${place.lon}` +
    '&current=temperature_2m,apparent_temperature,weather_code,is_day' +
    '&hourly=temperature_2m,weather_code,is_day,relative_humidity_2m' +
    '&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=2';

function openWeatherApp() {
    try {
        Gio.DesktopAppInfo.new('org.gnome.Weather.desktop')?.launch([], null);
    } catch (error) {
        console.log('islehome: could not open GNOME Weather (' + error.message + ')');
    }
}

// Same skies as the lock screen, including the hours after dark.
function sky(code, day) {
    if (code === 0)
        return ['Clear', day ? 'clear' : 'clear-night'];
    if (code <= 2)
        return ['Partly cloudy', day ? 'few-clouds' : 'few-clouds-night'];
    if (code === 3)
        return ['Cloudy', 'overcast'];
    if (code <= 48)
        return ['Fog', 'fog'];
    if (code >= 95)
        return ['Thunderstorm', 'storm'];
    if ((code >= 71 && code <= 77) || code === 85 || code === 86)
        return ['Snow', 'snow'];
    return ['Rain', 'showers'];
}

function temperature(value) {
    if (!Number.isFinite(value))
        throw new Error('Missing temperature');
    return Math.round(value) + '°';
}

function forecast({current, hourly, daily}) {
    const next = hourly.time.findIndex(time => time > current.time);
    if (next < 0 || next + 3 >= hourly.time.length)
        throw new Error('Missing forecast');
    const [condition, symbol] = sky(current.weather_code, current.is_day);
    return {
        temp: temperature(current.temperature_2m),
        feels: 'Feels like ' + temperature(current.apparent_temperature),
        condition, symbol,
        range: temperature(daily.temperature_2m_max[0]) + ' / ' + temperature(daily.temperature_2m_min[0]),
        hours: [next, next + 1, next + 2, next + 3].map(i => ({
            humidity: Number.isFinite(hourly.relative_humidity_2m[i]) ? hourly.relative_humidity_2m[i] + '%' : '—',
            time: hourly.time[i].slice(11, 16),
            temp: temperature(hourly.temperature_2m[i]),
            symbol: sky(hourly.weather_code[i], hourly.is_day[i])[1],
        })),
    };
}

function compact() {
    const body = box('ih-weather', true);
    const heading = box('ih-inner');
    const city = label('Weather', 'isle-home-caption-label');
    heading.add_child(city);
    const status = label('Loading…', 'ih-detail');
    heading.add_child(status);
    body.add_child(heading);
    const now = box('ih-inner');
    const picture = icon('weather-few-clouds-symbolic', 26);
    const temp = label('—', 'isle-home-figure');
    const words = box('', true);
    words.y_align = center;
    const condition = label('Weather');
    const feels = label('Feels like —', 'isle-home-row-detail');
    words.add_child(condition);
    words.add_child(feels);
    for (const child of [picture, temp, words])
        now.add_child(child);
    body.add_child(now);
    const ahead = box('ih-ahead');
    const hours = Array.from({length: 3}, () => {
        const column = box('', true);
        column.x_align = center;
        column.y_align = center;
        const time = label('—', 'ih-detail');
        const skyIcon = icon('weather-few-clouds-symbolic', 14);
        const degree = label('—', 'ih-title');
        for (const child of [time, skyIcon, degree]) {
            child.x_align = center;
            column.add_child(child);
        }
        ahead.add_child(column);
        return {time, skyIcon, degree};
    });
    body.add_child(ahead);
    function paint(data) {
        temp.text = data.temp;
        picture.icon_name = 'weather-' + data.symbol + '-symbolic';
        condition.text = data.condition;
        feels.text = data.feels;
        data.hours.slice(0, hours.length).forEach((hour, i) => {
            hours[i].time.text = hour.time;
            hours[i].skyIcon.icon_name = 'weather-' + hour.symbol + '-symbolic';
            hours[i].degree.text = hour.temp;
        });
        status.text = '';
    }

    return {body, paint, status, city};
}

function detailed() {
    const body = box('ih-forecast', true);
    const overview = box('ih-overview');
    overview.y_expand = false;
    const symbol = icon('weather-few-clouds-symbolic', 34);
    const temp = label('—', 'ih-temperature');
    temp.x_expand = true;
    const range = label('— / —', 'ih-range');
    for (const child of [symbol, temp, range])
        overview.add_child(child);
    body.add_child(overview);
    const description = label('Weather', 'ih-condition');
    body.add_child(description);
    const place = box('ih-location');
    place.y_expand = false;
    const status = label('Loading…', 'ih-stamp');
    place.add_child(icon('find-location-symbolic', 11));
    const city = label('Weather  ·', 'ih-stamp');
    place.add_child(city);
    place.add_child(status);
    body.add_child(place);
    const ahead = box('ih-ahead');
    const hours = Array.from({length: 4}, () => {
        const slot = box('ih-hour', true);
        slot.y_align = center;
        const time = label('—', 'ih-stamp');
        const skyIcon = icon('weather-few-clouds-symbolic', 18);
        const degree = label('—', 'ih-title');
        const humidity = label('—', 'ih-humidity');
        for (const child of [time, skyIcon, degree, humidity]) {
            child.x_align = center;
            slot.add_child(child);
        }
        ahead.add_child(slot);
        return {time, skyIcon, degree, humidity};
    });
    body.add_child(ahead);
    function paint(data) {
        symbol.icon_name = 'weather-' + data.symbol + '-symbolic';
        temp.text = data.temp;
        range.text = data.range;
        description.text = data.condition + '  ·  ' + data.feels;
        hours.forEach((slot, i) => {
            const hour = data.hours[i];
            slot.time.text = hour.time;
            slot.skyIcon.icon_name = 'weather-' + hour.symbol + '-symbolic';
            slot.degree.text = hour.temp;
            slot.humidity.text = hour.humidity;
        });
    }
    return {body, paint, status, city};
}

export function weather(centre = false) {
    const {body, paint, status, city} = centre ? detailed() : compact();
    // Clicking the weather opens GNOME Weather, which is also where the city is chosen.
    const button = new St.Button({child: body, can_focus: true, x_expand: true, y_expand: true,
        accessible_name: 'Open GNOME Weather'});
    button.connect('clicked', openWeatherApp);
    return card('weather', button, [weatherFeed({centre, paint, status, city})]);
}

// Same location, forecast mapping, backoff and cancellation for the desktop.
export function weatherFeed({centre = false, paint, status, city}) {
    let fetched = 0;
    let due = 0;
    let timer = 0;
    let pending = null;
    const seconds = () => GLib.get_real_time() / 1e6;
    function schedule() {
        const wait = Math.ceil(due - seconds());
        if (wait <= 0) {
            fetchWeather();
            return;
        }
        let delay = wait;
        if (centre && fetched) {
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
    function failed(error) {
        status.text = fetched ? 'Stale' : 'Offline';
        fetched = 0;
        console.log('islehome: weather unavailable (' + error.message + ')');
        due = seconds() + interval;
        schedule();
    }
    function fetchWeather() {
        const place = weatherPlace();
        if (!place) {
            city.text = centre ? 'Weather  ·' : 'Weather';
            status.text = UNSET;
            fetched = 0;
            due = seconds() + 60;
            schedule();
            return;
        }
        city.text = centre ? place.name + '  ·' : place.name;
        const cancel = new Gio.Cancellable();
        pending = cancel;
        try {
            const session = new Soup.Session({timeout: 12});
            const message = Soup.Message.new('GET', forecastUrl(place));
            session.send_and_read_async(message, GLib.PRIORITY_DEFAULT, cancel, (source, result) => {
                try {
                    const bytes = source.send_and_read_finish(result);
                    if (pending !== cancel)
                        return;
                    if (message.status_code !== 200)
                        throw new Error('HTTP ' + message.status_code);
                    paint(forecast(JSON.parse(new TextDecoder().decode(bytes.get_data()))));
                    pending = null;
                    fetched = seconds();
                    due = fetched + interval;
                    schedule();
                } catch (error) {
                    if (pending === cancel) {
                        pending = null;
                        failed(error);
                    }
                }
            });
        } catch (error) {
            pending = null;
            failed(error);
        }
    }
    return {
        start: schedule,
        stop() {
            if (timer)
                GLib.Source.remove(timer);
            timer = 0;
            const cancel = pending;
            pending = null;
            cancel?.cancel();
        },
    };
}
