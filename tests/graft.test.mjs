// Venom's GitHub panel: how its root grows. No GNOME in here.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ALONG, ASIDE, BRANCHES, DISTANCE, EARLIEST, END, GRID, Graft, LAST, LENGTH, NEAR, SPOT, SPREAD, START, STEP, apart, grown, lateness} from '../extensions/parasite@local/venom/graft.js';
import {NORMAL} from '../extensions/parasite@local/venom/web.js';

const box = {width: 1412, height: 826, root: [581, -13]};
const run = (graft, seconds, dt = 1 / 60) => {
    let t = 0;
    while (t < seconds && graft.step(dt * NORMAL))
        t += dt;
    return t;
};
const opened = (each = box) => {
    const graft = new Graft(each);
    graft.open(each);
    return graft;
};

test('opens in the time the sample took, closes faster, and rests', () => {
    const graft = opened();
    const t = run(graft, 3);
    assert.ok(Math.abs(t - END) < 0.05, `${t}`);
    assert.equal(graft.step(0.01), false);
    graft.close();
    const back = run(graft, 3);
    assert.ok(back > 0.25 && back < 0.45, `${back}`);
    assert.equal(graft.front, 0);
});

test('turned round midway it carries on with the same root; from rest it is a new one', () => {
    const graft = opened(), {seed} = graft;
    run(graft, 0.3);
    const {front} = graft;
    graft.close();
    graft.step(1 / 60);
    assert.ok(graft.front < front && front - graft.front < 0.05);
    graft.open(box);
    assert.equal(graft.seed, seed);
    run(graft, 3);
    graft.close();
    run(graft, 3);
    graft.open(box);
    assert.notEqual(graft.seed, seed);
});

test('nothing of the panel shows before the flesh has got anywhere', () => {
    const graft = opened();
    assert.ok(graft.bare);
    run(graft, 0.5);
    assert.ok(!graft.bare);
});

const boxes = [box, {width: 700, height: 500, root: [350, -13]}, {width: 1412, height: 826, root: [60, -8]}, {width: 900, height: 826, root: [880, -13]}];

test('its branches stay inside the panel, and there are never too many', () => {
    for (const each of boxes) {
        for (let i = 0; i < 20; i++) {
            const {branches, lines, kinds} = new Graft(each);
            assert.ok(branches.length > 25 && branches.length <= BRANCHES, `${branches.length}`);
            assert.equal(lines.length, BRANCHES * 4);
            assert.equal(kinds.length, BRANCHES * 4);
            for (const {b} of branches)
                assert.ok(b[0] > -20 && b[0] < each.width + 20 && b[1] > 0 && b[1] < each.height, `${b}`);
            assert.ok([...lines, ...kinds].every(Number.isFinite));
        }
    }
});

const CELL = NEAR / 3 + 1;
test('the grid knows the nearest branch of every point, and when the flesh gets there', () => {
    for (const each of boxes) {
        const {branches, near, size} = new Graft(each);
        assert.equal(near.length, GRID.width * GRID.height * CELL);
        for (let i = 0; i < 4000; i++) {
            const p = [Math.random() * each.width, Math.random() * each.height];
            const cell = Math.floor(p[0] / each.width * GRID.width) + Math.floor(p[1] / each.height * GRID.height) * GRID.width;
            const own = near.slice(cell * CELL, (cell + 1) * CELL - 1).flatMap(n => [n % 64, Math.floor(n / 64) % 64, Math.floor(n / 4096)]).filter(Boolean);
            const best = Math.min(...branches.map(({a, b}) => apart(p, a, b))), found = Math.min(...own.map(n => apart(p, branches[n - 1].a, branches[n - 1].b)));
            assert.ok(found - best < 6, `${found - best}`);
            // as the shader works it out, with the most its noise can add
            const {a, b, run} = branches[own.reduce((x, y) => apart(p, branches[y - 1].a, branches[y - 1].b) < apart(p, branches[x - 1].a, branches[x - 1].b) - 0.05 ? y : x) - 1];
            const l = Math.hypot(b[0] - a[0], b[1] - a[1]), u = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l / l));
            const late = lateness(run + u * l, found, size), times = near[(cell + 1) * CELL - 1], noise = 0.11;
            assert.ok(times % EARLIEST / STEP <= Math.max(0, late - noise), `${times % EARLIEST / STEP} ${late}`);
            assert.ok(Math.floor(times / EARLIEST) / STEP >= late + noise, `${Math.floor(times / EARLIEST) / STEP} ${late}`);
        }
    }
});

test('the root is out before the flesh is, and all is dry in the end', () => {
    assert.equal(grown(0), 0);
    assert.ok(grown(0.26) >= 1);
    for (let f = 0; f < 0.3; f += 0.01)
        assert.ok(grown(f + 0.01) >= grown(f));
    const {branches, size} = new Graft(box);
    assert.ok(Math.max(...branches.map(({a, b, run: from}) => from + Math.hypot(b[0] - a[0], b[1] - a[1]))) < LENGTH * size * 1.1);
    assert.ok((END - START) / SPREAD - LAST >= SPOT * 1.75 - 0.01);
    assert.ok(ALONG + ASIDE * (200 / DISTANCE) < LAST);
});
