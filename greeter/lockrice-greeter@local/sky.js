// SPDX-License-Identifier: GPL-3.0-or-later
// The weather from Open-Meteo, for the city chosen in GNOME Weather (the one the top bar's clock menu shows too).
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';

export const UNSET = 'Set your city in GNOME Weather';

/** {name, lat, lon}, or null when no city has been set. GNOME keeps its coordinates in radians. */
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

/** A weather code in words, and its icon. */
export function sky(code, day) {
    const [words, icon] = code === 0 ? ['Clear', day ? 'clear' : 'clear-night']
        : code <= 2 ? ['Partly cloudy', day ? 'few-clouds' : 'few-clouds-night']
            : code === 3 ? ['Cloudy', 'overcast']
                : code <= 48 ? ['Fog', 'fog']
                    : code >= 95 ? ['Thunderstorm', 'storm']
                        : (code >= 71 && code <= 77) || code === 85 || code === 86 ? ['Snow', 'snow'] : ['Rain', 'showers'];
    return [words, `weather-${icon}-symbolic`];
}

/** What Open-Meteo answers for `place`; `query` says which readings. Throws when there is no weather in it. */
export async function forecast(place, query, cancel = null) {
    const message = Soup.Message.new('GET',
        `https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}&${query}`);
    const session = new Soup.Session({timeout: 12});
    const bytes = await new Promise((resolve, reject) => {
        session.send_and_read_async(message, GLib.PRIORITY_DEFAULT, cancel, (_, result) => {
            try {
                resolve(session.send_and_read_finish(result));
            } catch (error) {
                reject(error);
            }
        });
    });
    if (message.status_code !== 200)
        throw new Error('HTTP ' + message.status_code);
    const data = JSON.parse(new TextDecoder().decode(bytes.get_data()));
    if (!data.current)
        throw new Error('no weather in the answer');
    return data;
}
