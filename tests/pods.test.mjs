import {ICONS, PODS, look, switchTo} from '../extensions/deskpods@local/icons.js';
import {sortDesktop, kinds} from '../extensions/deskpods@local/sort.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {Motion, FAST, BURST, FLINCH, advance} from '../extensions/deskpods@local/motion.js';
import {Spring, SLOW} from '../extensions/deskpods@local/spring.js';
import {capacity, reveal, layout} from '../extensions/deskpods@local/folds.js';
import {seed, outline, region, web, thread, threadRegion} from '../extensions/deskpods@local/outline.js';
import {SHAPES, across, beside, capacity as slimCapacity, covered, layout as slim, mirrored} from '../extensions/deskpods@local/slim-shape.js';
import {said} from '../extensions/deskpods@local/said.js';
import {shorten, add, remove, move, defaults, decode, encode, pod, handler, isFile, stem, badName, renamed, takeOut, putBack} from '../extensions/deskpods@local/store.js';

test('rest stops exactly, independent of frame rate, including a delayed frame', () => {
    for (const config of [SLOW, FAST, BURST, FLINCH]) {
        for (const dt of [1 / 144, 1 / 60, .4]) {
            const s = new Spring(36, config);
            s.target = 430;
            for (let i = 0; i < 500 && advance([s], dt, true); i++)
                assert.ok(s.value >= 36 && s.value <= 460);
            assert.equal(s.value, 430);
            assert.equal(s.speed, 0);
            assert.equal(advance([s], dt, true), false);
        }
    }
});

test('height lags, reduced motion snaps even when already moving', () => {
    const a = new Spring(0, BURST), b = new Spring(0, SLOW);
    a.target = b.target = 100;
    assert.ok(advance([a, b], .08, true));
    assert.ok(a.value > b.value);
    assert.equal(advance([a, b], 0, false), false);
    assert.deepEqual([a.value, b.value, a.speed, b.speed], [100, 100, 0, 0]);
});

test('all pods can open, bud and folded stacks stay within work area', () => {
    for (const height of [480, 568, 720, 768, 800, 1080, 2160]) {
        for (const count of [0, 1, 3, 6, 7, 8, 15, 37, 90]) {
            for (let open = -1; open < count; open++) {
                const slots = capacity(height, count, open >= 0);
                const offset = open < 0 ? 0 : reveal(0, slots, count, open);
                const rows = layout(height, count, offset, open);
                assert.equal(rows.at(-1).i, count);
                assert.equal(rows.filter(r => !r.ridge).length, slots + 1);
                assert.equal(rows.reduce((sum, r) => sum + (r.more || 1), 0), count + 1);
                if (open >= 0) assert.equal(rows.find(r => r.i === open).h, 286);
                assert.ok(rows[0].y - rows[0].h / 2 >= 0);
                assert.ok(rows.at(-1).y + 21 <= height);
                for (const dir of [-1, 1])
                    assert.ok(rows.filter(r => r.ridge === dir && !r.more).length <= 6);
                for (let i = 1; i < rows.length; i++)
                    assert.ok(rows[i].y - rows[i-1].y >= (rows[i].h + rows[i-1].h) / 2 - 1e-6);
            }
        }
    }
});

test('wheel pitch, fractional scrolling, folded counts and reveal at the far end', () => {
    const at = t => layout(800, 30, t).find(r => r.i === 2).y;
    assert.equal(at(0) - at(1), 96);
    assert.equal(at(.25), at(0) - 24);
    const slots = capacity(800, 30);
    assert.equal(reveal(0, slots, 30, 29), 30 - slots);
    assert.equal(layout(800, 30, 0).at(-2).more, 30 - slots - 6);
    assert.ok(capacity(800, 30, true) < slots);
});

test('one continuous spine, necks, swollen panel lip and pointer mouth share input geometry', () => {
    const tab = {id: 'oak', y: 100, w: 46, h: 84};
    const panel = {id: 'elm', y: 300, w: 430, h: 256};
    const shapes = [outline(tab), web(tab, panel), outline(panel)];
    const runs = region(530, shapes);
    const width = y => runs.find(r => r.y <= y && r.y + r.height > y).width;
    assert.equal(width(0), 3);
    assert.ok(width(55) > 3 && width(55) < 46);
    assert.ok(width(100) >= 36 && width(100) <= 58);
    assert.ok(width(157) > 3);
    assert.ok(width(300) >= 430 && width(300) <= 446);
    assert.equal(width(529), 3);
    assert.equal(runs.reduce((n, r) => n + r.height, 0), 530);
    const mouth = outline({...tab, w: 72, mouth: 100});
    assert.ok(mouth.rim);
    assert.ok(region(200, [mouth]).find(r => r.y <= 100 && r.y + r.height > 100).width < 70);
    assert.ok(threadRegion(thread(240, 10, 30)).some(r => r.x > 5));
    assert.equal(web(tab, {...panel, y: 490}), null);
    assert.deepEqual(new Set(Array.from({length: 100}, (_, i) => seed('pod' + i))),
        new Set([-3, -2, -1, 0, 1, 2, 3]));
});

