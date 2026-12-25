import test from 'node:test';
import assert from 'node:assert/strict';
import {fitted, freeSpot, iconCells, position} from '../extensions/deskwidgets@local/positions.js';

const area = {width: 1366, height: 720};
const wifi = {x: 942, y: 16, width: 416, height: 440};
const spot = (coords, others, width = 416, height = 360) =>
    fitted(coords, position(coords, area.width - width, area.height - height), width, height, area, others, 'updates');
const covers = (a, b) => a.x < b.x + b.width && a.x + 416 > b.x && a.y < b.y + b.height && a.y + 360 > b.y;

test('a card pushed onto another by a small screen moves to a free spot', () => {
    const at = spot({x: 1472, y: 576}, [wifi]);
    assert.ok(!covers(at, wifi));
    assert.ok(at.x >= 0 && at.y >= 0 && at.x + 416 <= area.width && at.y + 360 <= area.height);
});

test('cards you put over each other stay where they are', () => {
    assert.deepEqual(spot({x: 900, y: 100}, [wifi]), {x: 900, y: 100});
});

test('a card pushed inside the screen without covering anything keeps that place', () => {
    assert.deepEqual(spot({x: 1472, y: 576}, []), {x: 950, y: 360});
});

test('cards keep clear of the desktop pods on the left edge', () => {
    assert.equal(position({x: 16, y: 100}, 900, 300, false, 72).x, 72);
    assert.equal(position({x: 300, y: 100}, 900, 300, false, 72).x, 300);
    assert.equal(position({x: 16, y: 100}, 40, 300, false, 72).x, 40, 'a card as wide as the screen still fits on it');
    for (const type of ['wifi', 'clock', 'today', 'sticky'])
        assert.ok(freeSpot(416, 360, {...area, left: 72}, [], type).x >= 72, type);
    assert.equal(freeSpot(416, 360, area, [], 'wifi').x, 48, 'without pods nothing changes');
});

test('a card makes room when its neighbour was moved off the pods', () => {
    const wifiMoved = {x: 72, y: 64, width: 432, height: 440, was: {x: 48, y: 64}};
    const at = spot({x: 496, y: 64}, [wifiMoved]);
    assert.deepEqual(at, {x: 520, y: 64});
    assert.deepEqual(spot({x: 100, y: 64}, [wifiMoved]), {x: 100, y: 64}, 'already over it before: your choice');
    const narrow = fitted({x: 496, y: 64}, {x: 496, y: 64}, 416, 180, {width: 930, height: 720}, [wifiMoved], 'updates');
    assert.ok(narrow.y >= 64 + 440 && narrow.x + 416 <= 930, 'no room beside it: a free spot');
});

test('a new card keeps off the desktop icons, from whichever corner they start', () => {
    for (const corner of ['top-left', 'top-right', 'bottom-left', 'bottom-right']) {
        for (const [width, height] of [[1366, 720], [1920, 1010]]) {
            const icons = iconCells(width, height, 9, 'standard', corner);
            assert.equal(icons.length, 9);
            assert.ok(icons.every(r => r.x >= 0 && r.y >= 0 && r.x + r.width <= width + 1 && r.y + r.height <= height + 1));
            for (const type of ['clock', 'weather', 'updates', 'system']) {
                const at = freeSpot(416, 360, {width, height, icons: () => icons}, [], type);
                assert.ok(!icons.some(r => at.x < r.x + r.width && at.x + 416 > r.x && at.y < r.y + r.height && at.y + 360 > r.y),
                    `${type} at ${at.x},${at.y} with icons from ${corner} on ${width}`);
            }
        }
    }
});

test('a desktop full of icons still gets its card', () => {
    const icons = iconCells(1366, 720, 500, 'small', 'top-left');
    assert.deepEqual(freeSpot(416, 360, {...area, icons: () => icons}, [], 'updates'), freeSpot(416, 360, area, [], 'updates'));
});

test('a card pushed inside a small screen does not land on the desktop icons', () => {
    const icons = iconCells(1366, 720, 1, 'standard', 'bottom-right');
    const at = fitted({x: 1472, y: 496}, {x: 950, y: 360}, 416, 360, {...area, icons: () => icons}, [], 'updates');
    assert.ok(at.x + 416 <= icons[0].x || at.y + 360 <= icons[0].y, `at ${at.x},${at.y}`);
});
