import test from 'node:test';
import assert from 'node:assert/strict';
import {diffBoards, openCards, reminders} from '../extensions/goocat@local/boards.js';
import * as model from '../extensions/deskwidgets@local/board/model.js';
import * as agents from '../extensions/deskwidgets@local/agents/model.js';

const id = n => `  <!-- card: 00000000-0000-0000-0000-00000000000${n} -->`;
const board = text => model.parse(text);
const kit = {...model, ...agents};
const doing = '@working(Claude 2026-12-25T10:00)';

test('an agent takes a card and finishes it', () => {
    const a = board(`## Todo\n- [ ] Fix login\n${id(1)}\n## Doing\n## Review\n`);
    const b = board(`## Todo\n## Doing\n- [/] Fix login ${doing}\n${id(1)}\n## Review\n`);
    const c = board(`## Todo\n## Doing\n## Review\n- [ ] Fix login\n${id(1)}\n- [ ] Other\n${id(2)}\n`);
    assert.deepEqual(diffBoards(a, b, kit), [{kind: 'started', title: 'Fix login'}]);
    assert.deepEqual(diffBoards(b, c, kit), [{kind: 'finished', title: 'Fix login'}]);
    assert.deepEqual(diffBoards(b, b, kit), []);
});
test('finishing a card yourself counts too', () => {
    const a = board(`## Todo\n- [ ] C\n${id(3)}\n- [ ] D\n${id(4)}\n## Done\n`);
    const b = board(`## Todo\n- [ ] D\n${id(4)}\n## Done\n- [x] C\n${id(3)}\n`);
    assert.deepEqual(diffBoards(a, b, kit), [{kind: 'finished', title: 'C'}]);
});
test('giving a card back is not finishing it', () => {
    const b = board(`## Todo\n## Doing\n- [/] Fix login ${doing}\n${id(1)}\n`);
    const c = board(`## Todo\n- [ ] Fix login\n${id(1)}\n## Doing\n`);
    assert.deepEqual(diffBoards(b, c, kit), []);
});
test('the last open card of a board', () => {
    const rest = `- [x] A\n${id(1)}\n- [x] B\n${id(2)}\n`;
    const a = board(`## Todo\n- [ ] C\n${id(3)}\n## Done\n${rest}`);
    const b = board(`## Todo\n## Done\n${rest}- [x] C\n${id(3)}\n`);
    assert.deepEqual(diffBoards(a, b, kit), [{kind: 'cleared', title: 'C'}]);
});
test('deleting the last open card is no triumph', () => {
    const a = board(`## Todo\n- [ ] C\n${id(3)}\n## Done\n- [x] A\n${id(1)}\n- [x] B\n${id(2)}\n`);
    const b = board(`## Todo\n## Done\n- [x] A\n${id(1)}\n- [x] B\n${id(2)}\n`);
    assert.deepEqual(diffBoards(a, b, kit), []);
});
test('open cards', () => {
    assert.equal(openCards(board('## Todo\n## Done\n- [x] A\n'), kit).length, 0);
    assert.equal(openCards(board('## Todo\n- [ ] A\n## Done\n- [x] B\n## Archive\n- [ ] old\n'), kit).length, 1);
});
test('what to be reminded of, and when', () => {
    const b = board(`## Todo\n- [ ] Call Ana #home @{2026-12-25} @@{14:30}\n${id(1)}\n- [ ] Pay rent @{2026-12-25}\n${id(2)}\n` +
        `- [x] Done @{2026-12-25} @@{15:00}\n${id(3)}\n- [ ] Later @{2027-01-02}\n${id(4)}\n`);
    const found = reminders(b, kit);
    assert.deepEqual(found.map(r => [r.title, r.at.getHours(), r.at.getMinutes()]), [['Call Ana', 14, 30], ['Pay rent', 9, 0], ['Later', 9, 0]]);
    assert.equal(new Set(found.map(r => r.key)).size, 3);
});
