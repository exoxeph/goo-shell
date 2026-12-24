import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parse, serialize, replaceBlock, inline} from '../extensions/deskwidgets@local/notes/markdown.js';
import * as board from '../extensions/deskwidgets@local/board/model.js';
import {describe, metadata} from '../extensions/deskwidgets@local/agents/model.js';

const answer = readFileSync(new URL('shot@test/answer.md', import.meta.url), 'utf8');
const legacy = '<span style="color:#aa44ff">🌱 **seed**</span> @{2027-01-02} @@{12:30} <!-- done: 2027-01-03 -->';
const types = blocks => blocks.map(b => b.type);

test('exact UTF-8 slices, including mixed endings and EOF', () => {
    for (const text of ['', '\r\n\r\n', 'a  \r\nb\n \t\r\nlast  ', legacy, answer,
        answer.trimEnd().replaceAll('\n', '\r\n'), '~~~js\r\n## x\n- [ ] y  ', '\n\n# 🌱\n\n']) {
        const blocks = parse(text);
        assert.deepEqual(Buffer.from(serialize(blocks)), Buffer.from(text));
        for (const block of blocks) assert.ok(block.raw.length);
    }
});

test('answer structure and nested tasks', () => {
    const blocks = parse(answer).filter(b => b.type !== 'blank');
    assert.deepEqual(types(blocks), ['heading', 'paragraph', 'heading', 'item', 'item', 'item',
        'item', 'item', 'callout', 'table', 'heading', 'paragraph', 'code', 'divider', 'paragraph', 'paragraph']);
    assert.equal(blocks[2].level, 2);
    assert.equal(blocks[3].marker, '1.');
    assert.deepEqual(blocks.slice(5, 8).map(b => [b.indent.length, b.checked]), [[3,true],[3,false],[5,false]]);
    assert.equal(blocks[8].kind, 'note');
    assert.equal(blocks[9].raw.split('\n').length, 5);
    assert.equal(blocks[12].info, 'js');
});

test('a fence consumes structural lines until a matching close or EOF', () => {
    const raw = '````md\n## x\n```\n- [ ] y\n\n~~~\n';
    assert.deepEqual(types(parse(raw)), ['code']);
    assert.equal(parse(raw)[0].closed, false);
    const blocks = parse(raw + '`````\n> end');
    assert.equal(blocks[0].closed, true);
    assert.equal(blocks[1].type, 'quote');
});

test('replace only the requested occurrence and re-split a paste', () => {
    const before = legacy + '\r\n\r\nold  \r\n\n';
    const after = '\r\n- [x] end  ';
    const blocks = parse(before + 'old  \r\n' + after);
    for (const raw of ['new\r\n', '# new\n\n- one\n- two\r\n', '~~~\n']) {
        const result = replaceBlock(blocks, 4, raw);
        assert.equal(serialize(result), before + raw + after);
        if (raw.startsWith('#')) assert.deepEqual(types(result.slice(4)), ['heading','blank','item','item','blank','item']);
        if (raw.startsWith('~')) assert.equal(result.at(-1).raw, raw + after);
    }
    assert.equal(serialize(blocks), before + 'old  \r\n' + after);
});

test('inline source, nested colour and literal code', () => {
    const tokens = inline(legacy);
    assert.equal(serialize(tokens), legacy);
    assert.deepEqual(types(tokens), ['color','text','date','text','time','text','done']);
    assert.equal(tokens[0].color, '#aa44ff');
    const bold = tokens[0].children[1];
    assert.equal(bold.type, 'bold');
    assert.equal(bold.start, legacy.indexOf('**'));
    const line = '*a* ~~b~~ ==c== `**d**` [e](https://example.invalid) ![f](local.png) \\*';
    const parts = inline(line);
    assert.equal(serialize(parts), line);
    assert.deepEqual(types(parts.filter(p => p.type !== 'text')), ['italic','strike','highlight','code','link','image','escape']);
});

function inspect(lines) {
    const text = ['## Lane', '- [ ] Sample', ...lines].join('\n');
    const model = board.parse(text);
    assert.equal(board.serialize(model), text);
    const cards = model.columns.flatMap(board.cards);
    return {columns: model.columns.length, count: cards.length, ...describe(cards[0], 'Lane')};
}

test('board keeps indented Markdown but reserves stamped quotes even in fences', () => {
    const body = ['> quote', '> [!note] box', '', '```md', '## fake', '- [ ] fake', '```'];
    const safe = inspect(body.map(line => '  ' + line));
    assert.equal(safe.details, body.join('\n'));
    assert.deepEqual([safe.columns, safe.count, safe.comments.length], [1, 1, 0]);
    const stamp = '  > [bot · 2027-01-01 12:00] sample';
    assert.ok(metadata(stamp));
    const collision = inspect(['  ```', stamp, '  ```']);
    assert.equal(collision.comments[0].text, 'sample');
    assert.equal(collision.details, '```\n```');
});

