// SPDX-License-Identifier: GPL-3.0-or-later
// A panel the web makes on the desktop: from any side, at any moment, there and back.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Grown, LINES, TIES, wayIn} from '../extensions/parasite@local/venom/grown.js';
import {FULL} from '../extensions/parasite@local/venom/web.js';

const made = (from = [-223, 40], out = [1, 0], [w, h] = [330, 200]) => {
    const web = new Grown();
    web.lay(w, h, from, out);
    return web;
};
const run = (web, seconds, each = () => {}) => {
    let t = 0;
    while (t < seconds && web.step(1 / 60)) {
        t += 1 / 60;
        each(web, t);
    }
    return t;
};
const sound = web => web.cords().flat(2).concat(web.lines.flatMap(l => [...l.from, ...l.to, l.angle, l.door])).every(Number.isFinite);

test('there in about half a second, back sooner, and then still', () => {
    const web = made();
    web.rise();
    const there = run(web, 3);
    assert.ok(there > 0.4 && there < 0.65, `${there}`);
    assert.equal(web.front, FULL);
    assert.equal(web.cords().length, 0);
    web.sink();
    const back = run(web, 3);
    assert.ok(back > 0.15 && back < there, `${back}`);
    assert.equal(web.front, 0);
    assert.equal(web.step(0.1), false);
});

test('turned round midway, as often as you like, it goes on from where it is', () => {
    const web = made();
    web.rise();
    for (const turn of ['sink', 'rise', 'sink', 'rise']) {
        run(web, web.up ? 0.22 : 0.06);
        const {front, seed} = web;
        web[turn]();
        assert.equal(web.front, front);
        web.step(1 / 60);
        assert.ok(Math.abs(web.front - front) < 0.35);
        assert.equal(web.seed, seed);
    }
});

test('from every side the lines end on the edges of the panel', () => {
    for (const [from, out] of [[[-223, 40], [1, 0]], [[223, 40], [-1, 0]], [[20, 700], [0, -1]], [[20, -300], [0, 1]], [null, [0, -1]]]) {
        const web = made(from, out), [ox, oy] = out;
        assert.equal(web.lines.length, LINES);
        for (const {to: [x, y]} of web.lines) {
            const p = [web.root[0] + oy * x + ox * y, web.root[1] - ox * x + oy * y];
            assert.ok(Math.abs(p[0]) <= 165.01 && p[1] >= -0.01 && p[1] <= 200.01, `${out}: ${p}`);
        }
        web.rise();
        run(web, 1, () => assert.ok(sound(web) && web.cords().length <= TIES));
        web.sink();
        run(web, 1, () => assert.ok(sound(web) && web.cords().length <= TIES));
    }
});

test('from far away it climbs up its lines, from nearby it hangs by three cords, from its own edge by none', () => {
    for (const [from, out, most] of [[[20, 700], [0, -1], LINES], [[-223, 40], [1, 0], 3], [null, [0, -1], 0], [[0, 100], [0, 1], 0]]) {
        const web = made(from, out);
        let seen = 0;
        web.rise();
        run(web, 0.2, () => (seen = Math.max(seen, web.cords().length)));
        assert.equal(seen, most, `${from}`);
    }
});

test('another size on the way keeps what was thrown', () => {
    const web = made();
    web.rise();
    run(web, 0.2);
    const {seed, front} = web, out = web.lines.map(line => line.out);
    web.lay(330, 320, [-223, 40], [1, 0]);
    assert.deepEqual([web.seed, web.front, web.lines.map(line => line.out)], [seed, front, out]);
    assert.ok(sound(web));
});

test('already there it is dry, and nothing has no size', () => {
    const web = made();
    web.put();
    assert.equal(web.step(1 / 60), false);
    assert.equal(web.calm, 1);
    const none = made([0, 0], [1, 0], [1, 1]);
    none.rise();
    run(none, 1, () => assert.ok(sound(none)));
});

test('the way in is from the side one comes from', () => {
    const box = [100, 100, 200, 100];
    assert.deepEqual(wayIn(box, [40, 150]), [1, 0]);
    assert.deepEqual(wayIn(box, [400, 150]), [-1, 0]);
    assert.deepEqual(wayIn(box, [150, 900]), [0, -1]);
    assert.deepEqual(wayIn(box, [150, 20]), [0, 1]);
    assert.deepEqual(wayIn(box, [110, 150]), [1, 0]);
});

test('going down, the lines hold it in what is left of it, and let go when it is gone', () => {
    const web = made([20, 700], [0, -1]);
    web.put();
    web.sink();
    let last = Infinity, seen = 0;
    run(web, 1, () => {
        const cords = web.cords();
        if (web.front > 0.85 || web.grip < 1 || !web.flow || !cords.length)
            return;
        const wide = Math.max(...cords.map(([[, , x]]) => Math.abs(x)));
        assert.ok(wide <= last + 0.5, `wider again: ${wide} after ${last}`);
        if (web.flow > 0.15) {
            seen++;
            assert.ok(cords.every(([[, , x, y]]) => y > 0 && Math.abs(x) <= Math.max(...web.sides) * (0.16 + 0.84 * web.flow / 0.62)), `beside the goo at ${web.flow}`);
        }
        last = wide;
    });
    assert.ok(seen > 2 && last < 25, `${seen}, ${last}`);
});
