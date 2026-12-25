import test from 'node:test';
import assert from 'node:assert/strict';
import {HOLDS, Perch} from '../extensions/goocat@local/perch.js';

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

test('every held pose but loading comes to rest within three seconds', () => {
    for (const name of Object.keys(HOLDS).filter(n => n !== 'load')) {
        const perch = new Perch(name === 'sit' ? 'flat' : 'sit');
        perch.hold(name);
        assert.equal(perch.still, false, name);
        run(perch, 3);
        assert.equal(perch.still, true, name);
    }
});

test('a move plays once and goes back to the held pose', () => {
    const perch = new Perch();
    perch.hold('flat');
    run(perch, 3);
    const flat = perch.pose();
    perch.play('purr');
    assert.equal(perch.still, false);
    run(perch, 3.6);
    assert.equal(perch.still, true);
    assert.deepEqual(perch.pose(), flat);
});

test('no move takes over three seconds', () => {
    for (const move of ['purr', 'fall', 'stretch', 'left', 'right', 'both', 'roll', 'meow', 'wake', 'perk', 'tap', 'happy']) {
        const perch = new Perch();
        run(perch, 1);
        perch.play(move);
        run(perch, 3.6);
        assert.equal(perch.still, true, move);
    }
});

test('click purrs, a second quick click swats, a later one purrs again', () => {
    const perch = new Perch();
    const click = () => {
        perch.press();
        perch.tick(0.1);
        perch.release();
        return perch.move;
    };
    assert.equal(click(), 'purr');
    perch.tick(0.2);
    assert.ok(['left', 'right'].includes(click()));
    run(perch, 4);
    assert.equal(click(), 'purr');
});

test('holding the button down is both paws, and letting go adds nothing', () => {
    const perch = new Perch();
    perch.press();
    run(perch, 0.5);
    assert.equal(perch.move, 'both');
    perch.release();
    assert.equal(perch.move, 'both');
});

test('scrolling rolls once, however many steps', () => {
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
    const TURNS = new Set(['yaw', 'pitch', 'roll', 'hroll', 'hyaw']);
    const FREE = new Set(['fx', 'tp', 'zzz', 'hearts', 'stars', 'bubble', 'hitL', 'hitR', 'buzz', 'drops', 'open', 'dizzy', 'happy']);
    const names = [...Object.keys(HOLDS)], moves = ['purr', 'fall', 'stretch', 'left', 'roll', 'wake'];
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
