import test from 'node:test';
import assert from 'node:assert/strict';
import {body, seat, seats, shown} from '../extensions/goocat@local/seats.js';

const room = {x: 160, y: 80, width: 3680, height: 2200}, unit = 2.7;
const apart = (a, b) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
const wifi = {id: 'wifi', type: 'wifi', x: 2944, y: 100, width: 864, height: 860}, updates = {id: 'up', type: 'updates', x: 2944, y: 1220, width: 864, height: 920};
const yarn = {id: 'yarn', type: 'yarn', x: 160, y: 190, width: 416, height: 360};

test('on top where there is room, beside a card right under the top bar', () => {
    const all = seats([wifi, updates, yarn], {room, unit});
    assert.deepEqual(all.map(s => s.on), ['floor', 'top', 'floor']);
    for (const s of all) {
        const me = body(s, unit);
        assert.ok(me.x >= room.x && me.y >= room.y && me.x + me.width <= room.x + room.width);
        assert.ok([wifi, updates, yarn].every(c => apart(me, c) || (c.id === s.id && s.on === 'top')), s.id);
    }
});
test('it may walk along the top, and no further than the card', () => {
    const s = seat(updates, {cards: [wifi, updates], room, unit});
    assert.ok(s.from < s.x && s.to >= s.x && s.from >= updates.x && s.to <= updates.x + updates.width);
});
test('furniture is sat in', () => {
    const bed = {id: 'b', type: 'bed', x: 1000, y: 1000, width: 416, height: 260, seat: {x: 200, y: 180}};
    const s = seat(bed, {cards: [bed], room, unit});
    assert.deepEqual([s.on, s.x, s.y], ['inside', 1200, 1180]);
});
test('not under a window, nor on the desktop icons', () => {
    const full = {x: 0, y: 0, width: 3840, height: 2400};
    assert.deepEqual(seats([wifi, updates, yarn], {room, unit, windows: [full]}), []);
    const over = seat(updates, {cards: [updates], room, unit, blocked: [{x: 2900, y: 1000, width: 500, height: 215}]});
    assert.ok(over.on === 'top' && body(over, unit).x >= 3400);
});
test('a card walled in has no seat', () => {
    const tight = [{id: 'a', type: 'a', x: 160, y: 80, width: 3680, height: 2200}];
    assert.deepEqual(seats(tight, {room, unit}), []);
});
test('how much can be seen', () => {
    const r = {x: 0, y: 0, width: 100, height: 100};
    assert.equal(shown(r, []), 1);
    assert.equal(shown(r, [{x: 0, y: 0, width: 50, height: 100}]), 0.5);
});
test('on a frame it stands on the line, and beside what has no edge', () => {
    const frame = {...updates, top: 18}, bare = {...updates, bare: true};
    assert.equal(seat(frame, {cards: [frame], room, unit}).y, seat(updates, {cards: [updates], room, unit}).y + 18);
    assert.equal(seat(bare, {cards: [bare], room, unit}).on, 'floor');
});
