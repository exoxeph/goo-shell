import test from 'node:test';
import assert from 'node:assert/strict';
import {MOVES, REST, mix} from '../extensions/goocat@local/cat/moves.js';
import {LOOKS, shapes, outline} from '../extensions/goocat@local/cat/draw.js';
import {Cat} from '../extensions/goocat@local/cat/brain.js';

// what is seen of a pose: phases only count where they show
const PHASE = {tp: p => p.tw, fx: () => 0};
const TURN = new Set(['yaw', 'pitch', 'roll', 'hroll']);
const apart = (a, b, skip = []) => Object.keys(REST).filter(k => !PHASE[k] && !skip.includes(k)).map(k => {
    const d = a[k] - b[k];
    return [k, Math.abs(TURN.has(k) ? Math.atan2(Math.sin(d), Math.cos(d)) : d)];
}).sort((x, y) => y[1] - x[1])[0];

test('every pose is made of real numbers and draws a body', () => {
    for (const [name, move] of Object.entries(MOVES)) {
        for (const look of Object.values(LOOKS)) {
            for (let i = 0; i <= 10; i++) {
                const p = move.at(i / 10);
                assert.deepEqual(Object.keys(p).sort(), Object.keys(REST).sort(), name);
                assert.ok(Object.values(p).every(Number.isFinite), `${name} ${i}`);
                const list = shapes(p, look), body = list.find(s => s.fill === look.body);
                assert.ok(body.paths.length >= 1 && body.paths[0].length > 20, `${name} ${i} has a body`);
                assert.ok(list.every(s => s.text || s.paths.flat(2).every(Number.isFinite)), `${name} ${i} draws`);
            }
        }
    }
});

test('loops close, and one-off moves end where the next begins', () => {
    for (const [name, move] of Object.entries(MOVES)) {
        const [key, far] = apart(move.at(move.loop ? 0.99999 : 1), MOVES[move.loop ? name : move.ends].at(0), ['tw']);
        assert.ok(far < 0.8, `${name}: ${key} jumps by ${far}`);
    }
});

test('nothing jumps within a move', () => {
    for (const [name, move] of Object.entries(MOVES)) {
        const steps = Math.round(move.seconds * 240);
        for (let i = 1; i <= steps; i++) {
            const [key, far] = apart(move.at((i - 1) / steps), move.at(i / steps));
            assert.ok(far < 3.2, `${name} at ${(i / steps).toFixed(2)}: ${key} jumps by ${far}`);
        }
    }
});

test('planted paws do not slide', () => {
    for (const name of ['walk', 'run', 'drag']) {
        const move = MOVES[name], n = 400;
        for (const leg of ['fl', 'fr', 'bl', 'br']) {
            let planted = 0;
            for (let i = 1; i < n; i++) {
                const a = move.at((i - 1) / n), b = move.at(i / n);
                if (a[leg + 'y'] > 3.001 || b[leg + 'y'] > 3.001)
                    continue;
                planted++;
                const slip = (b[leg + 'z'] - a[leg + 'z']) + move.speed * move.seconds / n;
                assert.ok(Math.abs(slip) < 0.05, `${name} ${leg} slips ${slip}`);
            }
            assert.ok(planted > n * 0.3, `${name} ${leg} is on the floor for a while`);
        }
    }
});

test('outlines are closed at every facing', () => {
    for (let k = 0; k < 8; k++) {
        const p = MOVES.walk.at(0.3);
        p.yaw = k * Math.PI / 4;
        for (const loop of shapes(p, LOOKS.drop).find(s => s.fill === LOOKS.drop.body).paths) {
            for (let i = 0; i < loop.length; i++) {
                const [a, b] = [loop[i], loop[(i + 1) % loop.length]];
                assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 2.5, `gap at facing ${k}`);
            }
        }
    }
    assert.deepEqual(outline({x0: 0, y0: 0, w: 2, h: 2, v: new Float32Array(4)}, 1), []);
});

test('the cat follows, swats, purrs, falls, sleeps and wakes', () => {
    const seen = new Set(), cat = new Cat(0, 0, 1.5);
    let now = 0, last = cat.pose();
    const run = (seconds, each = () => {}) => {
        for (const end = now + seconds; now < end; now += 1 / 60) {
            each(now);
            cat.tick(1 / 60);
            seen.add(cat.move);
            const p = cat.pose(), [key, far] = apart(p, last, ['lookx']);
            assert.ok(far < 13, `${cat.move}: ${key} pops by ${far}`);
            last = p;
        }
    };
    cat.point(900, 0, now); run(6);
    assert.ok(Math.hypot(cat.x - 900, cat.y) < 90, 'it arrives');
    assert.ok(seen.has('run') && seen.has('walk'));
    for (const [button, move] of [['left', 'left'], ['right', 'right'], ['middle', 'both']]) {
        cat.press(button); cat.release();
        assert.equal(cat.move, move);
        run(0.8);
    }
    cat.press(); run(0.9); cat.release(); run(0.5);
    cat.scroll(); run(1);
    run(0.8, t => cat.point(900 + Math.sign(Math.sin(t * 30)) * 30, 0, t)); run(3);
    run(0.8, t => cat.point(900 + Math.sign(Math.sin(t * 30)) * 200, 0, t)); run(4);
    run(16);
    assert.equal(cat.move, 'sleep');
    cat.point(0, 0, now); run(8);
    for (const move of ['left', 'right', 'both', 'roll', 'purr', 'fall', 'sit', 'lie', 'sleep', 'wake'])
        assert.ok(seen.has(move), move);
    cat.play('load', true); run(9);
    assert.equal(cat.move, 'load');
    cat.play('idle'); cat.pull({x: 40, y: 20, angle: 0}); cat.point(500, 200, now); run(3);
    assert.ok(seen.has('drag') && cat.yarn.x > 300, 'the yarn comes along');
    cat.release(); cat.play('melt'); run(2);
    assert.equal(cat.move, 'puddle');
    assert.deepEqual(Object.keys(mix(REST, REST, 0.5)), Object.keys(REST));
});