const base = defaults('file:///Bureau', 'file:///Incoming');
test('config round trips including empty strip, reorder and references to missing items', () => {
    const c = pod('x', 'collection', '  Kit  ');
    const full = add(c, ['file:///lost', 'file:///lost', 'app:org.example.Editor.desktop']);
    const all = [...base, full];
    const next = decode(encode(move(all, 3, 0)));
    assert.deepEqual(next, [full, ...base]);
    assert.equal(next[0].name, 'Kit');
    assert.deepEqual(remove(full, 'file:///lost').items, ['app:org.example.Editor.desktop']);
    assert.equal(full.items.length, 2);
    assert.deepEqual(c.items, []);
    assert.deepEqual(decode(encode([])), []);
    assert.throws(() => encode([...base, ...base]));
    assert.throws(() => encode([add(c, ['javascript:alert(1)'])]));
    assert.throws(() => add(base[0], ['file:///x']));
    assert.throws(() => add(base[2], ['file:///x']));
});

test('only explicit installed app IDs use app launch, scripts and launchers use text', () => {
    assert.equal(handler('app:org.example.Editor.desktop'), 'installed');
    assert.equal(isFile('app:org.example.Editor.desktop'), false);
    assert.ok(isFile('smb://work/share/notes.txt'));
    assert.equal(isFile('https://example.org/script.sh'), false);
    for (const uri of ['file:///a.desktop', 'file:///a.SH', 'file:///a.py'])
        assert.equal(handler(uri, 'application/octet-stream'), 'text/plain');
    assert.equal(handler('file:///a', 'application/x-desktop'), 'text/plain');
    assert.equal(handler('file:///a', 'application/x-shellscript'), 'text/plain');
    assert.equal(handler('file:///a', 'application/octet-stream', true), 'text/plain');
    assert.equal(handler('file:///a', 'inode/directory', true), 'inode/directory');
    assert.equal(handler('file:///a.pdf', 'application/pdf'), 'application/pdf');
    assert.equal(handler('app:../evil.desktop'), null);
    assert.equal(handler('file:///a\nfile:///b', 'image/png'), null);
});

test('tab poses, birth, drag, receipt, opening and reverse all come to rest', () => {
    const motion = new Motion({y: 42, w: 46, h: 84});
    const step = (opt, animate = true) => {
        const row = {w: 46, h: opt.active ? 256 : 84, y: 42, hot: opt.hot};
        const moving = motion.pose(row, opt, 1 / 60, animate);
        return {...row, moving};
    };
    const finish = opt => {
        for (let i = 0; i < 150; i++) {
            const row = step(opt);
            if (!row.moving) return row;
        }
        assert.fail('still animating');
    };
    for (const [pose, width] of Object.entries({idle: 34, hot: 72, neighbor: 50, dragging: 80}))
        assert.equal(finish({[pose]: true}).w, width);
    motion.sprout(200);
    assert.ok(step({}).y > 150);
    assert.equal(finish({}).birth, 1);
    motion.receive(40, 60);
    const first = step({}).lump;
    assert.ok(step({}).lump.x < first.x);
    assert.equal(finish({}).pulse, 0);
    assert.equal(finish({active: true, flinch: true}).w, 36);
    assert.ok(step({active: true}).lag > 0);
    const open = finish({active: true});
    assert.deepEqual([open.w, open.h, open.lag], [430, 256, 0]);
    assert.equal(finish({closing: true}).w, 46);
    motion.sprout(200);
    motion.receive(30, 30);
    const snapped = step({active: true}, false);
    assert.deepEqual([snapped.moving, snapped.w, snapped.birth, snapped.pulse], [false, 430, 1, 0]);
});

test('drag rim tracks the pointer within the tab', () => {
    const tab = {id: 'a', w: 72, h: 84, y: 100};
    const upper = outline({...tab, mouth: 82});
    const lower = outline({...tab, mouth: 118});
    assert.ok(upper.rim[0][1] < lower.rim[0][1]);
});