test('board loses detail ownership on bare blanks and parses unprefixed code as structure', () => {
    assert.equal(inspect(['  first', '', '  last']).details, 'first');
    const broken = inspect(['  ```', '## fake', '- [ ] fake', '  ```']);
    assert.deepEqual([broken.columns, broken.count, broken.details], [2, 2, '```']);
});

import {lines, continuation, tokens, sourcePosition} from '../extensions/deskwidgets@local/notes/prose.js';
import {locate, splice, joinPrevious} from '../extensions/deskwidgets@local/notes/edit.js';
import {record, travel} from '../extensions/deskwidgets@local/notes/history.js';
import * as Ink from '../extensions/deskwidgets@local/notes/ink.js';

test('previews hide syntax, preserve source indices and escape untrusted text', () => {
    const preview = lines(answer);
    assert.equal(preview.length, answer.split('\n').length);
    assert.equal(preview[0].plain, 'How to compare two batches of seeds');
    assert.ok(preview.some(l => l.plain === 'Tray layout'));
    assert.ok(preview.some(l => l.plain === 'Repeat at dusk' && l.markup.startsWith('☐')));
    assert.ok(!preview.some(l => /\*\*|==|\| |\[!note\]|`/.test(l.plain)));
    const [line] = lines(legacy);
    assert.equal(line.plain.trim(), '🌱 seed @{2027-01-02} @@{12:30}');
    assert.ok(line.markup.includes('foreground="#aa44ff"'));
    assert.equal(lines('**<b>&**')[0].markup, '<b>&lt;b&gt;&amp;</b>');
    assert.equal(lines('```md\n- [ ] literal\n```')[1].plain, '- [ ] literal');
    assert.deepEqual(tokens('const a = 2 < 3', 'js').map(t => t.start), [0, 10, 14]);
});

test('list continuation respects indentation, numbering and empty items', () => {
    assert.equal(continuation('   - [x] test'), '   - [ ] ');
    assert.equal(continuation('9. item'), '10. ');
    assert.equal(continuation('  + '), '');
    assert.equal(continuation('- [ ] '), '');
    assert.equal(continuation('a'), null);
});

test('formatting preserves pen colours and Unicode positions', () => {
    const {text, ink} = Ink.parse('<span style="color:#aa44ff">🌱</span> ok');
    const [bold, colours, pos] = splice(text, ink, 0, 1, '**', '**', true);
    assert.equal(pos, 5);
    assert.equal(Ink.serialize(bold, colours), '**<span style="color:#aa44ff">🌱</span>** ok');
    const [highlight] = splice(text, ink, 0, 1, '<mark style="background-color:#77dfae">', '</mark>', true);
    assert.equal(lines(highlight)[0].plain, text);
    assert.match(lines(highlight)[0].markup, /background="#77dfae"/);
    assert.match(lines('==test==')[0].markup, /background="#f5dc75"/);
});

test('caret follows paste into a blank slice, CRLF list continuation and trailing EOF', () => {
    const blocks = parse('# title\r\n\r\nend');
    blocks[1].raw = answer + '\r\n';
    assert.deepEqual(locate(blocks, 1, answer), [parse('# title\r\n' + answer).length, 0]);
    assert.deepEqual(locate([{raw: '- a\r\n- 🌱'}], 0, '- a\r\n- 🌱'), [1, 3]);
    assert.deepEqual(locate([{raw: 'abc\n'}], 0, 'abc\n'), [1, 0]);
});

test('history follows each document across block switches and resets on external change', () => {
    const doc = {text: 'one\n\ntwo'};
    const original = doc.text;
    record(doc, 'new\n\ntwo', 0, 1);
    doc.text = 'new\n\ntwo';
    assert.equal(travel({text: doc.text}, false, 0, 0), null);
    assert.deepEqual(travel(doc, false, 2, 3), {text: original, index: 0, caret: 1});
    doc.text = original;
    assert.deepEqual(travel(doc, true, 0, 1), {text: 'new\n\ntwo', index: 2, caret: 3});
    doc.text = 'external';
    assert.equal(travel(doc, false, 2, 3), null);
});

import {detailLines, detailsText, editedTitle, visibleText} from '../extensions/deskwidgets@local/agents/model.js';
import {preview} from '../extensions/deskwidgets@local/board/preview.js';

const cardId = '  <!-- card: 11111111-1111-4111-8111-111111111111 -->';
const runId = '  <!-- run: 22222222-2222-4222-8222-222222222222 -->';
const comment = '  > [bot · 2027-01-01 13:45] keep  ';
const since = '  <!-- since: 2027-01-01T13:00 -->';
const title = 'Trial @working(bot 2027-01-01T13:40) @{2027-02-01} @@{12:30}  <!-- done: 2027-01-01 -->';

test('detail adapter edits exactly one checkbox byte, preserving interleaved metadata and neighbours', () => {
    const raw = ['## Todo', '- [ ] ' + title, cardId, '  **First**  ', comment, '    - [ ] nested',
        since, '  ', '  > quote', '  ```md', '  ## fake', '  - [ ] fake', '  ```',
        '- [ ] Other  ', '  extra 🌱  ', runId].join('\r\n');
    const model = board.parse(raw);
    const [card] = board.cards(model.columns[0]);
    const text = detailsText(card.details);
    assert.equal(text, '**First**  \n  - [ ] nested\n\n> quote\n```md\n## fake\n- [ ] fake\n```');
    assert.equal(describe(card, 'Todo').details, text);
    assert.deepEqual(detailLines(card.details, text), card.details);
    card.details = detailLines(card.details, text.replace('[ ] nested', '[x] nested'));
    card.text = editedTitle(card, visibleText(card));
    assert.equal(board.serialize(model), raw.replace('[ ] nested', '[x] nested'));
    assert.equal(editedTitle(card, visibleText(card).replace('Trial', 'Next')), title.replace('Trial', 'Next'));
    assert.equal(editedTitle(card, visibleText(card).replace('12:30', '15:00')), title.replace('12:30', '15:00'));
    const legacyTitle = 'Trial <!-- done: 2027-01-01 --> @working(bot 2027-01-01T13:40)';
    assert.equal(editedTitle({text: legacyTitle}, 'Next'), legacyTitle.replace('Trial', 'Next'));
    assert.deepEqual(preview(card), {summary: 'First', total: 1, done: 1});
});

test('board details add two spaces even for blanks, nested tasks and structural fence content', () => {
    const source = '> [!note] test\r\n\r\n  + [x] task\r\n```\r\n## test\r\n- [ ] fake\r\n```\r\n';
    const details = detailLines([runId], source);
    assert.deepEqual(details, ['  > [!note] test', '  ', '    + [x] task', '  ```', '  ## test', '  - [ ] fake', '  ```', '  ', runId]);
    assert.equal(inspect(details).details, source.replaceAll('\r\n', '\n'));
    const old = [cardId, '  first', comment, '  last', since];
    assert.deepEqual(detailLines(old, 'extra\nfirst\nlast'), [cardId, '  extra', '  first', comment, '  last', since]);
    assert.deepEqual(detailLines(old, ''), [cardId, comment, since]);
    assert.deepEqual(detailLines(['  ', cardId], ''), ['  ', cardId]);
});

test('reserved lines are rejected even in pasted fences without changing the input', () => {
    for (const line of [cardId, runId, comment, since]) {
        const original = ['  first', line];
        assert.throws(() => detailLines(original, '```\n' + line.slice(2) + '\n```'), /Line 2.*reserved/);
        assert.deepEqual(original, ['  first', line]);
        assert.equal(detailsText(detailLines(original, line)), line);
    }
});

test('rendered clicks map through heading markers, Unicode and hidden delimiters', () => {
    assert.equal(sourcePosition('Select these words', 7), 7);
    assert.equal(sourcePosition('## 🌱 **seed**', 2), 7);
    assert.equal(sourcePosition('  - [ ] first', 1), 9);
    assert.equal(sourcePosition('A [link](local) here', 7), 16);
    assert.equal(sourcePosition('last  ', -1), 6);
});

test('joining blocks removes only the adjacent ending and keeps the caret at the join', () => {
    const blocks = parse('# 🌱  \r\n- second\r\n- last  ');
    assert.deepEqual(joinPrevious(blocks, 1), {text: '# 🌱  - second\r\n- last  ', position: [0, 5]});
    assert.deepEqual(joinPrevious(parse('one\n\ntwo'), 2), {text: 'one\ntwo', position: [0, 4]});
    assert.equal(serialize(blocks), '# 🌱  \r\n- second\r\n- last  ');
});

test('JavaScript keywords at byte zero and inside the function use the same colour', () => {
    const [first] = tokens('function rate(count, total) {', 'js');
    const [second] = tokens('    return count;', 'js');
    assert.deepEqual([first.start, first.end, second.start, second.end], [0, 8, 4, 10]);
    assert.equal(first.color, second.color);
});
