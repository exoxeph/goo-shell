import test from 'node:test';
import assert from 'node:assert/strict';
import {Builds} from '../extensions/goocat@local/builds.js';

const run = (runId, tone, over = {}) => ({runId, tone, repo: 'me/shop', title: 'tests', detail: 'main', yours: true, running: false,
    updatedAt: `2026-12-25T10:0${runId}:00Z`, url: `https://example.com/${runId}`, ...over});
const names = list => list.map(e => `${e.event} ${e.text}`);

test('what is there at first is old news', () => {
    assert.deepEqual(new Builds().read([run(1, 'negative')]), []);
});
test('a build fails, stays failed quietly, then is fixed', () => {
    const builds = new Builds();
    builds.read([run(1, 'positive')]);
    const failed = builds.read([run(2, 'negative'), run(1, 'positive')]);
    assert.deepEqual(names(failed), ['failed Build failed in shop: tests']);
    assert.equal(failed[0].open.url, 'https://example.com/2');
    assert.deepEqual(builds.read([run(2, 'negative'), run(1, 'positive')]), []);
    assert.deepEqual(builds.read([run(3, 'warning', {running: true}), run(2, 'negative')]), [], 'still running');
    assert.deepEqual(names(builds.read([run(3, 'positive'), run(2, 'negative')])), ['fixed Fixed in shop: tests']);
});
test('running the same one again counts', () => {
    const builds = new Builds();
    builds.read([run(1, 'negative')]);
    assert.deepEqual(names(builds.read([run(1, 'positive')])), ['fixed Fixed in shop: tests']);
});
test('someone else’s builds and an ordinary success are nothing', () => {
    const builds = new Builds();
    builds.read([run(1, 'positive')]);
    assert.deepEqual(builds.read([run(2, 'positive'), run(3, 'negative', {yours: false, title: 'other'})]), []);
});
test('a list that comes back empty for a moment changes nothing', () => {
    const builds = new Builds();
    builds.read([run(1, 'negative')]);
    builds.read([]);
    assert.deepEqual(builds.read([run(1, 'negative')]), []);
});
test('another branch is another build', () => {
    const builds = new Builds();
    builds.read([run(1, 'negative')]);
    assert.deepEqual(builds.read([run(2, 'positive', {detail: 'dev'}), run(1, 'negative')]), []);
});
test('an empty list before the first real one is not a first look', () => {
    const builds = new Builds();
    builds.read([]);
    assert.deepEqual(builds.read([run(1, 'negative')]), []);
});