test('the desktop is sorted into unnamed pods; only new things are placed again', () => {
    const desk = 'file:///x/Desktop';
    const e = (name, directory = false) => ({uri: desk + '/' + name, name, directory});
    const first = sortDesktop([], [], [e('a.desktop'), e('b.png'), e('c.pdf'), e('d', true), e('e.bin')], desk);
    assert.deepEqual(first.pods.map(p => [p.takes, p.name, p.items.length]),
        kinds.map(k => [k, '', 1]));
    assert.equal(decode(encode(first.pods, {seen: first.seen, review: true})).length, 5);
    // you take the picture out, rename a pod; a second picture arrives and the pdf is deleted
    const mine = first.pods.map(p => p.takes === 'pictures' ? {...p, name: 'Shots', items: []} : p);
    const next = sortDesktop(mine, first.seen, [e('a.desktop'), e('b.png'), e('new.jpg'), e('d', true), e('e.bin')], desk);
    const by = k => next.pods.find(p => p.takes === k);
    assert.deepEqual(by('pictures').items, [desk + '/new.jpg']);
    assert.equal(by('pictures').name, 'Shots');
    assert.deepEqual(by('documents').items, []);
    assert.equal(sortDesktop(next.pods, next.seen, [e('a.desktop'), e('b.png'), e('new.jpg'), e('d', true), e('e.bin')], desk).changed, false);
});

test('a long file name loses its middle and keeps its ending', () => {
    assert.equal(shorten('notes.txt'), 'notes.txt');
    const cut = shorten('quarterly report for the whole team final v2.pdf');
    assert.equal([...cut.replace('\n', '')].length <= 24, true);
    assert.ok(cut.startsWith('quarterly') && cut.endsWith('final v2.pdf'.slice(-10)) && cut.includes('…'));
});

test('names: what a rename selects, and what it refuses', () => {
    assert.equal(stem('photo.jpg'), 5);
    assert.equal(stem('back.tar.gz'), 4);
    assert.equal(stem('😀 é.txt'), 3);
    assert.equal(stem('v1.2 notes'), 10);
    assert.equal(stem('My.folder', true), 9);
    for (const bad of ['', '  ', 'a/b', '.', '..', '.hidden', 'a\nb', 'a\0b', 'é'.repeat(128)])
        assert.ok(badName(bad), JSON.stringify(bad));
    for (const good of ['a', 'a b.txt', 'a..b', 'é'.repeat(127)])
        assert.equal(badName(good), null);
});

test('a renamed file stays in its pod, also when its ending changes; a folder takes its insides along', () => {
    const desk = 'file:///x/Desktop';
    const e = (name, directory = false) => ({uri: desk + '/' + name, name, directory});
    const first = sortDesktop([...base], [], [e('a.pdf'), e('b.pdf'), e('Trip', true), e('Tripod.jpg')], desk);
    const kit = {...add(pod('kit', 'collection', 'Kit'), [desk + '/Trip/in.jpg', desk + '/Tripod.jpg', desk + '/a.pdf'])};
    const inner = pod('inner', 'folder', 'Inner', desk + '/Trip/deep');
    const before = [...first.pods, kit, inner];
    const one = renamed(before, first.seen, desk + '/a.pdf', desk + '/a.png');
    const by = (pods, k) => pods.find(p => p.takes === k || p.id === k);
    assert.deepEqual(by(one.pods, 'documents').items, [desk + '/a.png', desk + '/b.pdf']);
    assert.equal(by(one.pods, 'folders'), by(before, 'folders')); // unchanged pods stay the same object
    const later = sortDesktop(one.pods, one.seen, [e('a.png'), e('b.pdf'), e('Trip', true), e('Tripod.jpg')], desk);
    assert.equal(later.changed, false);
    const two = renamed(one.pods, one.seen, desk + '/Trip', desk + '/Tour');
    assert.deepEqual(by(two.pods, 'kit').items, [desk + '/Tour/in.jpg', desk + '/Tripod.jpg', desk + '/a.png']);
    assert.equal(by(two.pods, 'inner').uri, desk + '/Tour/deep');
    assert.equal(sortDesktop(two.pods, two.seen, [e('a.png'), e('b.pdf'), e('Tour', true), e('Tripod.jpg')], desk).changed, false);
    assert.equal(renamed(before, undefined, desk + '/a.pdf', desk + '/z').seen, undefined);
    decode(encode(two.pods, {seen: two.seen}));
});

test('trash takes a file out of every pod and Undo puts it back in the same places', () => {
    const c = add(pod('c', 'collection', 'C'), ['file:///1', 'file:///2', 'file:///3']);
    const d = add(pod('d', 'collection', 'D'), ['file:///2']);
    const pods = [...base, c, d];
    const out = takeOut(pods, 'file:///2');
    assert.deepEqual(out.pods.slice(3).map(p => p.items), [['file:///1', 'file:///3'], []]);
    assert.deepEqual(putBack(out.pods, out.spots, 'file:///2'), pods);
    assert.equal(putBack(pods, out.spots, 'file:///2')[3], c);
});

