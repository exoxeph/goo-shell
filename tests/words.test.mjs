import test from 'node:test';
import assert from 'node:assert/strict';
import {ago, words} from '../extensions/deskwidgets@local/widgets/projects/words.js';

const NOW = 1e9, DAY = 86400;
const news = {loaded: true, total: 3, kept: 0, waiting: [{key: 'a', project: 'a', path: 'a', name: 'a', files: 1, commits: 2}, {key: 'copy', project: 'a', path: 'copy', name: 'a', branch: 'b', files: 0, commits: 1}],
    recent: [{key: 'c', path: 'c', name: 'c', lastCommit: NOW - 3 * DAY}, {key: 'd', path: 'd', name: 'd', lastCommit: NOW, kept: true}]};

test('the projects card never says all is backed up before it knows', () => {
    for (const unknown of [null, {loaded: false}, {loaded: true, total: 0}])
        assert.ok(words(unknown, 4).says && !words(unknown, 4).safe);
});

test('the projects card names what is only here first, then what you worked on last', () => {
    const now = words(news, 3, NOW);
    assert.deepEqual([now.title, now.right, now.safe], ['Only on this laptop', '1 of 3', false]);
    assert.deepEqual(now.lines.map(({name, says}) => [name, says]), [['a', '1 file, 2 commits'], ['a', '1 commit'], ['c', 'backed up']]);
    const safe = words({...news, waiting: []}, 4, NOW);
    assert.deepEqual([safe.title, safe.right], ['All backed up', '3 projects']);
    assert.deepEqual(safe.lines.map(({says}) => says), ['3 days ago', 'stays here']);
    assert.equal(words({...news, waiting: [], kept: 1}, 4, NOW).right, '1 stays here');
});

test('how long ago a project was worked on', () => {
    assert.deepEqual([0, 1, 5, 20, 90, 800].map(days => ago(NOW - days * DAY, NOW)), ['today', 'yesterday', '5 days ago', '2 weeks ago', '3 months ago', '2 years ago']);
});
