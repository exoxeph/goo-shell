// SPDX-License-Identifier: GPL-3.0-or-later
// A program started from the desktop must not hold it up: GLib copies the whole process for it (25 to 100 ms in which nothing moves) unless
// it may leave our files open, and has no folder to go to.
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';

const root = new URL('../extensions/', import.meta.url).pathname;
// what runs by itself, and the Super key; what else a click starts may take its moment
const files = ['codepulse@local/git.js', 'codepulse@local/secret.js', 'deskwidgets@local/host/text.js', 'deskwidgets@local/wifi/pinger.js',
    'deskwidgets@local/updates/sources.js', 'deskwidgets@local/widgets/music/spectrum.js', 'notchlaunch@local/extension.js'];

for (const file of files) {
    test(`${file} starts programs without a copy of the desktop`, () => {
        const text = readFileSync(root + file, 'utf8');
        const many = pattern => text.match(pattern)?.length ?? 0;
        assert.ok(many(/SubprocessFlags\.INHERIT_FDS/g) >= Math.max(1, many(/new Gio\.SubprocessLauncher|Gio\.Subprocess\.new\(/g)));
        assert.doesNotMatch(text, /set_cwd|spawn_async|\? 0 : Gio\.SubprocessFlags/);
    });
}

test('git finds the folder it is given, and nothing above a broken one', () => {
    const dir = mkdtempSync(join(tmpdir(), 'goo-starts-'));
    try {
        execFileSync('git', ['init', '-q', dir]);
        mkdirSync(join(dir, 'broken', '.git'), {recursive: true});
        const ask = path => spawnSync('git', ['-C', path, 'rev-parse', '--show-toplevel'],
            {env: {...process.env, GIT_CEILING_DIRECTORIES: join(path, '..')}, encoding: 'utf8'});
        assert.equal(ask(dir).status, 0);
        assert.notEqual(ask(join(dir, 'broken')).status, 0);
    } finally {
        rmSync(dir, {recursive: true});
    }
});

test("a script of one's own runs in its folder, and not at all without one", () => {
    const dir = mkdtempSync(join(tmpdir(), 'goo starts ')), text = readFileSync(root + 'deskwidgets@local/host/text.js', 'utf8');
    const [, line] = text.match(/'-c', '(cd [^']+)'/), script = join(dir, 'my script');
    try {
        writeFileSync(script, '#!/bin/sh\npwd\n', {mode: 0o755});
        assert.equal(spawnSync('/bin/sh', ['-c', line, 'sh', dir, script], {encoding: 'utf8'}).stdout.trim(), realpathSync(dir));
        const gone = spawnSync('/bin/sh', ['-c', line, 'sh', join(dir, 'gone'), script], {encoding: 'utf8'});
        assert.notEqual(gone.status, 0);
        assert.equal(gone.stdout, '');
    } finally {
        rmSync(dir, {recursive: true});
    }
});
