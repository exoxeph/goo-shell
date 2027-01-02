import test from 'node:test';
import assert from 'node:assert/strict';
import {EDGE, clampTo, home, isFree, place, sizeOf, take, tidy, titleOf} from '../extensions/deskpods@local/free.js';
import {decode, encode, pod} from '../extensions/deskpods@local/store.js';
import {OPEN, OUT, Run, SHUT, Ties, holdOn} from '../extensions/parasite@local/venom/pods.js';

const uri = name => `file:///home/x/${name}`;
const box = (id, ...items) => ({...pod(id, 'collection', id), items: items.map(uri)});
const loose = (id, name, at = [500, 300]) => ({...box(id, name), name: '', loose: true, at});
const all = [box('a', '1.txt', '2.txt'), box('b'), {...pod('dir', 'folder', 'Dir', uri('dir'))}, loose('l', 'l.md')];
const items = (pods, id) => pods.find(p => p.id === id)?.items.map(u => u.split('/').pop());

test('a file goes from one pod to another, and is only added from a folder or from outside', () => {
    let next = take(all, 'a', 'b', [uri('1.txt')]);
    assert.deepEqual([items(next, 'a'), items(next, 'b')], [['2.txt'], ['1.txt']]);
    next = take(all, 'dir', 'b', [uri('x')]);
    assert.deepEqual([items(next, 'b'), next.find(p => p.id === 'dir')], [['x'], all[2]]);
    assert.deepEqual(items(take(all, null, 'b', [uri('y')]), 'b'), ['y']);
    assert.equal(take(all, 'a', 'dir', [uri('1.txt')]), null, 'a folder pod takes nothing');
    assert.equal(take(all, 'a', 'a', [uri('1.txt')]), null, 'not into the one it came from');
});

test('a loose file put in a pod is loose no longer', () => {
    const next = take(all, 'l', 'b', [uri('l.md')]);
    assert.deepEqual(items(next, 'b'), ['l.md']);
    assert.ok(!next.some(p => p.id === 'l'));
});

test('dropped on the wallpaper it lies there; one that did already is moved', () => {
    const next = take(all, 'a', null, [uri('1.txt')], [800, 400], 'new');
    assert.deepEqual(items(next, 'a'), ['2.txt']);
    assert.deepEqual(next.at(-1), {id: 'new', kind: 'collection', name: '', items: [uri('1.txt')], loose: true, at: [800, 400]});
    const moved = take(all, 'l', null, [uri('l.md')], [10, 20], 'new');
    assert.deepEqual([moved.length, moved.find(p => p.id === 'l').at], [4, [10, 20]]);
    assert.deepEqual(items(take(all, 'dir', null, [uri('1.txt')], [1, 1], 'n'), 'a'), ['1.txt', '2.txt'], 'from a folder it is one more reference');
});

test('two files laid together grow a pod, named after what they are', () => {
    const next = take([...all, loose('m', 'm.pdf', [640, 320])], 'm', 'l', [uri('m.pdf')]), grown = next.find(p => p.id === 'l');
    assert.deepEqual(items(next, 'l'), ['l.md', 'm.pdf']);
    assert.equal(grown.name, 'Documents');
    assert.ok(!grown.loose && grown.at && !next.some(p => p.id === 'm'));
    assert.equal(take(all, 'a', 'l', [uri('1.png')]).find(p => p.id === 'l').name, 'New pod', 'of two kinds');
});

test('what is saved is read again, by this and by a version that knows nothing of it', () => {
    const pods = place([...all, loose('m', 'm.pdf')], 'a', {at: [300, 200], rolled: true});
    assert.deepEqual(decode(encode(pods)), pods);
    assert.ok(isFree(pods[0]) && !isFree(pods[1]));
    const back = home(pods, 'a');
    assert.ok(!('at' in back[0]) && !('rolled' in back[0]));
    assert.deepEqual(tidy([...all, {...loose('e', 'x'), items: []}]), all, 'an empty loose one goes');
});

