// Venom's island: how the web line travels. No GNOME in here.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Barbs} from '../extensions/parasite@local/venom/reach.js';
import {FULL, NORMAL, Web, isPanel, skyFrom} from '../extensions/parasite@local/venom/web.js';

const run = (web, seconds, dt = 1 / 60) => {
    let t = 0;
    while (t < seconds && web.step(dt * NORMAL))
        t += dt;
    return t;
};
const box = {width: 900, height: 660, pill: 180, bar: 30};

test('opens in the time the island takes today, and rests', () => {
    const web = new Web(box);
    web.open();
    const t = run(web, 3);
    assert.ok(t > 0.55 && t < 0.68, `${t}`);
    assert.equal(web.front, FULL);
    assert.equal(web.step(0.01), false);
});

test('closes to nothing, sooner than it opens', () => {
    const web = new Web(box);
    web.open();
    run(web, 3);
    web.close();
    const t = run(web, 3);
    assert.ok(t > 0.2 && t < 0.55, `${t}`);
    assert.equal(web.front, 0);
});

test('turned round midway it carries on from where it is, with the same web', () => {
    const web = new Web(box);
    web.open();
    run(web, 0.3);
    const {front, seed} = web;
    assert.ok(front > 0.2 && front < FULL);
    web.close();
    web.step(1 / 60);
    assert.ok(web.front < front && front - web.front < 0.2);
    run(web, 0.05);
    const back = web.front;
    web.open();
    web.step(1 / 60);
    assert.ok(web.front >= back && web.front - back < 0.2);
    assert.equal(web.seed, seed);
});

test('never the same twice', () => {
    const web = new Web(box);
    web.open();
    const {seed} = web;
    run(web, 3);
    web.close();
    run(web, 3);
    web.open();
    assert.notEqual(web.seed, seed);
});

test('the same frame rate or not, it ends in the same place', () => {
    for (const dt of [1 / 144, 1 / 60, 1 / 20]) {
        const web = new Web(box);
        web.open();
        const t = run(web, 3, dt);
        assert.ok(Math.abs(t - 0.617) < 0.07, `${dt}: ${t}`);
    }
});

test('five lines reach the edges of the panel, whatever its size', () => {
    for (const [width, height] of [[900, 660], [420, 220]]) {
        const lines = new Web({...box, width, height}).lines;
        assert.equal(lines.length, 5);
        for (const {from, to} of lines) {
            assert.ok(Math.abs(from[0]) <= 90 && from[1] <= 30);
            assert.ok(Math.abs(to[0]) >= width / 2 || to[1] >= height, `${to}`);
        }
        assert.ok(lines.every((l, i) => !i || l.angle > lines[i - 1].angle));
    }
});

test('only a real panel gets the web', () => {
    assert.ok(isPanel({width: 900, height: 660}, 1));
    assert.ok(isPanel({width: 1800, height: 1320}, 2));
    assert.ok(!isPanel({width: 180, height: 30}, 1));
    assert.ok(!isPanel({width: 420, height: 96}, 1));
    assert.ok(isPanel({width: 600, height: 200}, 1));
    assert.ok(!isPanel({width: 560, height: 220}, 1));
    assert.ok(!isPanel({width: 600, height: 400}, 2));
    assert.ok(!isPanel({}, 1));
});

test('the wallpaper as a few colours, with rows that are padded and with see-through', () => {
    const bytes = new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255, 9, 9, 0, 0, 255, 255, 51, 51, 51, 255, 9, 9]);
    const near = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-6));
    near(skyFrom({bytes, width: 2, height: 2, stride: 10, channels: 4}), [1, 0, 0, 0, 1, 0, 0, 0, 1, 0.2, 0.2, 0.2]);
});

test('barbs reach after the pointer, never past it, and are gone within two seconds', () => {
    const barbs = new Barbs(180);
    let far = 0, t = 0;
    for (; barbs.step(1 / 60, [40, 90]) && t < 5; t += 1 / 60)
        far = Math.max(far, ...barbs.tips.map(({x, y}) => Math.hypot(x, y)));
    assert.ok(far > 25 && far < 110, `${far}`);
    assert.ok(t > 0.5 && t < 2, `${t}`);
    assert.ok(barbs.tips.every(({x, y}) => Math.hypot(x, y) < 1));
});

test('barbs leave a pointer alone that is far away', () => {
    const barbs = new Barbs(180);
    for (let i = 0; i < 40; i++)
        barbs.step(1 / 60, [700, 600]);
    assert.ok(barbs.tips.every(({x, y}) => Math.hypot(x, y) < 1));
});
