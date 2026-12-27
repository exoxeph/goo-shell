// Venom's taskbar previews: how far the pulled goo is, there and back and turned round midway. No GNOME in here.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DOWN, UP, Pull} from '../extensions/parasite@local/venom/stretch.js';

const TOP = 1155, MARGIN = 8, SMALL = [128, 962, 236, 168], WIDE = [300, 962, 1300, 168];
const make = (panel = SMALL, root = 246) => {
    const pull = new Pull(() => 0.5);
    pull.lay({root, panel, top: TOP});
    pull.open();
    return pull;
};
const run = (pull, seconds, seen = () => 0, each = () => {}) => {
    let t = 0, going = true;
    while (going && t < seconds - 1e-9) {
        going = pull.step(1 / 60, seen(t));
        each(pull);
        t += 1 / 60;
    }
    return {t, going};
};
const near = (a, b, by, name) => assert.ok(Math.abs(a - b) <= by, `${name}: ${a}, not ${b}`);

test('it opens in its time, and then nothing changes any more', () => {
    const pull = make(), {t, going} = run(pull, 3);
    assert.ok(!going && t <= UP + 0.03, `${t}`);
    assert.equal(pull.contents, 1);
    const still = JSON.stringify(pull.uniforms());
    assert.equal(pull.step(1 / 60, 1), false);
    assert.equal(JSON.stringify(pull.uniforms()), still);
    pull.uniforms().panel.forEach((v, i) => near(v, SMALL[i], 0.01, 'the panel'));
});

test('the pictures never show outside the goo', () => {
    for (const panel of [SMALL, WIDE]) {
        run(make(panel), 3, () => 0, pull => {
            if (pull.contents < 0.08)
                return;
            const [x, y, w, h] = pull.uniforms().panel, by = 1.5;
            assert.ok(x <= panel[0] + MARGIN + by && y <= panel[1] + MARGIN + by && x + w >= panel[0] + panel[2] - MARGIN - by && y + h >= panel[1] + panel[3] - MARGIN - by, `${panel[2]} wide, ${pull.t}: ${[x, y, w, h]}`);
        });
    }
});

test('it goes back quicker, after the pictures are gone, and ends inside the bar', () => {
    const pull = make();
    run(pull, 3);
    pull.close();
    for (let i = 0; i < 30; i++)
        assert.ok(pull.step(1 / 60, 0.6));
    pull.uniforms().panel.forEach((v, i) => near(v, SMALL[i], 0.6, 'it waits for the pictures'));
    const {t, going} = run(pull, 3);
    assert.ok(!going && t < DOWN + 0.03 && DOWN < UP, `${t}`);
    assert.ok(pull.gone);
    assert.ok(pull.uniforms().panel[1] > TOP);
});

test('turned round at any point, nothing jumps', () => {
    for (let at = 1; at < 40; at++) {
        for (const back of [2, 8, 15]) {
            const pull = make();
            let last = null, most = 0;
            const watch = () => {
                const now = pull.uniforms().panel;
                if (last)
                    most = Math.max(most, ...now.map((v, i) => Math.abs(v - last[i])));
                last = now;
            };
            run(pull, at / 60, () => 0, watch);
            pull.close();
            watch();
            run(pull, back / 60, () => 0, watch);
            pull.open();
            watch();
            const {going} = run(pull, 3, () => 0, watch);
            assert.ok(!going && pull.contents === 1);
            assert.ok(most < 62, `closed after ${at}, opened after ${back}: ${most}`);
        }
    }
});

test('on to another app: the panel is where it is told, the foot follows, the pictures stay', () => {
    const pull = make();
    run(pull, 3);
    pull.lay({root: 460, panel: [300, 962, 320, 168], top: TOP});
    assert.deepEqual(pull.uniforms().panel, [300, 962, 320, 168]);
    near(pull.uniforms().neck[0], 246, 1, 'the foot');
    const {t} = run(pull, 3, () => 1, () => assert.equal(pull.contents, 1));
    assert.ok(t < 0.7, `${t}`);
    near(pull.uniforms().neck[0], 460, 0.5, 'the foot');
});

test('what is pulled stays under its panel, at the edge of the screen and under a wide one', () => {
    for (const [root, panel] of [[34, [2, 962, 236, 168]], [80, [2, 962, 1300, 168]], [900, WIDE], [1880, [1682, 962, 236, 168]]]) {
        const pull = make(panel, root);
        run(pull, 3);
        const [foot, middle, half] = pull.uniforms().neck;
        assert.ok(middle - half >= panel[0] && middle + half <= panel[0] + panel[2], `${middle} ${half}`);
        assert.ok(half <= 125 && Math.abs(middle - foot) <= 100, `${foot} to ${middle}, ${half}`);
    }
});
