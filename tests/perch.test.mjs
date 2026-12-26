import test from 'node:test';
import assert from 'node:assert/strict';
import {HOLDS, Perch} from '../extensions/goocat@local/perch.js';
import {MOVES} from '../extensions/goocat@local/cat/moves.js';

const FPS = 30;
const run = (perch, seconds, each = () => {}) => {
    for (let i = 0; i < seconds * FPS; i++) {
        perch.tick(1 / FPS);
        each(perch.pose(), i);
    }
};

test('at rest nothing has to be drawn', () => {
    const perch = new Perch();
    run(perch, 3);
    assert.equal(perch.still, true);
});

test('every held pose but watching comes to rest, lying down and getting up included', () => {
    for (const name of Object.keys(HOLDS).filter(n => n !== 'watch')) {
        const perch = new Perch(name === 'sit' ? 'flat' : 'sit');
        perch.hold(name);
        assert.equal(perch.still, false, name);
        run(perch, 4);
        assert.equal(perch.still, true, name);
    }
});

test('a move plays once and goes back to the held pose', () => {
    const perch = new Perch();
    perch.hold('flat');
    run(perch, 3);
    const flat = perch.pose();
    perch.play('rub');
    assert.equal(perch.still, false);
    run(perch, 3.6);
    assert.equal(perch.still, true);
    assert.deepEqual(perch.pose(), flat);
});

test('no move takes over four seconds', () => {
    for (const move of [...Object.keys(MOVES).filter(n => !MOVES[n].loop), 'happy']) {
        const perch = new Perch();
        run(perch, 1);
        perch.play(move);
        run(perch, move === 'happy' ? 5.2 : 4.4);
        assert.equal(perch.still, true, move);
    }
});

test('a click is a rub, quick ones after it one paw and then the other, a later one a rub again', () => {
    const perch = new Perch();
    const click = () => {
        perch.press();
        perch.tick(0.1);
        perch.release();
        return perch.move;
    };
    assert.equal(click(), 'rub');
    perch.tick(0.2);
    assert.equal(click(), 'dabLeft');
    perch.tick(0.2);
    assert.equal(click(), 'dabRight');
    run(perch, 4);
    assert.equal(click(), 'rub');
});

test('holding the button down makes it pounce, and letting go adds nothing', () => {
    const perch = new Perch();
    perch.press();
    run(perch, 0.5);
    assert.equal(perch.move, 'pounce');
    perch.release();
    assert.equal(perch.move, 'pounce');
});

test('scrolling rolls it over once, however many steps', () => {
    const perch = new Perch();
    perch.scroll();
    perch.tick(0.2);
    const before = perch.pose();
    perch.scroll();
    assert.deepEqual(perch.pose(), before);
});

test('it looks at the pointer, then rests again when it leaves', () => {
    const perch = new Perch();
    run(perch, 1);
    perch.look(1, -0.5);
    assert.equal(perch.still, false);
    run(perch, 1.5);
    assert.ok(perch.pose().lookx > 0.5);
    assert.equal(perch.still, true);
    perch.look(0, 0);
    run(perch, 1.5);
    assert.ok(Math.abs(perch.pose().lookx) < 0.01);
});

test('a blink is short and closes the eyes once', () => {
    const perch = new Perch();
    run(perch, 1);
    perch.blink();
    let least = 1;
    run(perch, 0.4, p => (least = Math.min(least, p.open)));
    assert.ok(least < 0.35);
    assert.equal(perch.still, true);
});

test('gone is sunk away, and coming back rises out', () => {
    const perch = new Perch();
    perch.hold('gone');
    run(perch, 3);
    assert.equal(perch.sunk, 1);
    perch.hold('sit');
    run(perch, 3);
    assert.equal(perch.sunk, 0);
});

test('it can start gone, so it never flashes up', () => {
    assert.equal(new Perch('gone').sunk, 1);
});

test('nothing jumps between two frames, whatever interrupts what', () => {
    const TURNS = new Set(['yaw', 'roll', 'hroll', 'hyaw']);
    const FREE = new Set(['fx', 'tp', 'motex', 'motey']);
    const names = [...Object.keys(HOLDS)], moves = ['rub', 'topple', 'limber', 'dabLeft', 'tumble', 'call'];
    const perch = new Perch();
    let last = perch.pose();
    for (let i = 0; i < 60; i++) {
        i % 2 ? perch.play(moves[i * 7 % moves.length]) : perch.hold(names[i * 5 % names.length]);
        run(perch, 0.2 + i % 5 * 0.31, p => {
            for (const key in p) {
                if (FREE.has(key))
                    continue;
                const d = p[key] - last[key], far = Math.abs(TURNS.has(key) ? Math.atan2(Math.sin(d), Math.cos(d)) : d);
                assert.ok(far < (TURNS.has(key) ? 1.6 : 18), `${key} jumped ${far.toFixed(2)} (${perch.move ?? perch.held}, step ${i})`);
            }
            last = p;
        });
    }
});

test('it lies down to sleep and gets up from it', () => {
    const perch = new Perch();
    perch.hold('sleep');
    assert.equal(perch.move, 'nestle');
    run(perch, 4);
    assert.equal(perch.still, true);
    perch.play('rub');
    run(perch, 3.6);
    assert.equal(perch.move, 'nestle', 'petted asleep, it lies down again');
    run(perch, 4);
    perch.breathe();
    assert.equal(perch.still, false);
    run(perch, 4);
    assert.equal(perch.still, true);
    perch.hold('sit');
    assert.equal(perch.move, 'rouse');
});

test('a change of pose does not cut a move short', () => {
    const perch = new Perch();
    perch.play('topple');
    perch.tick(0.1);
    const at = perch.pose();
    perch.hold('flat');
    assert.equal(perch.move, 'topple');
    assert.deepEqual(perch.pose(), at);
    run(perch, MOVES.topple.seconds - 0.05);
    assert.equal(perch.move, null, 'nor does it start again');
});

test('after a breath the sleeping picture does not run backwards', () => {
    const perch = new Perch();
    perch.hold('sleep');
    run(perch, 4);
    perch.breathe();
    let last = 0;
    run(perch, 4, p => {
        assert.ok(p.fx >= last || p.fx === 0, `${last} to ${p.fx}`);
        last = p.fx;
    });
});
