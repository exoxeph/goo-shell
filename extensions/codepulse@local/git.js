// SPDX-License-Identifier: MIT
// Local git, read-only except for the opt-in background `git fetch --prune` (which only moves remote-tracking refs).
// Never pulls, pushes, merges, checks out or deletes. One git process at a time, all through Gio.Subprocess async.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const US = '\x1f';
const RS = '\x1e';
const DAY = 86400;
export const STALE_DAYS = 60;

function expand(path) {
    const p = String(path || '').trim();
    if (p === '~' || p.startsWith('~/'))
        return GLib.build_filenamev([GLib.get_home_dir(), p.slice(2)]);
    return p;
}

/** git@github.com:o/r.git, https://github.com/o/r(.git), ssh://git@github.com/o/r → {web, repo} or null. */
export function githubOf(url) {
    const m = /github\.com[:/]+([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/.exec(String(url || '').trim());
    return m ? {repo: `${m[1]}/${m[2]}`, web: `https://github.com/${m[1]}/${m[2]}`} : null;
}

export function initials(name) {
    const parts = String(name || '?').trim().split(/[\s._-]+/).filter(Boolean);
    if (!parts.length)
        return '?';
    return (parts.length > 1 ? parts[0][0] + parts[1][0] : parts[0].slice(0, 2)).toUpperCase();
}

export class Git {
    constructor() {
        this._queue = [];
        this._running = null;
        this._closed = false;
        this._cancellable = new Gio.Cancellable();
    }

    /** Stop the running git (force_exit), drop the queue; pending promises reject quietly. */
    destroy() {
        this._closed = true;
        this._cancellable.cancel();
        for (const job of this._queue.splice(0))
            job.reject(new Error('closed'));
        if (this._running) {
            try {
                this._running.proc?.force_exit();
            } catch {}
            if (this._running.timer)
                GLib.Source.remove(this._running.timer);
            this._running.timer = 0;
        }
    }

    /** Queue `git args...` in `cwd`; resolves with stdout (rejects on a non-zero exit). */
    run(cwd, args, {timeout = 20, network = false, front = false} = {}) {
        if (this._closed)
            return Promise.reject(new Error('closed'));
        return new Promise((resolve, reject) => {
            const job = {cwd, args, timeout, network, resolve, reject};
            // reads the popup waits for jump ahead of queued background work (still one process at a time)
            if (front)
                this._queue.unshift(job);
            else
                this._queue.push(job);
            this._next();
        });
    }

    /** Like run() but resolves '' instead of rejecting. */
    try(cwd, args, opts) {
        return this.run(cwd, args, opts).catch(() => '');
    }

    _next() {
        if (this._running || this._closed || !this._queue.length)
            return;
        const job = this._queue.shift();
        this._running = job;
        const done = (fn, value) => {
            if (job.timer)
                GLib.Source.remove(job.timer);
            job.timer = 0;
            if (this._running === job)
                this._running = null;
            fn(value);
            if (!this._closed)
                this._next();
        };
        try {
            const launcher = new Gio.SubprocessLauncher({
                flags: Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE | Gio.SubprocessFlags.STDIN_PIPE,
            });
            launcher.set_cwd(job.cwd);
            // never take the index lock for a status refresh, never ask for a password
            launcher.setenv('GIT_OPTIONAL_LOCKS', '0', true);
            launcher.setenv('GIT_TERMINAL_PROMPT', '0', true);
            launcher.setenv('LC_ALL', 'C', true);
            launcher.setenv('GIT_PAGER', 'cat', true);
            // a broken .git (e.g. an empty folder) must fail, not silently report the parent folder's repo
            launcher.setenv('GIT_CEILING_DIRECTORIES', GLib.path_get_dirname(job.cwd), true);
            if (job.network) {
                launcher.setenv('GIT_SSH_COMMAND', 'ssh -o BatchMode=yes -o ConnectTimeout=15', true);
                launcher.setenv('GIT_ASKPASS', '/bin/true', true);
                launcher.setenv('SSH_ASKPASS', '/bin/true', true);
            }
            job.proc = launcher.spawnv(['git', '--no-pager', '-c', 'core.quotepath=off', '-c', 'color.ui=never', ...job.args]);
            job.timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, job.timeout, () => {
                job.timer = 0;
                try {
                    job.proc.force_exit();
                } catch {}
                return GLib.SOURCE_REMOVE;
            });
            job.proc.communicate_utf8_async(null, this._cancellable, (proc, res) => {
                try {
                    const [, out, err] = proc.communicate_utf8_finish(res);
                    if (proc.get_successful())
                        done(job.resolve, out ?? '');
                    else
                        done(job.reject, new Error((err || `git ${job.args[0]} failed`).trim()));
                } catch (e) {
                    done(job.reject, e);
                }
            });
        } catch (e) {
            done(job.reject, e);
        }
    }

    // ── discovery ───────────────────────────────────────────────────────────

    /** Children of `dir` as [{name, path, dir, symlink}] (async, never throws). */
    _children(dir) {
        const root = Gio.File.new_for_path(dir);
        return new Promise(resolve => {
            root.enumerate_children_async('standard::name,standard::type,standard::is-symlink',
                Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, GLib.PRIORITY_LOW, this._cancellable, (file, res) => {
                    let en;
                    try {
                        en = file.enumerate_children_finish(res);
                    } catch {
                        resolve([]);
                        return;
                    }
                    const found = [];
                    const step = () => en.next_files_async(100, GLib.PRIORITY_LOW, this._cancellable, (e, r) => {
                        let infos = [];
                        try {
                            infos = e.next_files_finish(r);
                        } catch {}
                        if (!infos.length) {
                            e.close_async(GLib.PRIORITY_LOW, null, null);
                            resolve(found);
                            return;
                        }
                        for (const info of infos) {
                            found.push({name: info.get_name(), path: root.get_child(info.get_name()).get_path(),
                                dir: info.get_file_type() === Gio.FileType.DIRECTORY, symlink: info.get_is_symlink()});
                        }
                        step();
                    });
                    step();
                });
        });
    }

    /**
     * Git repos under `folders` (a list, or one folder), up to `depth` levels down. Stops at a repo root (a folder
     * with a .git folder); a .git FILE is a linked worktree or submodule and is skipped. Hidden folders,
     * node_modules, *.worktrees and symlinks are not entered. Sorted by name, then path.
     */
    async findRepos(folders, {depth = 3} = {}) {
        const list = (Array.isArray(folders) ? folders : [folders]).map(expand).filter(Boolean);
        const seen = new Set();
        const found = [];
        const kind = path => {
            const git = GLib.build_filenamev([path, '.git']);
            if (GLib.file_test(git, GLib.FileTest.IS_DIR))
                return 'repo';
            return GLib.file_test(git, GLib.FileTest.EXISTS) ? 'linked' : '';
        };
        const walk = async (dir, level) => {
            if (this._closed)
                return;
            for (const c of await this._children(dir)) {
                if (!c.dir || c.symlink || c.name.startsWith('.') || c.name === 'node_modules' ||
                    c.name.endsWith('.worktrees') || seen.has(c.path))
                    continue;
                seen.add(c.path);
                const k = kind(c.path);
                if (k === 'repo')
                    found.push({name: c.name, path: c.path});
                else if (!k && level < depth)
                    await walk(c.path, level + 1);
            }
        };
        for (const dir of list) {
            if (seen.has(dir))
                continue;
            seen.add(dir);
            if (kind(dir) === 'repo')
                found.push({name: GLib.path_get_basename(dir), path: dir});
            else
                await walk(dir, 1);
        }
        return found.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()) ||
            a.path.localeCompare(b.path));
    }

    /**
     * The "All repos" row for one repo, from two or three read-only git calls. Rejects when the folder is not a
     * readable repo (e.g. an empty .git), so the caller can show it as broken instead of clean.
     */
    async overview(path) {
        const now = Math.floor(Date.now() / 1000);
        const status = await this.run(path, ['status', '--porcelain=v2', '--branch'], {front: true});
        let head = '', detached = false, initial = false, upstream = '', toPush = 0, toPull = 0, notCommitted = 0;
        for (const line of status.split('\n')) {
            if (!line)
                continue;
            if (line.startsWith('# branch.head ')) {
                head = line.slice(14);
                detached = head === '(detached)';
            } else if (line.startsWith('# branch.oid ')) {
                initial = line.slice(13) === '(initial)';
            } else if (line.startsWith('# branch.upstream ')) {
                upstream = line.slice(18);
            } else if (line.startsWith('# branch.ab ')) {
                const m = /\+(\d+) -(\d+)/.exec(line);
                if (m)
                    [toPush, toPull] = [+m[1], +m[2]];
            } else if (!line.startsWith('#')) {
                notCommitted++;
            }
        }
        const refs = (await this.run(path, ['for-each-ref',
            `--format=%(HEAD)${US}%(refname)${US}%(upstream)${US}%(upstream:track)${US}%(committerdate:unix)`,
            'refs/heads', 'refs/remotes'], {front: true})).split('\n').filter(Boolean).map(l => {
            const [star, ref, up, track, date] = l.split(US);
            return {current: star === '*', ref, up, track: track ?? '', date: +date || 0};
        });
        const remotes = new Set(refs.filter(r => r.ref.startsWith('refs/remotes/')).map(r => r.ref.split('/')[2]));
        let lastCommit = refs.find(r => r.current)?.date ?? 0;
        if (detached && !initial)
            lastCommit = +(await this.try(path, ['log', '-1', '--format=%ct'], {front: true})).trim() || 0;
        // other local branches: ahead of their upstream (on any remote) = not pushed; [gone] or none = no upstream
        const others = [];
        let noUpstream = 0;
        for (const r of refs) {
            if (!r.ref.startsWith('refs/heads/') || r.current)
                continue;
            const name = r.ref.slice(11);
            const ahead = +(/ahead (\d+)/.exec(r.track)?.[1] ?? 0);
            if (!r.up || r.track === '[gone]')
                noUpstream++;
            else if (ahead)
                others.push({name, ahead, age: now - r.date});
        }
        others.sort((a, b) => b.ahead - a.ahead || a.age - b.age);
        const gone = !!upstream && refs.find(r => r.current)?.track === '[gone]';
        const hasUpstream = !!upstream && !gone && !detached;
        const unpushed = (hasUpstream ? toPush : 0) + others.reduce((n, b) => n + b.ahead, 0);
        return {
            path, name: GLib.path_get_basename(path), branch: detached ? '' : head, detached, initial,
            upstream: hasUpstream ? upstream : '', hasUpstream, notCommitted,
            toPush: hasUpstream ? toPush : 0, toPull: hasUpstream ? toPull : 0,
            others, noUpstream, unpushed, hasRemote: remotes.size > 0, hasOrigin: remotes.has('origin'),
            lastCommit, age: lastCommit ? now - lastCommit : null, at: Date.now(),
        };
    }

    // ── one repo ────────────────────────────────────────────────────────────

    /** The small summary the desktop card and the picker use: branch, not committed, to push, to pull. */
    async summary(path) {
        const head = (await this.try(path, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
        const dirty = (await this.try(path, ['status', '--porcelain'])).split('\n').filter(Boolean).length;
        const counts = (await this.try(path, ['rev-list', '--left-right', '--count', 'HEAD...@{upstream}'])).trim();
        const [push, pull] = counts ? counts.split(/\s+/).map(n => +n) : [null, null];
        return {path, branch: head, notCommitted: dirty, toPush: push, toPull: pull, upstream: !!counts};
    }

    /** Everything the Tree tab draws. `me` is {name, email} or null (then read from git config). */
    async tree(path, {limit = 40, me = null} = {}) {
        const now = Math.floor(Date.now() / 1000);
        const name = me?.name ?? (await this.try(path, ['config', 'user.name'])).trim();
        const email = me?.email ?? (await this.try(path, ['config', 'user.email'])).trim();
        const head = (await this.try(path, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim() || 'HEAD';
        const origin = githubOf((await this.try(path, ['remote', 'get-url', 'origin'])).trim());

        // refs
        const refs = (await this.try(path, ['for-each-ref',
            `--format=%(refname)${US}%(objectname)${US}%(committerdate:unix)`, 'refs/heads', 'refs/remotes']))
            .split('\n').filter(Boolean).map(line => {
                const [ref, sha, date] = line.split(US);
                return {ref, sha, date: +date};
            }).filter(r => !r.ref.endsWith('/HEAD'));
        const local = new Map(), remote = new Map();
        for (const r of refs) {
            if (r.ref.startsWith('refs/heads/'))
                local.set(r.ref.slice(11), r);
            else if (r.ref.startsWith('refs/remotes/origin/'))
                remote.set(r.ref.slice(20), r);
        }
        const exists = n => local.has(n) || remote.has(n);
        const originHead = (await this.try(path, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'])).trim()
            .replace(/^origin\//, '');
        // The branch work lands in: dev when there is one (this team's flow), else what GitHub calls default.
        const base = ['dev', 'develop'].find(exists) ?? (originHead && exists(originHead) ? originHead : null) ??
            ['main', 'master'].find(exists) ?? head;
        const baseRef = local.has(base) ? base : `origin/${base}`;

        // this laptop vs GitHub, for the checked-out branch
        const notCommitted = (await this.try(path, ['status', '--porcelain'])).split('\n').filter(Boolean).length;
        const counts = (await this.try(path, ['rev-list', '--left-right', '--count', 'HEAD...@{upstream}'])).trim();
        const [toPush, toPull] = counts ? counts.split(/\s+/).map(n => +n) : [null, null];
        let checkedAt = 0;
        try {
            const info = Gio.File.new_for_path(GLib.build_filenamev([path, '.git', 'FETCH_HEAD']))
                .query_info('time::modified', Gio.FileQueryInfoFlags.NONE, null);
            checkedAt = info.get_attribute_uint64('time::modified');
        } catch {}

        // history of all branches
        const log = (await this.try(path, ['log', '--branches', '--remotes', '--date-order', `--max-count=${limit}`,
            `--format=%H${US}%h${US}%P${US}%an${US}%ae${US}%ct${US}%D${US}%s${RS}`])).split(RS)
            .map(s => s.replace(/^\n/, '')).filter(Boolean).map(rec => {
                const [sha, short, parents, an, ae, ct, deco, subject] = rec.split(US);
                return {sha, short, parents: parents ? parents.split(' ') : [], author: an, email: ae,
                    time: +ct, deco: deco ?? '', subject: subject ?? ''};
            });
        const commits = layout(log);
        for (const c of commits) {
            c.initials = initials(c.author);
            c.mine = !!((email && c.email.toLowerCase() === email.toLowerCase()) || (name && c.author === name));
            c.url = origin ? `${origin.web}/commit/${c.sha}` : '';
            c.age = now - c.time;
            // labels: a local branch here (or the GitHub one), and "on GitHub ✓" when origin has the same commit
            const names = c.deco.split(', ').map(s => s.replace(/^HEAD -> /, '')).filter(s => s && s !== 'HEAD' &&
                !s.startsWith('tag: ') && !s.endsWith('/HEAD'));
            const localNames = names.filter(s => local.has(s));
            const remoteNames = names.filter(s => s.startsWith('origin/')).map(s => s.slice(7));
            const label = localNames[0] ?? remoteNames[0] ?? null;
            c.branch = label;
            c.onGitHub = !!(label && localNames.length && remoteNames.includes(label));
            c.head = c.deco.startsWith('HEAD -> ') || c.deco === 'HEAD' || c.deco.startsWith('HEAD,');
        }

        // branches in plain words
        const merged = new Set((await this.try(path, ['for-each-ref', '--merged', baseRef, '--format=%(refname)',
            'refs/heads', 'refs/remotes/origin'])).split('\n').filter(Boolean)
            .map(r => r.replace(/^refs\/heads\//, '').replace(/^refs\/remotes\/origin\//, '')));
        const names = [...new Set([...local.keys(), ...remote.keys()])];
        const branches = [];
        const stale = [];
        for (const n of names) {
            const ref = local.get(n) ?? remote.get(n);
            const date = Math.max(local.get(n)?.date ?? 0, remote.get(n)?.date ?? 0);
            const b = {name: n, date, age: now - date, onGitHub: remote.has(n), local: local.has(n),
                current: n === head, base: n === base, state: '', tone: 'muted', hint: ''};
            const refName = local.has(n) ? n : `origin/${n}`;
            if (b.current || b.base) {
                const up = (await this.try(path, ['rev-list', '--left-right', '--count', `${refName}...${refName}@{upstream}`])).trim();
                const [ahead, behind] = up ? up.split(/\s+/).map(Number) : [0, 0];
                if (ahead && behind) {
                    [b.state, b.tone] = [`${ahead} to push · ${behind} to pull`, 'warn'];
                } else if (ahead) {
                    [b.state, b.tone] = [`${ahead} to push`, 'warn'];
                } else if (behind) {
                    [b.state, b.tone] = [`${behind} to pull`, 'warn'];
                } else if (!up && !b.onGitHub) {
                    [b.state, b.tone] = ['not on GitHub', 'warn'];
                } else {
                    [b.state, b.tone] = ['up to date', 'good'];
                }
                if (!b.current && b.base && b.state === 'up to date' && !local.has(n))
                    b.state = 'on GitHub';
            } else if (['main', 'master'].includes(n) && n !== base) {
                const behind = +(await this.try(path, ['rev-list', '--count', `${refName}..${baseRef}`])).trim() || 0;
                const ahead = +(await this.try(path, ['rev-list', '--count', `${baseRef}..${refName}`])).trim() || 0;
                if (ahead)
                    [b.state, b.tone] = [`${ahead} not in ${base}`, 'warn'];
                else if (behind)
                    [b.state, b.tone, b.hint] = [`${behind} behind ${base}`, 'warn', 'release?'];
                else
                    [b.state, b.tone] = [`same as ${base}`, 'good'];
            } else if (b.age > STALE_DAYS * DAY) {
                stale.push(b);
                continue;
            } else if (merged.has(n)) {
                [b.state, b.tone, b.hint] = [`merged into ${base}`, 'muted', 'can delete'];
            } else {
                const ahead = +(await this.try(path, ['rev-list', '--count', `${baseRef}..${refName}`])).trim() || 0;
                [b.state, b.tone] = [`${ahead} not in ${base}`, 'warn'];
            }
            b.sha = ref.sha;
            branches.push(b);
        }
        const order = b => b.current ? 0 : b.base ? 1 : ['main', 'master'].includes(b.name) ? 2 : 3;
        branches.sort((a, b) => order(a) - order(b) || a.age - b.age);
        stale.sort((a, b) => a.age - b.age);

        return {
            path, name: GLib.path_get_basename(path), head, base, origin, me: {name, email},
            notCommitted, toPush, toPull, hasUpstream: !!counts, checkedAt,
            commits, lanes: commits.lanes, branches, stale, onGitHub: remote.size,
        };
    }

    /** The one write-ish thing: update remote-tracking refs. Only ever called when the user enabled auto-fetch. */
    fetch(path) {
        return this.run(path, ['fetch', '--prune', '--quiet', 'origin'], {timeout: 90, network: true});
    }
}

/**
 * Lane layout for a topo-ordered list of commits (newest first). Lanes keep their column for their whole life, so
 * a line never jumps sideways; a merge gets a ring and a curve into the lane of its second parent.
 * Each commit gets: col, color (lane colour index), and `edges` to the next row: [{from, to, color}] where `from` and
 * `to` are columns, `from === col` meaning "leaves the dot".
 */
export function layout(commits) {
    const lanes = []; // sha each lane is waiting for
    const colors = [];
    let nextColor = 0;
    const index = new Map(commits.map((c, i) => [c.sha, i]));
    const free = () => {
        const i = lanes.indexOf(null);
        return i < 0 ? lanes.length : i;
    };
    let width = 0;
    commits.forEach((c, row) => {
        let col = lanes.indexOf(c.sha);
        const fresh = col < 0;
        if (fresh) {
            col = free();
            colors[col] = nextColor++;
        }
        c.col = col;
        c.color = colors[col];
        c.tip = fresh;
        // other lanes that waited for this commit converge into it
        c.into = [];
        lanes.forEach((sha, j) => {
            if (sha === c.sha && j !== col) {
                c.into.push({from: j, color: colors[j]});
                lanes[j] = null;
            }
        });
        lanes[col] = c.parents[0] ?? null;
        c.merge = c.parents.length > 1;
        c.forks = [];
        for (const p of c.parents.slice(1)) {
            let j = lanes.indexOf(p);
            if (j < 0) {
                j = free();
                lanes[j] = p;
                colors[j] = nextColor++;
            }
            c.forks.push({to: j, color: colors[j]});
        }
        // a parent outside the window: keep the lane so it runs off the bottom
        c.lanesAfter = lanes.map((sha, j) => sha ? {col: j, color: colors[j], sha, offscreen: !index.has(sha)} : null)
            .filter(Boolean);
        width = Math.max(width, lanes.length, col + 1);
        void row;
    });
    commits.lanes = width;
    return commits;
}
