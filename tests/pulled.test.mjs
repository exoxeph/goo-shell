// SPDX-License-Identifier: GPL-3.0-or-later
// Previews pulled out of the taskbar whole: there and back, turned round, and never a number that is none.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DOWN, Pulled, TIES, UP} from '../extensions/parasite@local/venom/pulled.js';

const [ROOT, PANEL, TOP] = [460, [300, 962, 320, 168], 1160];
const made = () => {
    const pull = new Pulled();
    pull.lay({root: ROOT, panel: PANEL, top: TOP});
    return pull;
};
const run = (pull, seconds, each = () => {}) => {
    let t = 0;
    while (t < seconds && pull.step(1 / 120, 0)) {
        t += 1 / 120;
        each(pull, t);
    }
    return t;
};

test('comes out of the bar at the app, and ends exactly where the previews are', () => {
    const pull = made();
    pull.open();
    const [x, y, w] = pull.place;
    assert.ok(x > ROOT - 40 && x + w < ROOT + 40 && y > PANEL[1]);
    const t = run(pull, 2);
    assert.ok(t > 0.3 && t < 0.42, `${t}`);
    assert.ok(pull.there);
    pull.place.forEach((v, i) => assert.ok(Math.abs(v - PANEL[i]) < 1e-9));
    assert.equal(pull.uniforms().list.length, 0);
});

test('back into the bar, sooner', () => {
    const pull = made();
    pull.open();
    run(pull, 2);
    pull.close();
    const t = run(pull, 2);
    assert.ok(t < UP && pull.gone && !pull.far);
});

test('turned round anywhere it goes on from where it is', () => {
    const pull = made();
    pull.open();
    for (const way of ['close', 'open', 'close']) {
        run(pull, 0.13);
        const {far, place} = pull;
        pull[way]();
        assert.ok(Math.abs(pull.far - far) < 1e-9);
        pull.place.forEach((v, i) => assert.ok(Math.abs(v - place[i]) < 1e-6));
    }
});

test('on the way back it waits for the pictures to go, but not for long', () => {
    const pull = made();
    pull.open();
    run(pull, 2);
    pull.close();
    for (let i = 0; i < 60; i++)
        pull.step(1 / 120, 1);
    assert.ok(pull.far > 0.7 && pull.t < DOWN);
    pull.step(1 / 60, 0);
    assert.ok(pull.t > 0.07);
});

test('the strands tear one after the other, and all numbers are numbers', () => {
    for (const panel of [PANEL, [0, 960, 1900, 180], [300, 962, 0, 0]]) {
        const pull = new Pulled(), counts = new Set();
        pull.lay({root: ROOT, panel, top: TOP});
        pull.open();
        const sound = () => {
            const {list, ...rest} = pull.uniforms();
            assert.ok(list.length <= 2 * TIES && [...list.flat(2), ...Object.values(rest).flat()].every(Number.isFinite));
            counts.add(list.length);
        };
        run(pull, 2, sound);
        pull.close();
        run(pull, 2, sound);
        assert.ok(counts.size > 2);
    }
});
