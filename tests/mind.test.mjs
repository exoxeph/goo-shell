import test from 'node:test';
import assert from 'node:assert/strict';
import {Mind} from '../extensions/goocat@local/mind.js';

test('with nothing in the way its day decides', () => {
    assert.equal(new Mind().hold, null);
    assert.equal(new Mind().why, null);
});
test('sleeping because you said so beats heat, and heat beats sleeping on its own', () => {
    const mind = new Mind(), steps = [['away', 'sleep'], ['quiet', 'sleep'], ['hot', 'puddle'], ['asleep', 'sleep']];
    for (const [state, hold] of steps) {
        assert.equal(mind.set(state, `${state}!`), true);
        assert.equal(mind.set(state, `${state}!`), false);
        assert.equal(mind.hold, hold);
        assert.equal(mind.why, `${state}!`);
    }
    for (const [state] of steps.reverse())
        mind.set(state, null);
    assert.equal(mind.hold, null);
});
