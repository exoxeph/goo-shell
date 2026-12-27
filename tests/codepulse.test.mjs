import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {lastDays} from '../extensions/codepulse@local/lib/format.js';

const engine = fileURLToPath(new URL('../extensions/codepulse@local', import.meta.url));

test('the days of the pushes chart go by the calendar, also when the clock changes', () => {
    const zone = process.env.TZ;
    try {
        process.env.TZ = 'Europe/Berlin'; // 29 March 2026 has 23 hours, 25 October 25
        assert.deepEqual(lastDays(3, new Date(2026, 2, 30, 0, 20)), ['2026-03-28', '2026-03-29', '2026-03-30']);
        assert.deepEqual(lastDays(3, new Date(2026, 9, 26, 0, 20)), ['2026-10-24', '2026-10-25', '2026-10-26']);
    } finally {
        if (zone === undefined) delete process.env.TZ;
        else process.env.TZ = zone;
    }
});

test('a sign-in without a network is tried again by itself', {skip: !existsSync('/usr/bin/gjs')}, () => {
    const script = `
        const {Engine} = await import('file://${engine}/engine.js');
        const Http = await import('file://${engine}/lib/http.js');
        const {default: GLib} = await import('gi://GLib');
        const wait = ms => new Promise(done => GLib.timeout_add(0, ms, () => { done(); return false; }));
        const e = new Engine();
        e.retrySec = 0.1;
        e.setToken('x');                    // Http is not open yet: every request says offline
        await wait(600);
        print(e.errors.inbox, e.viewer);
        Http.open();
        Http.testTransport(({url}) => url.endsWith('/user') ? {data: {login: 'someone', id: 1}} : {status: 404});
        await wait(300);
        print(e.viewer?.login, Object.hasOwn(e._timers, 'retry'));
        e.stop();
        Http.close();`;
    const dir = mkdtempSync(join(tmpdir(), 'goo-engine-'));
    try {
        writeFileSync(join(dir, 'try.js'), script);
        const out = execFileSync('gjs', ['-m', join(dir, 'try.js')], {env: {...process.env, SHOT_OUT: '1'}, encoding: 'utf8', timeout: 20000});
        assert.deepEqual(out.trim().split('\n'), ['offline null', 'someone false']);
    } finally {
        rmSync(dir, {recursive: true});
    }
});
