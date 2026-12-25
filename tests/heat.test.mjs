import test from 'node:test';
import assert from 'node:assert/strict';
import {Heat, degrees} from '../extensions/goocat@local/heat.js';

const feed = (heat, celsius, from, seconds) => {
    let is;
    for (let s = 0; s <= seconds; s += 2)
        is = heat.read(celsius, (from + s) * 1000);
    return is;
};
test('a short burst is nothing', () => {
    const heat = new Heat();
    assert.equal(feed(heat, 60, 0, 10), 'cool');
    assert.equal(feed(heat, 97, 12, 8), 'cool');
    assert.equal(feed(heat, 70, 22, 60), 'cool');
});
test('staying warm, then staying hot', () => {
    const heat = new Heat();
    assert.equal(feed(heat, 88, 0, 32), 'warm');
    assert.equal(feed(heat, 97, 34, 24), 'hot');
});
test('it cools down in steps and does not flicker about the line', () => {
    const heat = new Heat();
    feed(heat, 97, 0, 40);
    assert.equal(feed(heat, 91, 42, 60), 'hot', 'a little less is still hot');
    assert.equal(feed(heat, 84, 104, 12), 'warm');
    assert.equal(feed(heat, 81, 118, 60), 'warm');
    assert.equal(feed(heat, 70, 180, 12), 'cool');
});
test('no reading is cool', () => {
    const heat = new Heat();
    feed(heat, 97, 0, 40);
    assert.equal(heat.read(null, 42_000), 'cool');
    assert.equal(degrees('75°C'), 75);
    assert.equal(degrees('—'), null);
    assert.equal(degrees(undefined), null);
});
