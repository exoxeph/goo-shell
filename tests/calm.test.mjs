import test from 'node:test';
import assert from 'node:assert/strict';
import {Calm} from '../extensions/lockrice@local/calm.js';

test('the cover opens only after the desktop has kept time for a while', () => {
    const calm = new Calm(0.7, 0.045);
    let now = 10;
    const run = (seconds, ready = true) => {
        let open = false;
        for (let t = 0; t < seconds; t += 0.016)
            open = calm.beat(now += 0.016, ready);
        return open;
    };
    assert.equal(run(0.5), false);
    now += 0.3;                                     // something held it up
    assert.equal(run(0.6), false, 'starts counting again');
    assert.equal(run(0.2), true);
    assert.equal(run(2, false), false, 'quiet, but not everything is there yet');
    assert.equal(run(0.6), false);
    assert.equal(run(0.2), true);
    assert.equal(calm.longest.toFixed(2), '0.32');
});
