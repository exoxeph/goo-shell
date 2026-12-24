// The agents' attach_picture tool: only real pictures get in, and cards and notes link them.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {service} from '../extensions/deskwidgets@local/agents/tools.mjs';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'attach-'));
const png = path.join(root, 'shot.png');
fs.writeFileSync(png, Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'));
const secret = path.join(root, 'secret.png');
fs.writeFileSync(secret, 'token');
const notes = path.join(root, 'notes-home');
const call = (name, args) => service(notes)(name, args, 'Test', []);
process.on('exit', () => fs.rmSync(root, {recursive: true, force: true}));

test('a picture goes into a card', () => {
    const card = call('add_card', {board: 'work', column: 'Todo', title: 'Bug', details: 'See below'});
    const after = call('attach_picture', {board: 'work', id: card.id, file: png});
    assert.match(after.details, /See below\n\n!\[picture\]\(\.\.\/notes\/attachments\/agent-[\w-]+\.png\)$/);
    assert.equal(fs.readdirSync(path.join(notes, 'notes/attachments')).length, 1);
});

test('a picture goes into notes at any depth', () => {
    for (const [file, link] of [['inbox.md', 'notes/attachments/'], ['notes/a.md', 'attachments/'],
        ['notes/trips/b.md', '../attachments/']]) {
        call('create_note', {path: file, text: 'hello'});
        call('attach_picture', {path: file, file: png});
        assert.ok(fs.readFileSync(path.join(notes, file), 'utf8').startsWith(`hello\n\n![picture](${link}agent-`), file);
    }
});

test('anything that is not a picture is refused and nothing is copied', () => {
    const before = fs.readdirSync(path.join(notes, 'notes/attachments')).length;
    assert.throws(() => call('attach_picture', {path: 'notes/a.md', file: secret}), /Not a PNG/);
    assert.throws(() => call('attach_picture', {path: 'notes/a.md', file: 'shot.png'}), /full path/);
    assert.throws(() => call('attach_picture', {path: '../x.md', file: png}));
    assert.throws(() => call('attach_picture', {file: png}));
    assert.throws(() => call('attach_picture', {path: 'notes/missing.md', file: png}));
    assert.equal(fs.readdirSync(path.join(notes, 'notes/attachments')).length, before);
});
