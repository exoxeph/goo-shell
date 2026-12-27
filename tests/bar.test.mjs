// Venom's top bar: that every style can follow every other, also midway, and rests where the bar is. No GNOME in here.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ARMS, DRIPS, LONG, MOST, Strip} from '../extensions/parasite@local/venom/bar.js';
import {keyed} from '../extensions/parasite@local/venom/strand.js';

const WIDE = {dots: 86, grid: 54, git: 54, board: 54, sys: 107}, MODES = ['spread', 'grouped', 'capsule', 'bezel'];
const IN = {dots: 664, grid: 752, git: 808, board: 1062, sys: 1118}, OUT = {dots: 4, git: 1640, grid: 1696, board: 1752, sys: 1809};
const laid = (mode, extra = []) => ({mode, isle: [879, 1041], half: 305,
    pills: [...Object.entries(mode === 'grouped' || mode === 'capsule' ? IN : OUT).map(([id, x]) => ({id, x, y: 3, w: WIDE[id], h: 28})), ...extra]});
const strip = mode => {
    const it = new Strip({width: 1920, height: 1200, tall: 34});
    it.set(laid(mode));
    return it;
};
const run = (it, seconds, look = () => {}) => {
    let t = 0;
    while (t < seconds && it.step(1 / 60)) {
        t += 1 / 60;
        look(it, t);
    }
    return t;
};
const sound = it => {
    const all = it.uniforms();
    for (const [name, list] of Object.entries(all))
        assert.ok(list.every(Number.isFinite), `${name}: ${list}`);
    assert.equal(all.bodies.length, MOST * 4);
    assert.equal(all.ends.length, ARMS * 4);
    assert.equal(all.drips.length, DRIPS * 4);
    assert.ok(it.icons.every(({by, seen}) => Number.isFinite(by) && seen >= 0 && seen <= 1));
};
const still = it => JSON.stringify({...it.uniforms(), state: 0, wave: 0, finger: 0}, (_, v) => typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v);
const alike = (it, mode) => {
    const fresh = strip(mode);
    assert.ok(still(it) === still(fresh), `not as ${mode} always is`);
    assert.ok(it.icons.every(({by, seen}) => by === 0 && seen === 1), JSON.stringify(it.icons));
    assert.equal(it.wet, 0);
};

test('the first time it is there at once, and rests', () => {
    for (const mode of MODES) {
        const it = strip(mode);
        assert.equal(it.step(1 / 60), false, mode);
        alike(it, mode);
        sound(it);
    }
});

test('from every style to every other: sound all the way, in time, and as if it had always been so', () => {
    for (const a of MODES) {
        for (const b of MODES.filter(each => each !== a)) {
            const it = strip(a);
            it.set(laid(b));
            let wettest = 0;
            const t = run(it, 4, () => {
                sound(it);
                wettest = Math.max(wettest, it.wet);
            });
            assert.ok(t <= LONG + 0.4, `${a} to ${b}: ${t}`);
            assert.ok(wettest > 0.9, `${a} to ${b}: ${wettest}`);
            alike(it, b);
        }
    }
});

test('no pill jumps, at the start, midway or when it turns round', () => {
    for (const a of MODES) {
        for (const b of MODES.filter(each => each !== a)) {
            for (const c of MODES.filter(each => each !== b)) {
                const it = strip(a);
                it.set(laid(b));
                run(it, 0.33);
                const was = it.pills.map(({id, at}) => [id, at]), {half} = it.slab, {mass} = it.rind;
                it.set(laid(c));
                for (const [id, at] of was)
                    assert.ok(Math.abs(it.pills.find(pill => pill.id === id).at - at) < 0.01, `${a}, ${b}, ${c}: ${id}`);
                assert.ok(Math.abs(it.slab.half - half) < 0.01 && Math.abs(it.rind.mass - mass) < 261, `${a}, ${b}, ${c}: ${half} ${it.slab.half}, ${mass} ${it.rind.mass}`);
                run(it, 4);
                alike(it, c);
            }
        }
    }
});

test('icons are only seen where the goo is dry, and move with it', () => {
    const it = strip('spread');
    it.set(laid('grouped'));
    assert.ok(Math.abs(it.icons.find(({id}) => id === 'git').by - (1640 - 808)) < 0.01);
    run(it, 0.4);
    assert.ok(it.icons.every(({seen}) => seen < 0.05));
    const slab = strip('grouped');
    slab.set(laid('capsule'));
    run(slab, 0.5);
    assert.ok(slab.icons.every(({seen}) => seen < 0.05));
});

test('one that comes, goes or grows makes the others slide, at rest and midway', () => {
    const tray = {id: 'tray', x: 1000, y: 3, w: 54, h: 28}, it = strip('grouped');
    it.set({...laid('grouped', [tray]), isle: [860, 1060]});
    sound(it);
    run(it, 3);
    assert.equal(it.pills.length, 6);
    const pushed = laid('grouped');
    pushed.pills.forEach(pill => (pill.x += 20));
    it.set(pushed);
    assert.ok(it.icons.every(({by}) => Math.abs(by + 20) < 0.01));
    run(it, 3);
    assert.ok(it.icons.every(({by}) => by === 0));
    it.set(laid('spread'));
    run(it, 0.3);
    it.set(laid('spread', [{...tray, x: 1586}]));
    run(it, 3, sound);
    assert.ok(it.icons.every(({by, seen}) => by === 0 && seen === 1));
});

test('hover swells, neighbours feel it, a press runs along the rind, and all of it rests again', () => {
    for (const mode of MODES) {
        const it = strip(mode), rest = still(it);
        it.hover('git', true);
        run(it, 1);
        assert.equal(it.step(1 / 60), false);
        assert.notEqual(JSON.stringify(it.uniforms()), rest);
        if (mode === 'grouped')
            assert.ok(it.icons.find(({id}) => id === 'grid').by > 1);
        it.press('git');
        run(it, 0.2, sound);
        assert.ok(it.uniforms().wave[1] > 1);
        it.hover('git', false);
        assert.ok(run(it, 4) < 2);
        assert.equal(still(it), rest);
    }
    strip('spread').press('nobody');
    strip('spread').hover('nobody', true);
});

test('works with no pills, no island, and as many pills as it can draw', () => {
    const it = new Strip({width: 1280, height: 720, tall: 30});
    for (const mode of [...MODES, ...MODES]) {
        it.set({mode, isle: [640, 640], half: 0, pills: []});
        run(it, 0.5, sound);
    }
    const many = Array.from({length: MOST - 1}, (_, i) => ({id: i, x: i * 60, y: 3, w: 54, h: 28}));
    it.set({mode: 'grouped', isle: [600, 680], half: 500, pills: many});
    run(it, 3, sound);
    assert.ok(it.uniforms().state[1] <= ARMS);
});

test('keyed goes through its points', () => {
    assert.deepEqual([-1, 0, 0.5, 1, 2].map(t => keyed([[0, 1], [1, 3]], t)), [1, 1, 2, 3, 3]);
});

test('it hangs below the pills only while it has to, and a hidden ripple keeps nothing awake', () => {
    for (const mode of ['spread', 'grouped', 'capsule'])
        assert.equal(strip(mode).hangs, false, mode);
    assert.equal(strip('bezel').hangs, true);
    const it = strip('spread');
    it.press('dots');
    assert.equal(it.rind.mass, 0);
    assert.ok(run(it, 4) < 1, 'a press on a bar without a rind is over with the pill');
    it.set(laid('grouped'));
    assert.equal(it.hangs, true, 'the strands that haul the pills in hang down');
});
