// The weather the lock screen, the login screen, Isle Home and the weather widget share.
import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

// GNOME's libraries, as far as sky.js uses them
let saved, status, answer;
globalThis.gnome = {
    GLib: {PRIORITY_DEFAULT: 0},
    Gio: {Settings: class {
        get_value() {
            return {recursiveUnpack: () => saved};
        }
    }},
    Soup: {
        Message: {new: (_, url) => ({url, get status_code() {
            return status;
        }})},
        Session: class {
            send_and_read_async(message, _priority, _cancel, done) {
                this.url = message.url;
                done(this);
            }

            send_and_read_finish() {
                return {get_data: () => new TextEncoder().encode(answer)};
            }
        },
    },
};
registerHooks({resolve: (name, context, next) => name.startsWith('gi://')
    ? {url: `data:text/javascript,export default globalThis.gnome.${name.slice(5).split('?')[0]}`, shortCircuit: true} : next(name, context)});
const {forecast, sky, weatherPlace} = await import('../extensions/islehome@local/sky.js');

test('the city is the one chosen in GNOME Weather, or its region when it has no place of its own', () => {
    saved = [[2, ['Rome', 'LIRA', true, [[0.7311, 0.2182]], []]]];
    assert.deepEqual(weatherPlace(), {name: 'Rome', lat: 41.89, lon: 12.5});
    saved = [[2, ['Rome', 'LIRA', true, [], [[0.7311, 0.2182]]]]];
    assert.equal(weatherPlace().lat, 41.89);
    saved = [];
    assert.equal(weatherPlace(), null);
});

test('the sky in words and as an icon', () => {
    assert.deepEqual(sky(0, 1), ['Clear', 'weather-clear-symbolic']);
    assert.deepEqual(sky(2, 0), ['Partly cloudy', 'weather-few-clouds-night-symbolic']);
    assert.equal(sky(61, 1)[0], 'Rain');
    assert.equal(sky(86, 1)[0], 'Snow');
    assert.equal(sky(95, 1)[0], 'Thunderstorm');
});

test('an answer without weather is an error, not a reading', async () => {
    const place = {lat: 1, lon: 2};
    [status, answer] = [200, '{"current": {"temperature_2m": 21}}'];
    assert.equal((await forecast(place, 'current=temperature_2m')).current.temperature_2m, 21);
    [status, answer] = [429, '{"error": true, "reason": "too many requests"}'];
    await assert.rejects(forecast(place, ''), /429/);
    status = 200;
    await assert.rejects(forecast(place, ''), /no weather/);
});
