import test from 'node:test';
import assert from 'node:assert/strict';
import {ALL as MOVES, HOUSE} from '../extensions/goocat@local/cat/house.js';
import {REST, mix} from '../extensions/goocat@local/cat/moves.js';
import {LOOKS, lift, shapes, outline} from '../extensions/goocat@local/cat/draw.js';
import {DEEP, FLOOR, HIGH, WIDE} from '../extensions/goocat@local/cat/size.js';
import {HOLDS} from '../extensions/goocat@local/perch.js';
import {Cat} from '../extensions/goocat@local/cat/brain.js';

// what is seen of a pose: phases only count where they show
const PHASE = {tp: p => p.tw, fx: () => 0};
const TURN = new Set(['yaw', 'roll', 'hyaw', 'hroll']);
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
                assert.ok(body.paths.some(path => path.length > 20), `${name} ${i} has a body`);
                assert.ok(list.every(s => s.paths.flat(2).every(Number.isFinite)), `${name} ${i} draws`);
            }
        }
    }
});

test('loops close, and one-off moves end where the next begins', () => {
    for (const [name, move] of Object.entries(MOVES)) {
        const [key, far] = apart(move.at(move.loop ? 0.99999 : 1), HOLDS[move.ends] ?? MOVES[move.loop ? name : move.ends ?? 'settle'].at(0), ['tw', 'zz']);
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
    for (const name of ['stroll', 'dash', 'haul']) {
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
        const p = MOVES.stroll.at(0.3);
        p.yaw = k * Math.PI / 4;
        for (const loop of shapes(p, LOOKS.ink).find(s => s.fill === LOOKS.ink.body).paths) {
            for (let i = 0; i < loop.length; i++) {
                const [a, b] = [loop[i], loop[(i + 1) % loop.length]];
                assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 2.5, `gap at facing ${k}`);
            }
        }
    }
    assert.deepEqual(outline({x0: 0, y0: 0, w: 2, h: 2, v: new Float32Array(4)}, 1), []);
});

test('it runs to a far place, walks when near, stands a moment and sits down there', () => {
    const seen = [], cat = new Cat(0, 0, 1.5);
    let last = cat.pose();
    const run = seconds => {
        for (let i = 0; i < seconds * 60; i++) {
            cat.tick(1 / 60);
            if (seen.at(-1) !== cat.move)
                seen.push(cat.move);
            const p = cat.pose(), [key, far] = apart(p, last);
            assert.ok(far < 13, `${cat.move}: ${key} pops by ${far}`);
            last = p;
        }
    };
    cat.tx = 900;
    run(9);
    assert.deepEqual(seen, ['dash', 'stroll', 'linger', 'settle']);
    assert.ok(Math.hypot(cat.x - 900, cat.y) < 90, 'it arrives');
    assert.ok(cat.settled);
    cat.play('dabLeft');
    cat.tx = 0;
    assert.ok(cat.busy, 'a dab is finished first');
    run(0.3);
    assert.equal(cat.move, 'dabLeft');
    run(12);
    assert.ok(cat.settled && Math.abs(cat.x) < 90, 'and then it goes on');
    assert.deepEqual(Object.keys(mix(REST, REST, 0.5)), Object.keys(REST));
});

test('nothing is cut off at the edges of its picture, on the bar or on the desktop', () => {
    const below = name => HOUSE[name] || ['ledge'].includes(name) ? DEEP : HIGH - FLOOR;        // those are for the desktop
    const facing = k => k * Math.PI / 4, about = [...Array(8).keys()].map(facing);
    const roams = ['linger', 'stroll', 'dash', 'settle', 'dabLeft', 'dabRight', 'pounce', 'haul'];
    const poses = Object.entries(MOVES).flatMap(([name, move]) => [-0.35, ...roams.includes(name) ? about : []].flatMap(yaw =>
        Array.from({length: 31}, (_, i) => [name, {...move.at(i / 30), yaw: move.at(i / 30).yaw + yaw}])));
    for (const [name, p] of [...poses, ...Object.entries(HOLDS).filter(([, p]) => p).map(([name, p]) => [name, {...p, yaw: -0.35}])]) {
        const list = shapes(p, LOOKS.ink), up = lift(list, below(name));
        for (const {paths, width = 0, fill} of list) {
            for (const [x, y] of fill === '#000000' ? [] : paths.flat()) {
                const w = width / 2;
                assert.ok(Math.abs(x) + w <= WIDE / 2 && y + w - up <= below(name) + 0.01 && y - w - up >= -FLOOR, `${name}: ${x.toFixed(1)}, ${(y - up).toFixed(1)}`);
            }
        }
    }
});
