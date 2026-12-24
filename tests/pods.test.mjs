import {sortDesktop, kinds} from '../extensions/deskpods@local/sort.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {Spring, Motion, FAST, SLOW, BURST, FLINCH, advance} from '../extensions/deskpods@local/springs.js';
import {capacity, reveal, layout} from '../extensions/deskpods@local/folds.js';
import {seed, outline, region, web, thread, threadRegion} from '../extensions/deskpods@local/outline.js';
import {shorten, add, remove, move, defaults, decode, encode, pod, handler, isFile} from '../extensions/deskpods@local/store.js';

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
