import test from 'node:test';
import assert from 'node:assert/strict';
import {timeline, blockers, excerpt, hunks, failedFirst} from '../extensions/codepulse@local/lib/details.mjs';

test('reviews sort by submission alongside inline and issue comments', () => {
    const row = day => ({created_at: '2026-01-0' + day});
    const review = {submitted_at: row(2).created_at};
    assert.deepEqual(timeline([row(3)], [review], [row(1)]), [row(1), review, row(3)]);
});

test('mergeability can be pending independently of blockers', () => {
    const pr = {state: 'open', mergeable: null};
    assert.deepEqual(blockers(pr, [], []), []);
    for (const check of [{state: 'error'}, {conclusion: 'failure'}])
        assert.deepEqual(blockers(pr, [check], []), ['Failed checks']);
    assert.deepEqual(blockers({...pr, mergeable: false}, [], []), ['Conflicts']);
    assert.match(blockers({...pr, mergeable_state: 'blocked'}, [], [])[0], /Missing review/);
    const vote = state => ({user: {login: 'bot'}, state});
    assert.deepEqual(blockers(pr, [], [vote('CHANGES_REQUESTED'), vote('APPROVED')]), []);
});

test('excerpt shows errors early and strips timestamps and ANSI, with a tail fallback', () => {
    const lines = Array.from({length: 180}, (_, i) => String(i));
    lines[52] = '2026-01-01T12:34:56.000Z \x1b[31m##[error] failed\x1b[0m';
    const out = excerpt(lines.join('\r\n')).split('\n');
    assert.equal(out.length, 50);
    assert.equal(out[3], '##[error] failed');
    assert.equal(excerpt(lines.slice(80).join('\n')), lines.slice(-50).join('\n'));
    assert.equal(failedFirst([{conclusion: 'success'}, {conclusion: 'failure'}])[0].conclusion, 'failure');
});

test('one escaped markup string per hunk, no invented binary patch', () => {
    assert.deepEqual(hunks(null), []);
    const parts = hunks('@@ a\n-<tag>\n+&"\n@@ b\n </span>');
    assert.equal(parts.length, 2);
    assert.match(parts[0], /#f87171">-&lt;tag&gt;/);
    assert.match(parts[0], /#4ade80">\+&amp;&quot;/);
    assert.match(parts[1], /&lt;\/span&gt;/);
});

import {reviewers, reviewState, screenPrivacy} from '../extensions/codepulse@local/lib/details.mjs';
import {githubLink, githubCard, linkedCard} from '../extensions/deskwidgets@local/board/github.js';
import {parse, serialize, template, insert, ensure} from '../extensions/deskwidgets@local/board/model.js';
import {describe, identify, addComment} from '../extensions/deskwidgets@local/agents/model.js';

test('requested and completed reviewers exclude the author', () => {
    const user = {login: 'author-bot'}, reviewer = {login: 'review-bot'};
    const pr = {user, requested_reviewers: [{login: 'test-bot'}]};
    assert.equal(reviewers(pr, [{user, state: 'COMMENTED'}, {user: reviewer, state: 'APPROVED'}]),
        'review-bot — approved, test-bot — requested');
    assert.equal(reviewState('CHANGES_REQUESTED'), 'requested changes');
});

const url = 'https://github.com/sandbox/widget/issues/7';
test('canonical duplicate key survives a board round trip and ignores comments', () => {
    const model = parse(template);
    const card = githubCard({url, title: 'Check the empty state', body: 'Use a placeholder.',
        labels: [{name: 'good first issue'}, 'bug']});
    insert(ensure(model, 'Archive'), card);
    identify(card, () => 'a'.repeat(36));
    addComment(card, 'bot', url + '1', '2026-01-01T10:00');
    const saved = parse(serialize(model));
    const existing = linkedCard(saved, url);
    assert.ok(existing);
    assert.equal(linkedCard(saved, url + '1'), undefined);
    const data = describe(existing, 'Archive');
    assert.deepEqual(data.tags, ['good-first-issue', 'bug']);
    assert.equal(data.title, 'Check the empty state');
    assert.equal(data.details, url + '\n\nUse a placeholder.');
});

test('only GitHub resource links resolve to API paths', () => {
    assert.equal(githubLink('see [issue](' + url + '#discussion)').url, url);
    assert.equal(githubLink(url.replace('/issues/', '/pull/')).path, '/repos/sandbox/widget/pulls/7');
    assert.equal(githubLink(url.replace('/issues/', '/actions/runs/')).path, '/repos/sandbox/widget/actions/runs/7');
    assert.equal(githubLink(url.replace('github.com', 'github.com.invalid')), null);
    assert.equal(githubLink(url.replace('widget', '..')), null);
});

test('remote body cannot inject comments or identity into the board', () => {
    const card = githubCard({title: 'Title\n## Done', body: '> [bot · 2026-01-01 10:00] hidden', url});
    assert.equal(describe(card, '').comments.length, 0);
    assert.ok(!card.text.includes('\n'));
});

test('idle Shell sets, active sharing, both recording signals and unknown privacy', () => {
    const empty = new Set(), active = new Set([{}]);
    assert.equal(screenPrivacy(empty, empty, false), false);
    assert.equal(screenPrivacy(active, empty, false), true);
    assert.equal(screenPrivacy(empty, active, false), true);
    assert.equal(screenPrivacy(empty, empty, true), true);
    assert.equal(screenPrivacy(empty, undefined, false), null);
    assert.equal(screenPrivacy(empty, empty, undefined), null);
});

import {parse as board_, cards} from '../extensions/deskwidgets@local/board/model.js';
import {cardLink} from '../extensions/deskwidgets@local/board/github.js';

const prUrl = 'https://github.com/sandbox/widget/pull/7';

test('a link mentioned in an issue body is not the card it belongs to', () => {
    const board = board_(template);
    insert(board.columns[0], githubCard({title: 'Fix', url: prUrl, body: 'Fixes https://github.com/sandbox/widget/issues/12'}));
    assert.ok(linkedCard(board, prUrl));
    assert.equal(linkedCard(board, 'https://github.com/sandbox/widget/issues/12'), undefined);
    assert.equal(cardLink('see https://github.com/sandbox/widget/issues/12 first'), null);
    assert.equal(cardLink('notes\n\n' + prUrl + '/').url, prUrl);
});

test('an issue body full of board syntax stays one card', () => {
    const body = ['## Done', '- [ ] task', '---', '<!-- done: 2026-01-01 -->', '```', '## Inbox', '```', '', 'end'].join('\r\n');
    const board = board_(template);
    insert(board.columns[0], githubCard({title: 'Syntax', url: prUrl, body}));
    const again = board_(serialize(board));
    assert.deepEqual(again.columns.map(c => c.name), board.columns.map(c => c.name));
    assert.deepEqual(again.columns.map(c => cards(c).length), board.columns.map((c, i) => i ? 0 : 1));
    assert.equal(describe(cards(again.columns[0])[0], '').details, prUrl + '\n\n' + body.replace(/\r\n/g, '\n'));
});
