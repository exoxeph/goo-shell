import test from 'node:test';
import assert from 'node:assert/strict';
import {Ball} from '../extensions/deskwidgets@local/yarn/ball.js';

const room = {x: 0, y: 70, width: 3840, height: 2230};
const walls = [{x: 100, y: 200, width: 860, height: 500}, {x: 2800, y: 200, width: 860, height: 900}, {x: 1000, y: 200, width: 420, height: 420},
    {x: 2800, y: 1130, width: 416, height: 300}];
const make = (x, y, over = {}) => Object.assign(new Ball(x, y, 44), {room, walls, ...over});
const inside = (ball, slack = 0.5) => {
    const {x, y, r} = ball;
    if (x < room.x + r - slack || x > room.x + room.width - r + slack || y < room.y + r - slack || y > room.y + room.height - r + slack)
        return 'outside the room';
    for (const w of ball.walls) {
        const dx = x - Math.max(w.x, Math.min(w.x + w.width, x)), dy = y - Math.max(w.y, Math.min(w.y + w.height, y));
        if (Math.hypot(dx, dy) < r - slack)
            return `in the wall at ${w.x},${w.y}`;
    }
    return null;
};
let seed = 7;
const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;

test('it never ends up in a wall, however hard it is thrown', () => {
    for (let i = 0; i < 2000; i++) {
        const ball = make(1900, 1700), a = random() * Math.PI * 2, v = 500 + random() * 17500;
        ball.throw(Math.cos(a) * v, Math.sin(a) * v);
        for (let f = 0; f < 60; f++) {
            ball.step(1 / 60);
            assert.equal(inside(ball), null, `throw ${i} frame ${f}`);
        }
    }
});
test('it always comes to rest', () => {
    for (let i = 0; i < 100; i++) {
        const ball = make(1900, 1700), a = random() * Math.PI * 2;
        ball.throw(Math.cos(a) * 9000, Math.sin(a) * 9000);
        let s = 0;
        while (!ball.still && s < 20)
            s += ball.step(1 / 60) ?? 1 / 60;
        assert.ok(s < 6, `${s} s`);
    }
});
test('it bounces back off a widget, slower than it came', () => {
    const ball = make(1700, 400, {walls: [walls[2]]});
    ball.throw(-3000, 0);
    for (let i = 0; i < 20; i++)
        ball.step(1 / 60);
    assert.ok(ball.vx > 0 && ball.vx < 3000);
    assert.ok(Math.abs(ball.vy) < 1);
});
test('a corner sends it off both ways', () => {
    const ball = make(1420 + 200, 620 + 200, {walls: [walls[2]]});
    ball.throw(-2000, -2000);
    for (let i = 0; i < 20; i++)
        ball.step(1 / 60);
    assert.ok(ball.vx > 0 && ball.vy > 0);
});
test('a widget put on top of it pushes it out, by the nearest side', () => {
    const ball = make(1900, 1700);
    ball.walls = [...walls, {x: 1880, y: 1400, width: 800, height: 600}];
    ball.free();
    assert.equal(inside(ball), null);
    assert.ok(ball.x < 1880 && Math.abs(ball.y - 1700) < 1);
});
test('it is not squeezed into a gap that is too narrow for it', () => {
    const ball = make(3000, 1115);      // 30 px between two widgets, the ball is 88
    ball.free();
    assert.equal(inside(ball), null);
});
test('it turns the way it rolls', () => {
    const ball = make(1900, 1700);
    ball.throw(1000, 0);
    ball.step(1 / 60);
    assert.ok(ball.angle > 0);
});
test('no room at all: it stays where it is and rests', () => {
    const ball = make(1900, 1700, {walls: [{x: -100, y: -100, width: 5000, height: 5000}]});
    ball.throw(1000, 0);
    ball.free();
    ball.step(1 / 60);
    assert.ok(Number.isFinite(ball.x) && ball.still);
});
