// Venom's dialogs: a drop falls from the island on its neck, spreads into the box and lets go; turned round at any moment.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {BACK, LONG, Tar} from '../extensions/parasite@local/venom/tar.js';

const STEP = 1 / 120;
const run = (tar, seconds, each = () => {}) => {
    let t = 0, going = true;
    for (; going && t < seconds - 1e-9; t += STEP) {
        going = tar.step(STEP);
        each(t);
    }
    return {t, going};
};
const make = (width = 469, height = 175, source = [0, -486]) => {
    const tar = new Tar();
    tar.lay(width, height, source);
    return tar;
};
const middle = ({body: [x, y, w, h]}) => [x + w / 2, y + h / 2];

test('falls, spreads into exactly the box, dry, and nothing is left hanging', () => {
    const tar = make();
    assert.ok(tar.bare && !tar.opening);
    tar.open();
    const {t, going} = run(tar, 4), {body, more: [, wet], count} = tar.uniforms();
    assert.ok(!going && t > LONG - 0.03 && t < LONG + 0.2, `${t}`);
    assert.deepEqual(body.map(v => Math.round(v * 100) / 100), [-234.5, 0, 469, 175]);
    assert.ok(wet === 0 && count === 0);
    tar.close();
    const back = run(tar, 4);
    assert.ok(!back.going && tar.bare && back.t < BACK + 0.03 && BACK < LONG);
    assert.equal(tar.uniforms().count, 0);
});

test('it is a small drop all the way down, on one neck that gets thinner, and only then a box', () => {
    const tar = make(), seen = [];
    tar.open();
    run(tar, 0.29, () => seen.push(tar.uniforms()));
    assert.ok(seen.every(({body: [, , w]}) => w < 60));
    const falling = seen.filter(({count}) => count === 1), thin = falling.map(({ways}) => ways[1]);
    assert.ok(falling.length > 20 && thin.every((v, i) => !i || v <= thin[i - 1] + 1e-9));
    const ys = seen.map(each => middle(each)[1]);
    assert.ok(ys.every((y, i) => !i || y >= ys[i - 1]) && ys[0] < -450);
});

test('turned round at any moment it goes on from where it is', () => {
    for (let at = 1; at < 110; at++) {
        const tar = make();
        const same = (what, was) => {
            const now = tar.uniforms();
            for (let i = 0; i < 4; i++)
                assert.ok(Math.abs(now.body[i] - was.body[i]) < 1, `${what} after ${at}: ${was.body} to ${now.body}`);
            assert.ok(Math.abs(now.more[1] - was.more[1]) < 0.01, `${what} after ${at}: wet`);
        };
        tar.open();
        run(tar, at * STEP);
        let was = tar.uniforms();
        tar.close();
        same('closing', was);
        run(tar, (at % 50) * STEP);
        if (tar.bare)
            continue;
        was = tar.uniforms();
        tar.open();
        same('opening', was);
        let low = 0;
        assert.ok(!run(tar, 4, () => (low = Math.max(low, middle(tar.uniforms())[1]))).going);
        assert.ok(low < 87.5 + 45, `it does not shoot far past its place: ${low}`);
        assert.deepEqual(tar.uniforms().body.map(Math.round), [-234, 0, 469, 175]);
    }
});

test('from the side it comes over to the middle of the box; without a size it waits', () => {
    const tar = make(300, 120, [-700, -300]);
    tar.open();
    run(tar, 0.05);
    assert.ok(middle(tar.uniforms())[0] < -650);
    run(tar, 4);
    assert.ok(Math.abs(middle(tar.uniforms())[0]) < 0.01);
    const none = new Tar();
    none.open();
    assert.ok(none.step(STEP) && none.t === 0);
    for (const tar of [make(), none])
        assert.ok([tar.uniforms().ends, tar.uniforms().ways, tar.uniforms().body].flat().every(Number.isFinite));
});

test('at its place with the settings of the moment: a box that grows while the drop spreads', () => {
    const tar = make();
    tar.open();
    run(tar, 0.4);
    tar.lay(469, 240, [0, -450]);
    run(tar, 4);
    assert.equal(Math.round(tar.uniforms().body[3]), 240);
});
