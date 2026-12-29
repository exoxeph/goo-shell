// Venom's menus and lock screen: threads from where they hang, up or down, and turned round midway. No GNOME in here.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {LOCK, MENU, MOST, Spill} from '../extensions/parasite@local/venom/spill.js';

const run = (web, seconds) => {
    let t = 0, going = true;
    for (; going && t < seconds - 1e-9; t += 1 / 60)
        going = web.step(1 / 60);
    return {t, going};
};
const make = (kind, below = false) => {
    const web = new Spill(kind);
    web.lay(560, 420, [-250, below ? 440 : -10], below);
    return web;
};

for (const [name, kind] of Object.entries({MENU, LOCK})) {
    test(`${name}: opens and closes in its time, quicker back, and ends with nothing but its cords`, () => {
        const web = make(kind);
        assert.ok(web.bare && !web.opening);
        web.open();
        let {t, going} = run(web, 4);
        assert.ok(!going && t < kind.took[0] + 0.03 && t > kind.took[0] * 0.7, `${t}`);
        assert.equal(web.calm, 1);
        assert.equal(web.uniforms().run[3], kind.cords.length);
        web.close();
        ({t, going} = run(web, 4));
        assert.ok(!going && web.bare && t < kind.took[1] + 0.03, `${t}`);
        assert.equal(web.uniforms().run[3], 0);
        assert.ok(kind.took[1] < kind.took[0] && kind.ends.length + kind.cords.length <= MOST);
    });

    test(`${name}: turned round at any moment the goo does not jump`, () => {
        for (let at = 1; at < 40; at++) {
            const web = make(kind);
            web.open();
            run(web, at / 60);
            const was = web.front;
            web.close();
            assert.ok(Math.abs(web.front - was) < 0.01, `closing after ${at}`);
            run(web, 0.05);
            const now = web.front;
            web.open();
            assert.ok(Math.abs(web.front - now) < 0.01, `opening after ${at}`);
            assert.ok(!run(web, 4).going && web.calm === 1);
        }
    });

    test(`${name}: every thread sticks inside the box, from above and from below`, () => {
        for (const below of [false, true]) {
            const web = make(kind, below);
            web.open();
            run(web, kind.took[0] * 0.3);
            const {ends, run: [,,, count], pane: [width, height]} = web.uniforms();
            assert.ok(count >= 3 && [...ends].every(Number.isFinite));
            for (let i = 0; i < count; i++) {
                const [, , x, y] = ends.slice(i * 4);
                assert.ok(Math.abs(x) <= width / 2 && y >= -10 && y <= height + 20, `${x} ${y}`);
            }
        }
    });
}

test('stepped before it knows its size, it waits instead of being done at once', () => {
    const web = new Spill(LOCK);
    web.open();
    assert.ok(web.step(1 / 60) && web.t === 0);
    web.lay(560, 420, [0, -10]);
    assert.ok(run(web, 0.1).going && web.t > 0);
});
