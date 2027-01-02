// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {snatch, wish} from '../extensions/parasite@local/venom/snatch.js';

test('a file nearby is wanted, one far away is not', () => {
    assert.equal(wish(20), 1);
    assert.equal(wish(400), 0);
    assert.ok(wish(80) > wish(130));
});

test('strands grow towards it, hook round it, and are never longer than they can be', () => {
    assert.deepEqual(snatch([0, 0], [100, 0], 0), []);
    assert.deepEqual(snatch([5, 5], [5, 5], 1), []);
    const half = snatch([0, 0], [100, 0], 0.4), all = snatch([0, 0], [100, 0], 1);
    assert.equal(half.length, 4);
    assert.equal(all.length, 6);
    assert.ok(half.every(([[, , x]]) => x < 60) && all.flat(2).every(Number.isFinite));
    for (const [[ax, ay, bx, by]] of snatch([0, 0], [300, 400], 1))
        assert.ok(Math.hypot(bx - ax, by - ay) <= 176);
});
