// Venom's Alt+Tab: where the windows go. No GNOME in here.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ARMS, Grab, MOST} from '../extensions/parasite@local/venom/grab.js';

const shapes = [[420, 110, 1100, 640], [170, 440, 760, 564], [1290, 420, 330, 454], [0, 0, 1920, 1168], [600, 300, 420, 180]];
const list = n => Array.from({length: n}, (_, i) => ({id: i, home: shapes[i % 5], hidden: i % 6 === 5}));
const run = (grab, limit = 5) => {
    let t = 0;
    while (t < limit && grab.step(1 / 60))
        t += 1 / 60;
    return t;
};
const up = (n, width = 1920, height = 1200) => {
    const grab = new Grab(width, height);
    grab.set(list(n));
    grab.choose(Math.min(1, n - 1));
    return grab;
};

test('any number of windows fits the monitor, whichever is chosen, and none covers another', () => {
    for (const [width, height] of [[1920, 1200], [1366, 768], [1080, 1920], [3440, 1440]]) {
        for (let n = 1; n <= MOST; n++) {
            const grab = up(n, width, height);
            for (let chosen = 0; chosen < n; chosen++) {
                grab.choose(chosen);
                run(grab);
                const boxes = grab.held.map(({at}) => at);
                for (const [i, [x, y, w, h]] of boxes.entries()) {
                    assert.ok(x >= 0 && y >= 30 && x + w <= width && y + h <= height - 30, `${n} on ${width}: ${[x, y, w, h]}`);
                    assert.ok(boxes.every(([a, b, c, d], k) => k === i || a >= x + w || a + c <= x || b >= y + h || b + d <= y), `${n}: one over another`);
                }
            }
        }
    }
});

test('up in about a third of a second, down again, then done', () => {
    const grab = up(3);
    const t = run(grab);
    assert.ok(t > 0.3 && t < 0.8, `${t}`);
    assert.equal(grab.step(1 / 60), false);
    assert.ok(grab.held[1].big === 1 && grab.held[1].at[2] > grab.held[0].at[2] * 0.8);
    grab.letGo();
    assert.ok(!grab.done);
    run(grab);
    assert.ok(grab.done);
    assert.deepEqual(grab.held.map(({at}) => at.map(Math.round)), shapes.slice(0, 3));
});

test('no window is held larger than it is, unless it is chosen', () => {
    const grab = up(5);
    run(grab);
    assert.ok(grab.held[4].at[3] <= 180);
});

test('one that goes makes the others move over, not jump', () => {
    const grab = up(4);
    run(grab);
    const before = grab.held.map(({at}) => at);
    grab.set(list(4).filter(({id}) => id !== 0));
    grab.choose(0);
    grab.held.forEach(({at}, i) => at.forEach((v, k) => assert.ok(Math.abs(v - before[i + 1][k]) < 1, `${v} ${before[i + 1][k]}`)));
    run(grab);
    assert.ok(Math.abs(grab.held[0].at[0] - before[1][0]) > 5);
});

test('its numbers always have the size the shader asks for', () => {
    for (const n of [1, 3, MOST]) {
        const grab = up(n);
        for (let i = 0; i < 60; i++) {
            const {holds, grips, ends, ways} = grab.uniforms();
            assert.deepEqual([holds.length, grips.length, ends.length, ways.length], [MOST * 4, MOST * 2, ARMS * 4, ARMS * 4]);
            assert.ok([...holds, ...grips, ...ends, ...ways].every(Number.isFinite));
            grab.step(1 / 60);
        }
    }
});
