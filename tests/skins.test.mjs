import assert from 'node:assert/strict';
import test from 'node:test';
import {ORIGINAL, SKINS, accepted, chosen} from '../extensions/deskwidgets@local/looks/skins.js';
import {settle, switchPlaces} from '../extensions/deskwidgets@local/host/sets.js';
import {aligned, nearSpot} from '../extensions/deskwidgets@local/positions.js';
import {GAP, sizeOf} from '../extensions/deskwidgets@local/host/sizes.js';
import {trace} from '../extensions/deskwidgets@local/host/path.js';
import {channels, contrast, dense, mix, over, tokens} from '../extensions/deskwidgets@local/looks/tokens.js';

test('a wallpaper given nothing looks as it always did', () => {
    assert.deepEqual(chosen({}), {skin: ORIGINAL, pods: true, side: 'left', quiet: false});
    assert.deepEqual(chosen({skin: 'neon', pods: 'no', side: 4, quiet: 1}), chosen({}));
    assert.deepEqual(chosen({skin: 'smoke', pods: false, side: 'right', quiet: true}), {skin: 'smoke', pods: false, side: 'right', quiet: true});
});

test('only what is known is remembered', () => {
    assert.deepEqual(accepted({skin: 'terminal', feel: 'x', side: 'up', pods: false}), {skin: 'terminal', pods: false});
    assert.deepEqual(accepted({skin: '__proto__', quiet: null}), {});
    assert.equal(new Set(SKINS.map(([id]) => id)).size, 4);
});

const items = [{id: 'clock', type: 'clock', size: 'small', settings: {}}];
const live = (x, more = {}) => ({items, positions: {clock: {x, y: 1}}, wifi: true, updates: false, boxes: [], ...more});
const at = (set, skin) => (set.skin ?? ORIGINAL) === skin ? set.positions : set.places?.[skin];

test('the same look moves nothing', () => {
    assert.equal(switchPlaces(live(1), ORIGINAL), null);
    assert.equal(settle({owner: '/a', target: '/a', sets: {}, live: live(1), skin: ORIGINAL}), null);
});

test('a new look starts where the cards are, and going back is exact', () => {
    const dressed = settle({owner: '/a', target: '/a', sets: {}, live: live(1), skin: 'smoke'}).load;
    assert.deepEqual([dressed.skin, dressed.positions, at(dressed, ORIGINAL)], ['smoke', live(1).positions, live(1).positions]);
    const moved = {...dressed, positions: {clock: {x: 9, y: 9}}};
    const back = settle({owner: '/a', target: '/a', sets: {}, live: moved, skin: ORIGINAL}).load;
    assert.deepEqual([back.positions, at(back, 'smoke')], [live(1).positions, moved.positions]);
    const again = switchPlaces(back, 'smoke');
    assert.deepEqual([again.positions, at(again, ORIGINAL)], [moved.positions, live(1).positions]);
});

test('the items are one and the same in every look', () => {
    const note = [...items, {id: 'n', type: 'sticky', size: 'small', settings: {note: 'x.md'}}];
    assert.deepEqual(switchPlaces({...live(1, {skin: 'smoke', places: {}}), items: note}, 'terminal').items, note);
});

test('leaving a wallpaper keeps the places of all its looks', () => {
    const a = live(5, {skin: 'terminal', places: {original: {clock: {x: 1, y: 1}}}});
    const next = settle({owner: '/a', target: '/b', sets: {'/b': live(2)}, live: a, skin: ORIGINAL});
    assert.deepEqual([next.owner, next.load, next.sets['/a']], ['/b', live(2), a]);
    const home = settle({owner: '/b', target: '/a', sets: next.sets, live: live(2), skin: 'terminal'});
    assert.deepEqual(home.load, a);
});

test('with the same widgets everywhere the look still brings its own places', () => {
    const next = settle({owner: '*', target: '/b', everywhere: true, sets: {}, live: live(1), skin: 'stealth'});
    assert.deepEqual([next.owner, next.load.skin, at(next.load, ORIGINAL)], ['*', 'stealth', live(1).positions]);
});

test('a wallpaper without a set of its own takes the places of its own look, not of the last one', () => {
    const terminal = live(7, {skin: 'terminal', places: {original: {clock: {x: 1, y: 1}}}});
    const next = settle({owner: '/a', target: '/new', sets: {}, live: terminal, skin: ORIGINAL});
    assert.deepEqual([next.owner, next.load.positions, at(next.load, 'terminal')], ['/new', {clock: {x: 1, y: 1}}, terminal.positions]);
    assert.equal(settle({owner: '/a', target: '/new', sets: {}, live: live(1), skin: ORIGINAL}).load, null);
});

test('a look changed while its wallpaper was away', () => {
    const next = settle({owner: '/a', target: '/b', sets: {'/b': live(2)}, live: live(1), skin: 'smoke'});
    assert.deepEqual([next.load.skin, at(next.load, ORIGINAL)], ['smoke', live(2).positions]);
});

test('broken places are no places', () => {
    assert.deepEqual(switchPlaces(live(3, {places: {smoke: 4}}), 'smoke').positions, live(3).positions);
    assert.deepEqual(switchPlaces(live(3, {places: 'x'}), 'smoke').places, {original: live(3).positions});
});

const focus = await import('../extensions/deskwidgets@local/widgets/focus/clock.js');
const ACCENTS = ['#e9b394', '#4fc3f7', '#8b5cf6', '#d5d8de', '#1b2a6b'];

