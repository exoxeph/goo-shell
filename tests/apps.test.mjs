// Venom's app windows: how far the goo is, up and down and turned round midway. No GNOME in here.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DOWN, OUT, SWAY, UP, WET, Short} from '../extensions/parasite@local/venom/apps.js';

const make = () => {
    const web = new Short();
    web.lay(1100, 640, [-520, 700]);
    return web;
};
const until = (web, seconds) => {
    let t = 0, going = true;
    while (going && t < seconds - 1e-9) {
        going = web.step(1 / 60);
        t += 1 / 60;
    }
    return {t, going};
};
// the last place the goo gets to is the far corner
const dry = web => front(web) >= Math.min(OUT, 0.8 * Math.SQRT2 + SWAY + WET * web.band) - 1e-6;
const front = web => web.uniforms().run[0];
const threads = web => web.uniforms().run[3];

test('it comes up in its time and ends with the whole window dry', () => {
    const web = make(), {t, going} = until(web, 3);
    assert.ok(!going && t <= UP + 0.02 && t > UP - 0.09, `${t}`);
    assert.ok(dry(web));
    assert.equal(web.calm, 1);
    assert.equal(threads(web), 0);
});

test('it goes down in its time, quicker, and ends with nothing', () => {
    const web = make();
    until(web, 3);
    const was = front(web);
    web.sink();
    assert.ok(Math.abs(front(web) - was) < 0.01, 'it starts from the whole window');
    const {t, going} = until(web, 3);
    assert.ok(!going && t < DOWN + 0.03 && t > DOWN - 0.08 && DOWN < UP, `${t}`);
    assert.equal(front(web), 0);
    assert.equal(web.calm, 0);
});

test('turned round at any moment, neither the goo nor its threads jump, and it still ends', () => {
    for (let at = 1; at < UP * 60; at++) {
        const web = make();
        until(web, at / 60);
        const was = front(web);
        web.sink();
        assert.ok(Math.abs(front(web) - was) < 0.01, `down after ${at} frames: ${was} ${front(web)}`);
        assert.ok(!until(web, 3).going);
    }
    for (let at = 1; at < DOWN * 60; at++) {
        const web = make();
        until(web, 3);
        web.sink();
        until(web, at / 60);
        const was = front(web);
        web.rise();
        assert.ok(Math.abs(front(web) - was) < 0.01, `up after ${at} frames: ${was} ${front(web)}`);
        assert.ok(!until(web, 3).going);
        assert.ok(dry(web));
    }
});

test('the threads stick to the bottom edge, near the icon but never at a corner', () => {
    for (const x of [-3000, -520, 0, 180, 2500]) {
        const web = new Short();
        web.lay(1100, 640, [x, 700]);
        until(web, 0.12);
        const {ends, run} = web.uniforms();
        assert.equal(run[3], 3);
        for (let i = 0; i < 3; i++) {
            assert.deepEqual(ends.slice(i * 4, i * 4 + 2), [x, 700]);
            assert.ok(Math.abs(ends[i * 4 + 2]) < 550 && ends[i * 4 + 3] <= 640 && ends[i * 4 + 3] > 630, `${ends}`);
        }
        assert.ok(run[2] >= 550 && run[2] < 1100, `it reaches the far side: ${run[2]}`);
    }
});

test('an icon that is not under the window: it wells up from the bottom edge, without threads', () => {
    const web = new Short();
    web.lay(1100, 640, null);
    until(web, 0.12);
    assert.equal(threads(web), 0);
    assert.ok(front(web) > 0);
});

test('a maximised window: the wet band is no wider to look at, and all of it is dry at the end', () => {
    const web = new Short(), small = make();
    web.lay(1920, 1118, [-880, 1142]);
    const {t} = until(web, 3);
    assert.ok(web.band * 1118 <= small.band * 640 + 1 && dry(web) && web.calm === 1 && t < UP, `${web.band} ${t}`);
});
