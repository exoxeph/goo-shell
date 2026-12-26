import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import test from 'node:test';
import {arrival} from '../extensions/goo-shell@local/arrival.js';
import {isNewer} from '../extensions/goo-shell@local/versions.js';
import {NEWS, newsSince, turnsOn} from '../extensions/goo-shell@local/whatsnew.js';
import {place} from '../extensions/goo-shell@local/tools/placing.js';

const at = over => arrival({firstRun: false, tourDue: false, login: true, seen: '0.0.3', running: '0.0.3', sheetSeen: true, ...over});

test('one thing at login, and a new install only gets its own', () => {
    assert.equal(at({firstRun: true, seen: '', sheetSeen: false, tourDue: true}), 'welcome');
    assert.equal(at({tourDue: true, seen: '', sheetSeen: false}), 'tour');
    assert.equal(at({sheetSeen: false}), 'sheet');
    assert.equal(at({}), null);
});
test('news once after an update, and never at an unlock', () => {
    assert.equal(at({seen: '0.0.2'}), 'news');
    assert.equal(at({seen: ''}), 'news');               // from before there was news
    assert.equal(at({seen: '0.0.2', login: false}), null);
    assert.equal(at({seen: '0.0.9'}), null);            // back to an older one
});
test('a tour that a lock cut short comes back after it', () => {
    assert.equal(at({tourDue: true, login: false}), 'tour');
});
test('skipped versions are told together, newest first', () => {
    const news = {'0.0.2': [{title: 'b'}], '0.0.10': [{title: 'd'}], '0.0.3': [{title: 'c'}], '0.0.1': [{title: 'a'}]};
    assert.deepEqual(newsSince('0.0.1', '0.0.10', news).map(i => i.title), ['d', 'c', 'b']);
    assert.deepEqual(newsSince('0.0.2', '0.0.3', news).map(i => i.title), ['c']);
    assert.deepEqual(newsSince('', '0.0.3', news).map(i => i.title), ['c']);
    assert.deepEqual(newsSince('0.0.3', '0.0.3', news), []);
});
test('no news to tell is nothing to show', () => {
    assert.equal(arrival({firstRun: false, tourDue: false, login: true, seen: '9.0.0', running: '9.0.1', sheetSeen: true}), null);
});
test('the version in this tree has news, and it names add-ons that are here', () => {
    const {'version-name': version} = JSON.parse(readFileSync(new URL('../extensions/goo-shell@local/metadata.json', import.meta.url)));
    assert.ok(NEWS[version]?.length, version);
    for (const {title, line, turnOn} of Object.values(NEWS).flat()) {
        assert.ok(title.length < 40 && line.length < 120, title);
        assert.ok(!turnOn || existsSync(new URL(`../extensions/${turnOn}`, import.meta.url)), turnOn);
    }
});
test('an update switches the new add-on on, unless it was switched off by hand', () => {
    const items = [{title: 'a'}, {title: 'b', turnOn: 'cat@x'}];
    assert.deepEqual(turnsOn(items, {enabled: [], disabled: []}), ['cat@x']);
    assert.deepEqual(turnsOn(items, {enabled: ['cat@x'], disabled: []}), []);
    assert.deepEqual(turnsOn(items, {enabled: [], disabled: ['cat@x']}), []);
});
test('a step the news names is in the tour', () => {
    const tour = readFileSync(new URL('../extensions/goo-shell@local/tools/steps.js', import.meta.url), 'utf8');
    for (const {step} of Object.values(NEWS).flat())
        assert.ok(!step || tour.includes(`{id: '${step}'`), step);
});
test('versions compare as numbers', () => {
    assert.ok(isNewer('0.0.10', '0.0.9') && !isNewer('0.0.3', '0.0.3') && !isNewer('x', '0.0.3'));
});

const room = [0, 0, 1920, 1200];
const apart = (a, b) => a[2] <= b[0] || a[0] >= b[2] || a[3] <= b[1] || a[1] >= b[3];
test('the card never covers what it talks about and never leaves the screen', () => {
    for (const [w, h] of [[1920, 1200], [1366, 768], [1024, 640]]) {
        for (const target of [[w / 2 - 90, 0, w / 2 + 90, 36], [30, 60, 460, 260], [0, 100, 80, 500], [w - 500, 40, w - 20, h - 80],
            [w - 200, h - 48, w, h], [0, h - 48, 200, h], [w - 60, 0, w - 20, 30]]) {
            const [x, y] = place(target, 340, 220, [0, 0, w, h], 90), card = [x, y, x + 340, y + 220];
            assert.ok(x >= 0 && y >= 0 && x + 340 <= w && y + 220 <= h, `${target} on ${w}: ${card}`);
            assert.ok(apart(card, target), `${target} on ${w}: ${card}`);
        }
    }
});
test('nothing to point at: the middle', () => {
    assert.deepEqual(place(null, 340, 220, room, 90), [790, 490]);
});
