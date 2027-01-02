// The taskbar in the looks: its numbers for the shader, names and which of them fit. No GNOME in here.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {called, named, shaped} from '../extensions/blobbar@local/dress-bar.js';
import {ready} from '../extensions/parasite@local/paint.js';
import {SKINS} from '../extensions/deskwidgets@local/looks/skins.js';
import {tokens} from '../extensions/deskwidgets@local/looks/tokens.js';

test('Original is the wet black it always was', () => {
    for (const dress of [null, {skin: 'original', colors: null}]) {
        const {ink, line, round, turned} = shaped(dress, 2, true);
        assert.deepEqual([ink, line, turned], [[0, 0, 0, 1], [0.08, 0.08, 0.08, 1], 1]);
        assert.ok(round[0] > 200 && round[1] === 40);       // half of any bar
        assert.equal(shaped(dress, 2, false).turned, 0);
    }
});

test('every other look has numbers, its colours never turned over', () => {
    for (const [skin] of SKINS.slice(1)) {
        for (const light of [false, true]) {
            const {ink, line, round, turned} = shaped({skin, colors: tokens(skin, '#c9a2ff', light)}, 2, light);
            assert.ok([...ink, ...line, ...round].every(Number.isFinite) && ink.length === 4 && line.length === 4, skin);
            assert.ok(ink[3] > 0.9, `${skin} hides what is behind it`);
            assert.ok(ink.slice(0, 3).every(v => light ? v > 0.8 : v < 0.2), `${skin}: ${ink}`);
            assert.equal(turned, 0);
        }
    }
    assert.deepEqual(ready('rgba(255,0,51,0.5)').map(v => +v.toFixed(3)), [0.5, 0, 0.1, 0.5]);
    assert.deepEqual(ready('#ff0000'), [1, 0, 0, 1]);
});

test('names are short, and say how many windows', () => {
    assert.equal(called('Files'), 'files');
    assert.equal(called('Files', 1), 'files');
    assert.equal(called('Files', 3), 'files 3');
    assert.equal(called('Sixteen letters!'), 'sixteen letters!');
    assert.equal(called('Visual Studio Code'), 'visual studio c…');
    assert.equal(called('Extremely long application name'), 'extremely long…');
});

test('names go from closed apps first, from the end, and only as many as needed', () => {
    const apps = [true, false, true, false].map(open => ({open, bare: 50, full: 100}));
    assert.deepEqual(named(apps, 400), [true, true, true, true]);
    assert.deepEqual(named(apps, 399), [true, true, true, false]);
    assert.deepEqual(named(apps, 340), [true, false, true, false]);
    assert.deepEqual(named(apps, 299), [true, false, false, false]);
    assert.deepEqual(named(apps, 0), [false, false, false, false]);
    assert.deepEqual(named([], 0), []);
});
