import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync} from 'node:fs';
import {ALL} from '../extensions/goocat@local/cat/house.js';
import {MOODS} from '../extensions/goocat@local/day.js';
import {HOLDS} from '../extensions/goocat@local/perch.js';
import {arrives, does, holds, steps} from '../extensions/goocat@local/quirks.js';

const types = readdirSync(new URL('../extensions/deskwidgets@local/widgets', import.meta.url));
const seat = (type, feel = null) => ({id: type, type, feel, on: 'top'});

test('every step can be played', () => {
    for (const step of steps()) {
        const known = ['play', 'times', 'walk', 'look', 'turn', 'wait'];
        assert.ok(Object.keys(step).length && Object.keys(step).every(key => known.includes(key)), JSON.stringify(step));
        if (step.play)
            assert.ok(ALL[step.play] && (!step.times || ALL[step.play].loop), step.play);
    }
});
test('every widget there is has something of its own', () => {
    for (const type of types)
        assert.ok(arrives({what: 'explore'}, seat(type), false).length > 0, type);
    assert.deepEqual(arrives({what: 'explore'}, seat('unheard-of'), false), [{play: 'sniff'}]);
});
test('it has something to do and a pose to keep in every mood, anywhere', () => {
    for (const mood of MOODS) {
        for (const what of ['sleep', 'nap', 'rest', 'eat', 'explore', 'play']) {
            for (const where of [null, ...types.map(type => seat(type)), seat('unheard-of'), {...seat('bed'), on: 'inside'}]) {
                const is = {what, mood, key: '1.2.3'};
                assert.ok(HOLDS[holds(is, where)], `${what} ${mood}`);
                for (const chance of [0, 0.5, 0.99])
                    assert.ok(does(is, where, chance, 1).length > 0);
            }
        }
    }
});
test('asleep it does not get up to things', () => {
    for (const chance of [0, 0.5, 0.99])
        assert.ok(['stir', 'doze'].includes(does({what: 'sleep', mood: 'playful', key: 'k'}, seat('yarn'), chance, 1)[0].play));
    assert.deepEqual(arrives({what: 'nap'}, seat('weather', 'rain'), true), []);
});
test('the weather is another each time', () => {
    const all = ['rain', 'snow', 'sun', 'storm', null].map(feel => JSON.stringify(arrives({what: 'explore'}, seat('weather', feel), false)));
    assert.equal(new Set(all).size, 5);
});
