import test from 'node:test';
import assert from 'node:assert/strict';
import {Mind, ago} from '../extensions/goocat@local/mind.js';

test('with nothing going on it sits', () => {
    assert.equal(new Mind().hold, 'sit');
});

test('Wi-Fi beats heat, heat beats battery, battery beats sleeping', () => {
    const mind = new Mind();
    const steps = [['late', 'nod'], ['away', 'sleep'], ['quiet', 'sleep'], ['low', 'egg'], ['warm', 'flat'], ['hot', 'puddle'], ['offline', 'aerial']];
    for (const [state, hold] of steps) {
        mind.set(state, `${state}!`);
        assert.equal(mind.hold, hold);
        assert.equal(mind.why, `${state}!`);
    }
    for (const [state] of steps.reverse())
        mind.set(state, null);
    assert.equal(mind.hold, 'sit');
    assert.equal(mind.why, null);
});

test('sleeping for the day beats everything', () => {
    const mind = new Mind();
    mind.set('offline', 'x');
    mind.set('asleep', 'Sleeping until tomorrow');
    assert.equal(mind.hold, 'sleep');
    assert.equal(mind.tell('failed', {text: 'Build failed'}, 0), null);
});

test('each event has its move', () => {
    const moves = {failed: 'faceplant', fixed: 'bounce', needs: 'periscope', started: 'knead', finished: 'toss', cleared: 'happy', due: 'due',
        plugged: 'perk', back: 'emerge', rest: 'taffy'};
    let now = 0;
    for (const [event, move] of Object.entries(moves))
        assert.equal(new Mind().tell(event, {text: event}, now += 1e6), move);
});

test('while sleeping or in trouble events only go into the history', () => {
    for (const state of ['quiet', 'away', 'hot', 'offline']) {
        const mind = new Mind();
        mind.set(state, 'x');
        assert.equal(mind.tell('failed', {text: 'Build failed in shop'}, 1000), null, state);
        assert.equal(mind.history[0].text, 'Build failed in shop');
    }
});

test('a warm or low cat still reacts', () => {
    const mind = new Mind();
    mind.set('warm', 'x');
    assert.equal(mind.tell('failed', {text: 'a'}, 1000), 'faceplant');
});

test('one thing at a time: a lesser event right after is only noted', () => {
    const mind = new Mind();
    assert.equal(mind.tell('failed', {text: 'a'}, 10_000), 'faceplant');
    assert.equal(mind.tell('needs', {text: 'b'}, 10_500), null);
    assert.equal(mind.tell('needs', {text: 'c'}, 20_000), 'periscope');
    assert.deepEqual(mind.history.map(h => h.text), ['c', 'b', 'a']);
});

test('a more pressing event may cut in', () => {
    const mind = new Mind();
    assert.equal(mind.tell('finished', {text: 'a'}, 10_000), 'toss');
    assert.equal(mind.tell('failed', {text: 'b'}, 10_500), 'faceplant');
});

test('busy agents do not keep it dancing', () => {
    const mind = new Mind();
    let played = 0;
    for (let s = 0; s < 600; s += 5)
        played += mind.tell(s % 2 ? 'started' : 'finished', {text: 'x'}, s * 1000) ? 1 : 0;
    assert.ok(played <= 11, `${played} in ten minutes`);
});

test('the history is short and survives being saved', () => {
    const mind = new Mind();
    for (let i = 0; i < 30; i++)
        mind.tell('failed', {text: `n${i}`, open: {url: 'https://example.com'}}, i * 1000);
    assert.equal(mind.history.length, 12);
    const again = new Mind(JSON.stringify(mind.history));
    assert.deepEqual(again.history, mind.history);
    assert.deepEqual(new Mind('not json').history, []);
    assert.deepEqual(new Mind('{"a":1}').history, []);
});

test('some events are not worth remembering', () => {
    const mind = new Mind();
    mind.tell('back', {}, 0);
    assert.equal(mind.history.length, 0);
});

test('how long ago, in words', () => {
    assert.equal(ago(0, 20_000), 'just now');
    assert.equal(ago(0, 125_000), '2 min ago');
    assert.equal(ago(0, 3 * 3600_000), '3 h ago');
    assert.equal(ago(0, 50 * 3600_000), '2 days ago');
});
