import test from 'node:test';
import assert from 'node:assert/strict';
import {fitted, position} from '../extensions/deskwidgets@local/positions.js';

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