// GNOME, reduced to its switches. `broken` ids never start.
function gnome(states, {broken = [], off = []} = {}) {
    const all = Object.fromEntries(Object.entries(states).map(([id, on]) =>
        [id, {name: id, state: on ? 1 : 2, enabled: on}]));
    const seen = [];
    return {all, seen, off: () => off, list: async () => structuredClone(all), pause: async () => {},
        set: async (id, on) => {
            all[id].enabled = on;
            all[id].state = on ? broken.includes(id) ? 3 : 1 : 2;
            seen.push(Object.values(all).filter(x => x.state === 1).length);
            return true;
        }};
}
const [zorin, gtk4, ding] = ICONS;

test('icons or pods: never neither, and a side that will not start changes nothing', async () => {
    for (const icon of ICONS) {
        const g = gnome({[icon]: false, [PODS]: true});
        await switchTo('icons', g);
        assert.deepEqual([g.all[icon].state, g.all[PODS].state], [1, 2]);
        await switchTo('pods', g);
        assert.deepEqual([g.all[icon].state, g.all[PODS].state], [2, 1]);
        assert.ok(g.seen.every(n => n >= 1));
    }
    const b = gnome({[zorin]: false, [PODS]: true}, {broken: [zorin]});
    await assert.rejects(switchTo('icons', b), /did not start/);
    assert.deepEqual([b.all[zorin].enabled, b.all[PODS].state], [false, 1]);
    const p = gnome({[zorin]: true, [PODS]: false}, {broken: [PODS]});
    await assert.rejects(switchTo('pods', p), /did not start/);
    assert.deepEqual([p.all[zorin].state, p.all[PODS].enabled], [1, false]);
    const none = gnome({[PODS]: true});
    await assert.rejects(switchTo('icons', none), /No desktop icons/);
    assert.equal(none.all[PODS].state, 1);
    await assert.rejects(switchTo('pods', gnome({[zorin]: true})), /not installed/);
});

test('the icons you last had come back, and every icons extension goes off for pods', async () => {
    const g = gnome({[zorin]: false, [ding]: false, [PODS]: true}, {off: [zorin, 'x@y', ding]});
    assert.equal(look(g.all, g.off()).icons, ding);
    await switchTo('icons', g);
    assert.equal(g.all[ding].state, 1);
    const two = gnome({[zorin]: true, [gtk4]: true, [PODS]: false});
    await switchTo('pods', two);
    assert.deepEqual([two.all[zorin].state, two.all[gtk4].state, two.all[PODS].state], [2, 2, 1]);
});

test('slim pods: every pod is in the rail or folded away, whatever fits', () => {
    for (const [name, shape] of Object.entries(SHAPES)) {
        for (const height of [420, 700, 1080, 1440]) {
            for (const count of [0, 1, 3, 8, 15, 60]) {
                const slots = slimCapacity(shape, height, count);
                for (const offset of [0, 0.4, 1, 3, count - slots]) {
                    const {y, h, rows} = slim(shape, height, count, offset), says = `${name} ${height} ${count} ${offset}`;
                    assert.ok(y >= 0 && y + h <= height, says);
                    assert.equal(rows.reduce((sum, r) => sum + (r.more ?? (r.i < count ? 1 : 0)), 0), count, says);
                    assert.equal(rows.at(-1).i, count, says);
                    rows.forEach((r, i) => assert.ok(!i || Math.abs(r.y - r.h / 2 - rows[i - 1].y - rows[i - 1].h / 2) < 1e-9, says));
                }
            }
        }
    }
});

test('a slim pod opens beside its row, on the screen, clear of the rail, at either edge', () => {
    for (const shape of Object.values(SHAPES)) {
        for (const y of [20, 400, 1060]) {
            const at = beside(shape, 1080, y), wide = across(shape), other = mirrored(at, wide);
            assert.ok(at.x > shape.wide && at.x + at.w === wide && at.y >= 0 && at.y + at.h <= 1080);
            assert.deepEqual([other.x, other.x + other.w, mirrored(other, wide)], [0, at.w, at]);
        }
    }
});

test('the region of a slim shape is its round rectangle and no more', () => {
    const runs = covered({x: 10, y: 5, w: 58, h: 200}, [0, 18, 18, 0]), at = y => runs.find(r => r.y <= y && y < r.y + r.height);
    assert.equal(runs.reduce((n, r) => n + r.height, 0), 200);
    assert.deepEqual([at(100).x, at(100).width], [10, 58]);
    assert.ok(at(5).x === 10 && at(5).width < 50 && at(204).width === at(5).width && at(23).width === 58);
    assert.ok(runs.length < 30);
});

test('lines from the desktop: what makes no sense is left alone', () => {
    assert.deepEqual([said('close'), said('800x600'), said('{"dress":null}'), said('{"gone":"a"}')], [{close: true}, {size: [800, 600]}, {dress: null}, {pod: {gone: 'a'}}]);
    for (const line of ['', '{', '[]', 'null', '7', '{"x":1}', 'closed', '800x'])
        assert.equal(said(line), null, line);
});
