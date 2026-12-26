import test from 'node:test';
import assert from 'node:assert/strict';
import {MOODS, beat, habits, now} from '../extensions/goocat@local/day.js';

const HOUR = 3600_000, places = ['wifi', 'clock', 'music', 'weather', 'sticky'].map(id => ({id, type: id}));
const home = [...places, {id: 'b1', type: 'bed'}, {id: 'y1', type: 'yarn'}, {id: 'w1', type: 'bowl'}];
const day = n => new Date(2026, 11, 27 + n);
const at = (n, hours) => new Date(2026, 11, 27 + n, 0, Math.round(hours * 60));

test('the same moment always gives the same answer, in whatever order the cards come', () => {
    for (let h = 0; h < 24; h += 0.4)
        assert.deepEqual(now(at(0, h), home), now(at(0, h), [...home].reverse()));
});
test('habits follow each other without a gap, and drift no more than a little', () => {
    const first = habits(day(0));
    for (let n = 0; n < 400; n++) {
        const all = habits(day(n));
        all.forEach((h, i) => {
            assert.ok(h.to > h.from, `${h.what} on day ${n}`);
            assert.equal(h.to, all[i + 1]?.from ?? day(n + 1).getTime());
            const time = t => (t - day(n).getTime()) / 60_000;
            if (i && n < 60)
                assert.ok(Math.abs(time(h.from) - (first[i].from - day(0).getTime()) / 60_000) <= 20);
        });
    }
});
test('at night it sleeps, in its bed, and midnight does not move it', () => {
    for (let n = 0; n < 60; n++) {
        const late = now(at(n, 23.8), home), early = now(at(n + 1, 0.2), home);
        assert.deepEqual([late.what, early.what, early.place], ['sleep', 'sleep', 'b1']);
        assert.equal(now(at(n, 23.8), places).place, now(at(n + 1, 3), places).place);
    }
});
test('days differ, and no place comes twice running', () => {
    const seen = [];
    for (let n = 0; n < 30; n++) {
        const today = [];
        for (let t = at(n, 8.6).getTime(); t < at(n, 21).getTime(); t += 5 * 60_000) {
            const {what, place, key} = now(new Date(t), places);
            if (what === 'explore' && today.at(-1)?.key !== key)
                today.push({place, key});
        }
        today.slice(1).forEach(({place}, i) => assert.notEqual(place, today[i].place));
        seen.push(today.map(s => s.place).join());
    }
    assert.ok(new Set(seen).size > 28);
});
test('each place gets its share', () => {
    const count = {};
    for (let n = 0; n < 60; n++)
        for (let h = 8.5; h < 21; h += 0.5) {
            const {what, place} = now(at(n, h), places);
            if (what === 'explore')
                count[place] = (count[place] ?? 0) + 1;
        }
    assert.ok(Math.min(...Object.values(count)) > 0.6 * Math.max(...Object.values(count)), JSON.stringify(count));
});
test('with one place it is there, with none nowhere', () => {
    assert.equal(now(at(0, 9), [places[0]]).place, 'wifi');
    assert.equal(now(at(0, 9)).place, null);
    assert.equal(now(at(0, 2)).place, null);
});
test('it changes place a few times an hour at most, and `to` says when', () => {
    for (let n = 0; n < 20; n++) {
        let t = at(n, 0).getTime(), changes = 0;
        for (const end = t + 24 * HOUR; t < end; changes++) {
            const is = now(new Date(t), home);
            assert.ok(is.to > t && is.to - t >= 60_000, `${is.what} ${is.to - t}`);
            t = is.to;
        }
        assert.ok(changes < 34, `${changes}`);
    }
});
test('it has all its moods, and does something now and then, less when it sleeps', () => {
    const moods = new Set(Array.from({length: 40}, (_, n) => now(at(n, 10), home).mood));
    assert.deepEqual([...moods].sort(), [...MOODS].sort());
    const gap = h => {
        const is = now(at(0, h), home), one = beat(is, at(0, h).getTime());
        assert.ok(one.at > at(0, h).getTime());
        return beat(is, one.at).at - one.at;
    };
    assert.ok(gap(3) > 15 * 60_000 && gap(9) < 15 * 60_000 && gap(9) > 2 * 60_000);
});
test('changing the clocks does not upset it', () => {
    for (let m = 0; m < 12; m++)
        for (let d = 1; d < 29; d++)
            assert.equal(now(new Date(2027, m, d, 3), home).what, 'sleep');
});
test('it eats at its bowl, every time, when it has one', () => {
    const places = ['bed', 'bowl', 'clock', 'yarn'].map(type => ({id: type, type}));
    for (let day = 1; day <= 60; day++) {
        for (let hour = 7; hour < 19; hour += 0.25) {
            const {what, place} = now(new Date(2027, 0, day, 0, hour * 60), places);
            if (what === 'eat')
                assert.equal(place, 'bowl', `day ${day}, ${hour}`);
        }
    }
});
