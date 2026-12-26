import test from 'node:test';
import assert from 'node:assert/strict';
import {gapOf, place} from '../extensions/goocat@local/spot.js';

test('the gap is the free room beside the right group', () => {
    assert.deepEqual(gapOf([[10, 400], [1500, 1900]], 0, 1920), [400, 1500]);
});

test('things in the middle count: the room next to the right group is the gap', () => {
    assert.deepEqual(gapOf([[10, 400], [900, 1000], [1500, 1900]], 0, 1920), [1000, 1500]);
});

test('a middle thing right beside the right group leaves the wider room on its left', () => {
    assert.deepEqual(gapOf([[10, 400], [1480, 1490], [1500, 1900]], 0, 1920), [400, 1480]);
});

test('an empty bar is all gap', () => {
    assert.deepEqual(gapOf([], 0, 1920), [0, 1920]);
});

test('it sits beside the right group', () => {
    assert.equal(place([400, 1500], 60, 20, null), 1500 - 20 - 30);
});

test('opening an app does not move it', () => {
    const x = place([400, 1500], 60, 20, null);
    assert.equal(place([700, 1500], 60, 20, x), x);
});

test('it moves when the right group grows into it', () => {
    const x = place([400, 1500], 60, 20, null);
    assert.equal(place([400, 1400], 60, 20, x), 1400 - 50);
});

test('a few pixels of the right group moving away do not move it', () => {
    const x = place([400, 1500], 60, 20, null);
    assert.equal(place([400, 1530], 60, 20, x), x);
});

test('no room: it goes, and returns only when there is room to spare', () => {
    assert.equal(place([1410, 1500], 60, 20, 1450), null);
    assert.equal(place([1395, 1500], 60, 20, 1450), 1450, 'stays while it just fits');
    assert.equal(place([1395, 1500], 60, 20, null), null, 'but does not come back into that');
    assert.equal(place([1360, 1500], 60, 20, null), 1450);
});

test('a few pixels closer is no reason to move', () => {
    const x = place([400, 1500], 60, 20, null);
    assert.equal(place([400, 1490], 60, 20, x), x);
    assert.equal(place([400, 1484], 60, 20, x), x, 'the dot beside GNOME’s clock takes 16 of the 20');
    assert.notEqual(place([400, 1481], 60, 20, x), x);
});

test('a gap too narrow for it is passed over', () => {
    assert.deepEqual(gapOf([[0, 100], [400, 500], [580, 1000]], 0, 1000, 120), [100, 400]);
});
