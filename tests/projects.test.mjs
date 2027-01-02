// What is only on this laptop: real repos in a temporary folder, a bare one standing for GitHub.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const code = fileURLToPath(new URL('../extensions/codepulse@local', import.meta.url));

/** Reads every repo in `root` the way the add-on does. */
function read(root, kept = []) {
    const script = join(root, '.try.js');
    writeFileSync(script, `
        const {Git} = await import('file://${code}/git.js');
        const {LocalRepos} = await import('file://${code}/local.js');
        const {summary} = await import('file://${code}/projects.js');
        const local = new LocalRepos(new Git(), {get_strv: () => ['${root}/work']}, () => {});
        const before = summary(local, []);
        let calls = 0;
        const run = local.git.run;
        local.git.run = function (...args) {
            calls++;
            return run.apply(this, args);
        };
        local.readHere(true);
        await local.refresh();
        const now = summary(local, ${JSON.stringify(kept)}), watched = calls;
        // nobody looks any more
        local.readHere(false);
        calls = 0;
        await local.refresh(true);
        print(JSON.stringify({before, now, watched, unwatched: calls, still: summary(local, []).loaded}));`);
    return JSON.parse(execFileSync('gjs', ['-m', script], {encoding: 'utf8', timeout: 30000}));
}

test('what is only on this laptop', {skip: !existsSync('/usr/bin/gjs')}, t => {
    const root = mkdtempSync(join(tmpdir(), 'goo-projects-'));
    t.after(() => rmSync(root, {recursive: true}));
    const env = {...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 'a', GIT_AUTHOR_EMAIL: 'a@b', GIT_COMMITTER_NAME: 'a', GIT_COMMITTER_EMAIL: 'a@b'};
    const git = (at, ...args) => execFileSync('git', args, {cwd: at, env, stdio: ['ignore', 'pipe', 'ignore']});
    const write = (at, name) => writeFileSync(join(at, name), name);
    const commit = (at, name) => {
        write(at, name);
        git(at, 'add', name);
        git(at, 'commit', '-qm', name);
    };
    const repo = (name, remote = true) => {
        const at = join(root, 'work', name);
        mkdirSync(at, {recursive: true});
        git(at, 'init', '-qb', 'main');
        commit(at, 'one');
        if (remote) {
            git(root, 'init', '-q', '--bare', `${name}.git`);
            git(at, 'remote', 'add', 'origin', join(root, `${name}.git`));
            git(at, 'push', '-qu', 'origin', 'main');
        }
        return at;
    };

    repo('clean');
    write(repo('dirty'), 'two');
    const ahead = repo('ahead');
    commit(ahead, 'two');
    commit(ahead, 'three');
    // never uploaded itself: once with work of its own, once with nothing new
    const branches = repo('branches');
    git(branches, 'branch', 'nothing-new');
    git(branches, 'switch', '-qc', 'secret');
    commit(branches, 'two');
    git(branches, 'branch', 'the-same');
    git(branches, 'switch', '-q', 'main');
    // uploaded, merged there and deleted there
    const gone = repo('gone');
    git(gone, 'switch', '-qc', 'done');
    commit(gone, 'two');
    git(gone, 'push', '-qu', 'origin', 'done');
    git(gone, 'push', '-q', 'origin', '--delete', 'done');
    git(gone, 'switch', '-q', 'main');
    repo('homeless', false);
    const copied = repo('copied'), copy = join(root, 'elsewhere');
    git(copied, 'worktree', 'add', '-qb', 'side', copy);
    commit(copy, 'two');
    write(copy, 'three');
    const copy2 = join(root, 'apart');
    git(copied, 'worktree', 'add', '-q', '--detach', copy2);
    commit(copy2, 'four');
    const loose = repo('loose');
    git(loose, 'switch', '-q', '--detach');
    commit(loose, 'two');
    mkdirSync(join(root, 'work', 'broken', '.git'), {recursive: true});
    const empty = join(root, 'work', 'empty');
    mkdirSync(empty);
    git(empty, 'init', '-q');

    const {before, now, watched, unwatched, still} = read(root);
    assert.ok(unwatched < watched * 0.6, `reads much less while nobody looks (${unwatched} of ${watched} calls)`);
    assert.equal(still, true, 'and keeps what it knew');
    assert.equal(before.loaded, false, 'says nothing before it has looked');
    assert.equal(now.loaded, true);
    assert.equal(now.total, 10);
    const row = ({name, branch, files, commits, all, error}) => [name, branch, files, commits, all && 'all', error && 'error'].filter(Boolean).join(' ');
    assert.deepEqual(now.waiting.map(row).sort(), ['ahead 2', 'apart 1', 'branches secret 1', 'broken error', 'dirty 1', 'elsewhere 1 1', 'homeless all', 'loose 1']);
    assert.equal(new Set(now.waiting.map(({project}) => project)).size, 7, 'two copies of one project are one');
    assert.ok(now.recent.some(({name}) => name === 'clean') && !now.recent.some(({name}) => name === 'broken' || name === 'dirty'));

    // meant to stay here: that branch and that project, and nothing else of them
    const marked = ['branches', 'homeless'].map(name => now.waiting.find(each => each.name === name).key);
    write(branches, 'new');
    const {now: later} = read(root, marked);
    assert.deepEqual(later.waiting.map(row).sort(), ['ahead 2', 'apart 1', 'branches 1', 'broken error', 'dirty 1', 'elsewhere 1 1', 'loose 1']);
    assert.equal(later.kept, 2);
    assert.equal(later.recent.find(({name}) => name === 'homeless').kept, true);
});