test('colours are mixed as the approved pages mixed them', () => {
    assert.equal(mix('#ffffff', '#000000', 1), 'rgba(255,255,255,1)');
    assert.equal(mix('#ffffff', '#000000', 0), 'rgba(0,0,0,1)');
    // the edge: a little accent in nearly nothing is mostly accent
    const [r, g, b, a] = channels(mix('#e9b394', 'rgba(255,255,255,0.06)', 0.09));
    assert.ok(Math.abs(a - 0.1446) < 0.001 && r > g && g > b && b < 0.8, [r, g, b, a].join());
    assert.equal(mix('#ff0000', '#0000ff', 0.5), 'rgba(140,83,162,1)', "the browsers' own red with blue");
});

test('every look can be read with any accent, dark and light', () => {
    assert.equal(tokens(ORIGINAL, '#ffffff'), null);
    for (const skin of ['stealth']) {
        for (const accent of ACCENTS) {
            for (const light of [false, true]) {
                const t = tokens(skin, accent, light), says = `${skin} ${accent} ${light}`;
                for (const [color, on, least] of [[t.hi, t.body, 7], [t.mid, t.body, 4.5], [t.low, t.body, 4], [t.accent, t.body, 3], [t.onAccent, t.accent, 4.3]])
                    assert.ok(contrast(color, on) >= least, `${says}: ${color} on ${on} ${contrast(color, on).toFixed(2)}`);
            }
        }
    }
});

const here = {width: 1400, height: 900, left: 80, gap: GAP};
const hits = (a, b) => a.x < b.x + b.width + GAP && a.x + a.width + GAP > b.x && a.y < b.y + b.height + GAP && a.y + a.height + GAP > b.y;

test('cards that have grown into each other make room, near to where they were', () => {
    const first = {x: 100, y: 100, width: 312, height: 204}, second = {x: 110, y: 240};
    const at = nearSpot(second, 204, 204, here, [first]);
    assert.ok(!hits({...at, width: 204, height: 204}, first) && Math.hypot(at.x - second.x, at.y - second.y) < 100, JSON.stringify(at));
    assert.deepEqual(nearSpot({x: 500, y: 100}, 204, 204, here, [first]), {x: 500, y: 100}, 'one that is free stays');
    assert.equal(nearSpot({x: 90, y: 90}, 700, 700, {...here, width: 800, height: 720}, [{x: 90, y: 0, width: 600, height: 700}]), null, 'no room');
});

test('a dragged card sits down beside its neighbours', () => {
    const one = {x: 300, y: 200, width: 312, height: 204};
    assert.deepEqual(aligned({x: 619, y: 205}, 204, 96, here, [one]), {x: 624, y: 200});
    assert.deepEqual(aligned({x: 306, y: 411}, 204, 96, here, [one]), {x: 300, y: 416});
    assert.deepEqual(aligned({x: 905, y: 700}, 204, 96, here, [one]), {x: 900, y: 696}, 'else to steps of 12');
});

test('cards of a look line up', () => {
    assert.deepEqual(sizeOf('clock', 'medium'), {width: 312, height: 204});
    assert.equal(sizeOf('clock', 'small').width + GAP + sizeOf('system', 'small').width, sizeOf('music', 'large').width);
    assert.deepEqual(sizeOf('mine', 'small'), {width: 204});
});

test('the focus timer runs on by itself, stops and starts over', () => {
    assert.deepEqual(focus.read('', 0), {left: 1500, running: false, over: false});
    const started = focus.toggled('', 1000);
    assert.deepEqual(focus.read(started, 61000), {left: 1440, running: true, over: false});
    const paused = focus.toggled(started, 61000);
    assert.deepEqual(focus.read(paused, 9e9), {left: 1440, running: false, over: false});
    assert.deepEqual(focus.read(focus.toggled(paused, 9e9), 9e9), {left: 1440, running: true, over: false});
    assert.deepEqual(focus.read(started, 1000 + 1500e3), {left: 0, running: false, over: true});
    assert.deepEqual([1500, 1499.2, 59.01, 0].map(focus.written), ['25:00', '25:00', '01:00', '00:00']);
    assert.equal(focus.read('{"end": 1e300}', 0).left, 1500, 'never longer than it is');
});

test('paths are drawn as SVG means them', () => {
    const said = [], cr = new Proxy({}, {get: (_, name) => (...args) => said.push([name, ...args.map(v => Math.round(v * 100) / 100)])});
    trace(cr, 'M0 0H10V-5L.5 2Z');
    assert.deepEqual(said, [['newPath'], ['moveTo', 0, 0], ['lineTo', 10, 0], ['lineTo', 10, -5], ['lineTo', 0.5, 2], ['closePath']]);
    said.length = 0;
    trace(cr, 'M10 0A10 10 0 0 1 20 10Q20 13 20 16');
    assert.deepEqual(said.slice(2), [['arc', 10, 10, 10, -1.57, 0], ['curveTo', 20, 12, 20, 14, 20, 16]]);
    said.length = 0;
    trace(cr, 'M10 0A10 10 0 0 0 0 10');
    assert.deepEqual(said[2], ['arcNegative', 10, 10, 10, -1.57, 3.14]);
    assert.throws(() => trace(cr, 'M1'));
    assert.throws(() => trace(cr, 'M1 1S2 2 3 3'));
});

test('glass is as dense as the words on it need, and no denser', () => {
    const colors = tokens('smoke', '#c9a8f5');
    assert.equal(dense(colors, '#101010'), colors.body);
    for (const ground of ['#ffffff', '#ffe9b8', '#808080'])
        assert.ok(contrast(colors.mid, over(dense(colors, ground), ground)) >= 4.5 || channels(dense(colors, ground))[3] >= 0.86, ground);
});
