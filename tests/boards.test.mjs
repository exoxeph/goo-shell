import test from 'node:test';
import assert from 'node:assert/strict';
import {openCards, reminders} from '../extensions/goocat@local/boards.js';
import * as model from '../extensions/deskwidgets@local/board/model.js';
import * as agents from '../extensions/deskwidgets@local/agents/model.js';

const id = n => `  <!-- card: 00000000-0000-0000-0000-00000000000${n} -->`;
const board = text => model.parse(text);
const kit = {...model, ...agents};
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