test('the size follows how many there are, and everything stays on the screen', () => {
    assert.deepEqual(sizeOf(4), [214, 200]);
    assert.deepEqual([sizeOf(0)[1], sizeOf(5)[0], sizeOf(500)[1]], [sizeOf(1)[1], 312, sizeOf(16)[1]]);
    assert.deepEqual(clampTo([5000, -50], [214, 200], [1920, 1100]), [1920 - 214, 0]);
    assert.deepEqual(clampTo([NaN, 5], [214, 200], [1920, 1100]), [EDGE, 5]);
    assert.deepEqual(clampTo([100, 100], [400, 400], [300, 300]), [EDGE, 0]);
});

const run = (r, seconds, step = 1 / 60) => {
    let last = r.front;
    for (let t = 0; t < seconds; t += step) {
        r.step(step);
        assert.ok(r.up ? r.front >= last - 1e-9 : r.front <= last + 1e-9, 'never back');
        last = r.front;
    }
};
test('the goo runs out, dries, and runs back sooner', () => {
    const r = new Run([0, 0, 200, 100], [0, 50]);
    assert.equal(r.far, Math.hypot(200, 50));
    assert.equal(r.front, 0);
    run(r, OPEN);
    assert.ok(r.front === OUT && r.rests);
    r.sink();
    run(r, SHUT);
    assert.ok(r.front === 0 && r.rests && SHUT < OPEN);
});

test('turned round anywhere it goes on from where it is', () => {
    for (const share of [0.1, 0.3, 0.5, 0.8]) {
        const r = new Run([0, 0, 200, 100], [0, 50]);
        r.step(OPEN * share);
        const out = r.front;
        r.sink();
        assert.ok(Math.abs(r.front - out) < 0.02, `${share}: ${out} ${r.front}`);
        r.step(SHUT * 0.2);
        const back = r.front;
        r.rise();
        assert.ok(Math.abs(r.front - back) < 0.02, `${share}: ${back} ${r.front}`);
        run(r, OPEN);
        assert.equal(r.front, OUT);
    }
});

test('threads hold until they are too long, then shrink and are gone', () => {
    const ties = new Ties(5, [120, 210]);
    ties.step(0.016, [0, 0], [60, 0], 40);
    assert.equal(ties.lines().length, 5);
    ties.step(0.016, [0, 0], [400, 0], 40);
    assert.ok(ties.lines().length > 5, 'each in two halves');
    for (let i = 0; i < 40; i++)
        ties.step(0.016, [0, 0], [400, 0], 40);
    assert.equal(ties.lines().length, 0);
    assert.ok(ties.gone);
    ties.step(0.016, [0, 0], [10, 0], 40);
    assert.ok(ties.gone, 'and stay gone');
});

test('strands of a file pulled out never leave the pod', () => {
    const [x, y, w, h] = [100, 100, 214, 200];
    for (const to of [[150, 180], [320, 180], [90, 90], [600, 700], [200, 20]]) {
        const {from, end, out} = holdOn([160, 170], to, [x, y, w, h]);
        for (const [px, py] of [from, end])
            assert.ok(px >= x + 12 && px <= x + w - 12 && py >= y + 40 && py <= y + h - 12, `${to}: ${px},${py}`);
        assert.equal(out, to[0] > x + w - 14 || to[0] < x + 14 || to[1] < y + 14 || to[1] > y + h - 14);
    }
});

test('a loose file that got company in Lite is a pod, and one sorted by itself has a title', () => {
    const [grown] = tidy([{...loose('l', 'l.md'), items: [uri('l.md'), uri('m.pdf')]}]);
    assert.deepEqual([grown.loose, grown.name, grown.at], [undefined, 'Documents', [500, 300]]);
    assert.deepEqual(['', 'Mine'].map(name => titleOf({name, takes: 'pictures'})), ['Pictures', 'Mine']);
    assert.equal(titleOf({name: ''}), 'Unnamed pod');
});
