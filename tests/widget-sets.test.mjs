import assert from 'node:assert/strict';
import test from 'node:test';
import {EVERYWHERE, switchSet, unchanged} from '../extensions/deskwidgets@local/host/sets.js';

const set = (x, wifi = true) => ({items: [{id: 'clock', type: 'clock', size: 'small', settings: {}}],
    positions: {clock: {x, y: 1}}, wifi, updates: false, boxes: []});

test('first run adopts what is on screen', () => {
    assert.deepEqual(switchSet({owner: '', target: '/a', sets: {}, live: set(1)}), {sets: {}, owner: '/a', load: null});
});

test('same wallpaper, or no readable wallpaper, does nothing', () => {
    assert.equal(switchSet({owner: '/a', target: '/a', sets: {}, live: set(1)}), null);
    assert.equal(switchSet({owner: '/a', target: null, sets: {}, live: set(1)}), null);
});

test('leaving stores the set, and a wallpaper without one keeps it', () => {
    const next = switchSet({owner: '/a', target: '/b', sets: {}, live: set(1)});
    assert.deepEqual(next, {sets: {'/a': set(1)}, owner: '/b', load: null});
});

test('A, B, A, B returns each exactly and never touches the other', () => {
    let state = {owner: '/a', sets: {'/b': set(2, false)}, live: set(1)};
    for (const [target, x] of [['/b', 2], ['/a', 1], ['/b', 2]]) {
        const next = switchSet({...state, target});
        assert.deepEqual(next.load, set(x, x === 1));
        state = {owner: next.owner, sets: next.sets, live: next.load};
    }
    assert.deepEqual(state.sets['/a'], set(1));
});

test('everywhere keeps the screen, and switching it off gives each wallpaper its own set back', () => {
    const on = switchSet({owner: '/a', target: '/a', sets: {'/b': set(2)}, live: set(1), everywhere: true});
    assert.deepEqual([on.owner, on.load, on.sets['/a']], [EVERYWHERE, null, set(1)]);
    assert.equal(switchSet({...on, target: '/b', live: set(5), everywhere: true}), null);
    const off = switchSet({...on, target: '/b', live: set(5), everywhere: false});
    assert.deepEqual([off.owner, off.load, off.sets['/a'], off.sets['/b']], ['/b', set(2), set(1), set(2)]);
    const fresh = switchSet({...on, target: '/c', live: set(5), everywhere: false});
    assert.deepEqual([fresh.owner, fresh.load, fresh.sets], ['/c', null, on.sets]);
});

test('a broken stored set is ignored', () => {
    assert.equal(switchSet({owner: '/a', target: '/b', sets: {'/b': {items: 3}}, live: set(1)}).load, null);
});

test('only cards that are identical and in the same place stay', () => {
    assert.deepEqual([...unchanged(set(1), set(1))], ['clock']);
    assert.deepEqual([...unchanged(set(1), set(2))], []);
});
