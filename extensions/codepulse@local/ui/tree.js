// SPDX-License-Identifier: MIT
// The Tree tab (new, not in Gitpulse): "All repos" (one row per repo on this laptop, worst first), and per repo a
// lane graph of all branches, this laptop vs GitHub, branches in plain words and pushes per day.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';

import {expand, initials} from '../git.js';
import {severity} from '../local.js';
import {ink} from '../tone.js';
import * as W from './widgets.js';

const SEVERITY_BAR = {4: 'red', 3: 'amber', 2: 'blue', 1: 'grey', 0: 'green', [-1]: 'grey'};

const ROW = 38;
const LANE = 22;
const PAD = 16;

function laneX(col) {
    return PAD + col * LANE;
}

function laneColor(index) {
    return ink(W.LANE_COLORS[index % W.LANE_COLORS.length]);
}

function laneTone(index) {
    return W.LANE_TONES[index % W.LANE_TONES.length];
}

function shortAge(seconds) {
    const d = seconds / 86400;
    if (d < 1)
        return `${Math.max(1, Math.floor(seconds / 3600))}h`;
    if (d < 14)
        return `${Math.floor(d)}d`;
    if (d < 70)
        return `${Math.floor(d / 7)}w`;
    return `${Math.floor(d / 30)}mo`;
}

function graph(commits, lanes) {
    const width = PAD * 2 + Math.max(1, lanes - 1) * LANE;
    const height = commits.length * ROW + 10;
    return W.drawing(width, height, (cr, w, h) => {
        const y = i => i * ROW + ROW / 2;
        cr.setLineWidth(2.5);
        cr.setLineCap(1);
        const line = (sx, sy, ex, ey, color, dashed = false) => {
            cr.setSourceRGBA(...W.rgba(laneColor(color), dashed ? 0.5 : 1));
            cr.setDash(dashed ? [2, 5] : [], 0);
            cr.moveTo(sx, sy);
            if (sx === ex) {
                cr.lineTo(ex, ey);
            } else {
                const mid = (ey - sy) * 0.65;
                cr.curveTo(sx, sy + mid, ex, ey - mid * 0.6, ex, ey);
            }
            cr.stroke();
        };
        commits.forEach((c, i) => {
            const next = commits[i + 1];
            const sy = y(i);
            const ey = next ? y(i + 1) : h;
            for (const L of c.lanesAfter) {
                const fork = c.forks.find(f => f.to === L.col);
                const fromDot = L.col === c.col;
                const endX = next && L.sha === next.sha ? laneX(next.col) : laneX(L.col);
                const offscreen = !next;
                if (fromDot || !fork)
                    line(fromDot ? laneX(c.col) : laneX(L.col), sy, endX, ey, L.color, offscreen);
                if (fork)
                    line(laneX(c.col), sy, endX, ey, fork.color, offscreen);
                // a lane that passes this row and also receives the merge keeps its own line too
                if (fork && !fromDot && c.lanesBefore?.includes(L.col))
                    line(laneX(L.col), sy, endX, ey, L.color, offscreen);
            }
        });
        cr.setDash([], 0);
        commits.forEach((c, i) => {
            const cx = laneX(c.col), cy = y(i);
            const color = W.rgba(laneColor(c.color));
            if (c.merge || c.head) {
                cr.setSourceRGBA(...ink([0.04, 0.04, 0.05, 1]));
                cr.arc(cx, cy, c.head ? 8 : 6.5, 0, 2 * Math.PI);
                cr.fill();
                cr.setSourceRGBA(...color);
                cr.setLineWidth(2.5);
                cr.arc(cx, cy, c.head ? 8 : 6.5, 0, 2 * Math.PI);
                cr.stroke();
            } else {
                cr.setSourceRGBA(...color);
                cr.arc(cx, cy, 5, 0, 2 * Math.PI);
                cr.fill();
            }
        });
    }, 'cp-graph');
}

/** A number with its name above it, coloured when it is not zero. */
function tile(name, value, tone, unit = '') {
    const b = W.vbox('cp-tile', {x_expand: true});
    b.add_child(W.label(name.toUpperCase(), 'cp-tile-name'));
    const v = W.box();
    v.add_child(W.label(value === null ? '—' : String(value), `cp-tile-value ${value ? tone : ''}`));
    if (unit)
        v.add_child(W.label(unit, 'cp-tile-unit'));
    b.add_child(v);
    return b;
}

export class TreeTab {
    constructor(ctx) {
        this.ctx = ctx;
        this.data = new Map();
        this.loading = new Set();
        this.errors = new Map();
        this.pickerOpen = false;
    }

    get settings() {
        return this.ctx.settings;
    }

    get local() {
        return this.ctx.local;
    }

    get repos() {
        return this.local?.repos ?? [];
    }

    /** The repo shown, or null for "All repos" (tree-repo holds a path; an old folder-name value still works). */
    get current() {
        const want = this.settings.get_string('tree-repo');
        if (!want)
            return null;
        return this.repos.find(r => r.path === want) ?? this.repos.find(r => r.name === want) ?? null;
    }

    /** How often the background check runs, in words; '' when it is off. */
    get checkEvery() {
        return this.settings.get_boolean('auto-fetch')
            ? `every ${Math.round(this.settings.get_int('fetch-interval') / 60)} min` : '';
    }

    folderText() {
        return this.settings.get_strv('repo-folders').map(f => W.tilde(f)).join(' · ') || 'no folders';
    }

    /** Show one repo (its path) or "All repos" (''). */
    open(path) {
        this.pickerOpen = false;
        if (this.settings.get_string('tree-repo') !== path)
            this.settings.set_string('tree-repo', path); // the settings handler refreshes
        else
            this.refresh(true);
        this.ctx.rerender('tree');
    }

    /** Find repos and load the shown one (called when the tab is shown, and on a timer while open). */
    async refresh(force = false) {
        const gen = this.ctx.generation();
        let repo = null;
        try {
            if (!this.repos.length || (force && !this.current))
                await this.local.refresh(force);
            if (gen !== this.ctx.generation())
                return;
            repo = this.current;
            if (!repo) {
                if (!force)
                    this.local.refresh();
                this.ctx.rerender('tree');
                return;
            }
            if (this.loading.has(repo.path) || (!force && this.data.get(repo.path)?.at > Date.now() - 20000))
                return;
            this.loading.add(repo.path);
            this.ctx.rerender('tree');
            const me = this.ctx.identity?.() ?? null;
            const t = await this.ctx.git.tree(repo.path, {me});
            if (gen !== this.ctx.generation())
                return;
            t.at = Date.now();
            this.data.set(repo.path, t);
            this.errors.delete(repo.path);
            this.loading.delete(repo.path);
            this.ctx.rerender('tree');
            // keep its "All repos" row in step with what the tree just read
            this.local.readOne(repo.path).catch(() => {});
        } catch (e) {
            if (gen !== this.ctx.generation() || e.message === 'closed')
                return;
            if (repo) {
                this.loading.delete(repo.path);
                this.errors.set(repo.path, e.message);
            }
            this.ctx.rerender('tree');
        }
    }

    header() {
        const repo = this.current;
        if (!repo)
            return this.allHeader();
        const t = this.data.get(repo.path);
        let checked = 'never checked with GitHub';
        if (t?.checkedAt)
            checked = `last checked with GitHub ${W.ago(Date.now() / 1000 - t.checkedAt)}`;
        const parts = [W.tilde(GLib.path_get_dirname(repo.path)), t ? `on ${t.head}` : 'reading…', checked];
        let status = null;
        if (t) {
            if (!t.hasUpstream)
                status = ['no GitHub branch for this one', 'amber'];
            else if (!t.toPush && !t.toPull && !t.notCommitted && !t.checkedAt)
                status = ['not checked with GitHub yet', 'amber'];
            else if (!t.toPush && !t.toPull && !t.notCommitted && Date.now() / 1000 - t.checkedAt > 86400)
                status = ['matches the last check (over a day old)', 'amber'];
            else if (!t.toPush && !t.toPull && !t.notCommitted)
                status = ['✓ up to date with GitHub', 'green'];
            else
                status = [[t.toPush ? `${t.toPush} to push` : '', t.toPull ? `${t.toPull} to pull` : '',
                    t.notCommitted ? `${t.notCommitted} not committed` : ''].filter(Boolean).join(' · '), 'amber'];
        }
        return {title: repo.name, subtitle: parts.join(' · '), status, avatar: t?.me.name ? initials(t.me.name) : 'GH'};
    }

    allHeader() {
        const n = this.repos.length;
        const L = this.local;
        if (!n) {
            return {title: 'All repos', subtitle: L?.scanning ? `looking in ${this.folderText()}…`
                : `no git repos in ${this.folderText()}`, avatar: '··'};
        }
        const push = L.toPush, dirty = L.count(o => o.notCommitted), pull = L.count(o => o.toPull);
        let status;
        if (!L.loaded)
            status = ['reading…', 'grey'];
        else if (push)
            status = [`${push} repo${push === 1 ? '' : 's'} to push`, 'red'];
        else if (dirty)
            status = [`${dirty} with work not committed`, 'amber'];
        else if (pull)
            status = [`${pull} to pull`, 'blue'];
        else
            status = ['✓ everything pushed', 'green'];
        return {title: 'All repos', subtitle: `${n} repo${n === 1 ? '' : 's'} in ${this.folderText()}`, status,
            avatar: 'GH'};
    }

    tabBarExtra() {
        const repo = this.current;
        const b = W.button(`Repo: ${repo?.name ?? 'All repos'} ▾`, 'cp-picker-button', () => {
            this.pickerOpen = !this.pickerOpen;
            this.ctx.rerender('tree');
        });
        if (!repo)
            return b;
        const both = W.box('cp-picker-pair');
        both.add_child(W.button('‹ All repos', 'cp-picker-button cp-back-button', () => this.open('')));
        both.add_child(b);
        return both;
    }

    build() {
        const repo = this.current;
        const stack = new St.Widget({layout_manager: new Clutter.BinLayout(), x_expand: true, y_expand: true});
        const page = W.box('cp-page cp-tree', {x_expand: true, y_expand: true});
        stack.add_child(page);
        if (!repo) {
            if (!this.repos.length) {
                page.add_child(W.placeholder(this.local?.scanning ? 'Looking for git repos…' : 'No git repos here',
                    `Looked up to 3 levels deep in ${this.folderText()}. Add folders in settings.`, 'folder-symbolic'));
            } else {
                page.add_child(this.allList());
                page.add_child(this.allSide());
            }
        } else {
            const t = this.data.get(repo.path);
            if (!t) {
                const err = this.errors.get(repo.path);
                page.add_child(W.placeholder(err ? 'Could not read this repo' : 'Reading the history…', err ?? '', 'folder-symbolic'));
            } else {
                page.add_child(this.history(t));
                page.add_child(this.side(t));
            }
        }
        if (this.pickerOpen)
            stack.add_child(this.picker());
        return stack;
    }

    picker() {
        const menu = W.vbox('cp-picker');
        const current = this.current;
        const names = new Map();
        for (const r of this.repos)
            names.set(r.name, (names.get(r.name) ?? 0) + 1);
        const item = (text, on, path) => {
            const b = W.button(text, `cp-picker-item ${on ? 'cp-picker-item-on' : ''}`, () => this.open(path));
            b.x_align = Clutter.ActorAlign.FILL;
            menu.add_child(b);
        };
        item('All repos', !current, '');
        for (const r of this.repos) {
            // the same folder name twice: say where
            const text = names.get(r.name) > 1 ? `${r.name}  ·  ${W.tilde(GLib.path_get_dirname(r.path))}` : r.name;
            item(text, r.path === current?.path, r.path);
        }
        const sc = W.scroll(menu, 'cp-scroll cp-picker-scroll');
        sc.x_align = Clutter.ActorAlign.END;
        sc.y_align = Clutter.ActorAlign.START;
        return sc;
    }

    // ── All repos ───────────────────────────────────────────────────────────

    allList() {
        const rows = this.local.rows();
        const c = W.card('All repos · worst first', `${rows.length} repos`, 'cp-all');
        const list = W.vbox('cp-list cp-repo-list', {x_expand: true});
        for (const o of rows)
            list.add_child(this.repoRow(o));
        c.add_child(W.scroll(list));
        return c;
    }

    repoRow(o) {
        const r = W.row('cp-repo-row', () => this.open(o.path));
        const sev = o.pending ? -1 : severity(o);
        r.inner.add_child(new St.Widget({style_class: `cp-item-bar cp-bar-${SEVERITY_BAR[sev]}`}));
        const text = W.vbox('cp-item-text', {x_expand: true});
        const top = W.box('cp-repo-top');
        top.add_child(W.label(o.name, 'cp-item-title cp-repo-name'));
        if (o.branch)
            top.add_child(W.label(`on ${o.branch}`, 'cp-repo-branch'));
        top.add_child(W.spacer());
        for (const p of this.pills(o))
            top.add_child(p);
        text.add_child(top);
        const meta = W.box('cp-item-meta');
        meta.add_child(W.label(W.tilde(GLib.path_get_dirname(o.path)) + '/', 'cp-item-where cp-mono'));
        if (o.error)
            meta.add_child(W.label(plainError(o.error), 'cp-item-time'));
        else if (o.age !== null && o.age !== undefined)
            meta.add_child(W.label(`last commit ${W.ago(o.age)}`, 'cp-item-time'));
        else if (o.initial)
            meta.add_child(W.label('no commits yet', 'cp-item-time'));
        text.add_child(meta);
        // other local branches with commits not pushed
        const others = o.others ?? [];
        if (others.length || o.noUpstream) {
            const more = W.box('cp-repo-others');
            for (const b of others.slice(0, 3)) {
                const one = W.box('cp-repo-other');
                one.add_child(W.label(b.name, 'cp-repo-other-name'));
                one.add_child(W.label(`${b.ahead} not pushed`, 'cp-repo-other-count'));
                more.add_child(one);
            }
            if (others.length > 3)
                more.add_child(W.label(`+${others.length - 3} more`, 'cp-repo-other-more'));
            if (o.noUpstream)
                more.add_child(W.label(`${o.noUpstream} local branch${o.noUpstream === 1 ? '' : 'es'} without upstream`, 'cp-repo-other-more'));
            text.add_child(more);
        }
        r.inner.add_child(text);
        return r;
    }

    pills(o) {
        if (o.pending)
            return [W.pill('reading…', 'grey')];
        if (o.error)
            return [W.pill('not a readable repo', 'grey')];
        const out = [];
        if (o.toPush)
            out.push(W.pill(`${o.toPush} not pushed`, 'red'));
        if (o.notCommitted)
            out.push(W.pill(`${o.notCommitted} not committed`, 'amber'));
        if (o.toPull)
            out.push(W.pill(`${o.toPull} to pull`, 'blue'));
        if (o.detached)
            out.push(W.pill('detached', 'grey'));
        else if (!o.hasRemote)
            out.push(W.pill('no remote', 'grey'));
        else if (!o.hasUpstream && !o.initial)
            out.push(W.pill('no upstream', 'grey'));
        if (!out.length && !o.others?.length)
            out.push(W.pill('clean', 'green'));
        return out;
    }

    allSide() {
        const L = this.local;
        const side = W.vbox('cp-tree-side');
        const vs = W.card('This laptop · repos');
        const tiles = W.box('cp-tiles');
        tiles.add_child(tile('Not pushed', L.toPush, 'cp-text-red'));
        tiles.add_child(tile('Not committed', L.count(o => o.notCommitted), 'cp-text-amber'));
        tiles.add_child(tile('To pull', L.count(o => o.toPull), 'cp-text-blue'));
        tiles.add_child(tile('Clean', L.count(o => severity(o) === 0 && !o.others?.length), 'cp-text-green'));
        vs.add_child(tiles);
        side.add_child(vs);

        const folders = W.card('Folders', 'up to 3 levels deep');
        const list = W.vbox('cp-branch-list');
        for (const f of this.settings.get_strv('repo-folders')) {
            const full = expand(f);
            const n = this.repos.filter(r => r.path.startsWith(`${full.replace(/\/$/, '')}/`)).length;
            const row = W.box('cp-branch-row', {x_expand: true});
            row.add_child(new St.Icon({icon_name: 'folder-symbolic', style_class: 'cp-icon cp-folder-icon'}));
            row.add_child(W.label(W.tilde(full), 'cp-branch-name cp-mono'));
            row.add_child(W.spacer());
            row.add_child(W.pill(`${n} repo${n === 1 ? '' : 's'}`, n ? 'blue' : 'grey'));
            list.add_child(row);
        }
        folders.add_child(list);
        side.add_child(folders);

        const how = W.card('How to read this');
        for (const line of [
            ['red', 'not pushed: commits only on this laptop'],
            ['amber', 'not committed: changed or new files'],
            ['blue', this.checkEvery ? `to pull: from the background check (${this.checkEvery})` : 'to pull: as of your last fetch (background check is off)'],
            ['grey', 'no upstream: branch not linked to GitHub'],
        ]) {
            const row = W.box('cp-legend-row');
            row.add_child(new St.Widget({style_class: `cp-dot cp-dot-${line[0]}`, y_align: Clutter.ActorAlign.CENTER}));
            row.add_child(W.label(line[1], 'cp-note'));
            how.add_child(row);
        }
        side.add_child(how);
        return side;
    }

    history(t) {
        const c = W.card('History · all branches', '', 'cp-history');
        const body = W.box('cp-history-body', {x_expand: true});
        // lanes that were alive before each row, for merges into a lane that also continues
        let alive = [];
        for (const commit of t.commits) {
            commit.lanesBefore = alive;
            alive = commit.lanesAfter.map(l => l.col);
        }
        body.add_child(graph(t.commits, t.lanes));
        const rows = W.vbox('cp-commit-rows', {x_expand: true});
        for (const commit of t.commits) {
            const r = W.row('cp-commit', commit.url ? () => W.openUrl(commit.url) : null);
            r.inner.add_child(W.avatar(commit.initials, commit.mine, 'cp-avatar-small'));
            if (commit.branch)
                r.inner.add_child(W.pill(commit.branch, laneTone(commit.color), 'cp-branch-pill'));
            if (commit.onGitHub)
                r.inner.add_child(W.pill('on GitHub ✓', 'green', 'cp-branch-pill'));
            r.inner.add_child(W.label(commit.subject, 'cp-commit-subject', {x_expand: true}));
            r.inner.add_child(W.label(commit.short, 'cp-mono cp-commit-hash'));
            r.inner.add_child(W.label(shortAge(commit.age), 'cp-commit-age'));
            rows.add_child(r);
        }
        body.add_child(rows);
        c.add_child(W.scroll(body));
        return c;
    }

    side(t) {
        const side = W.vbox('cp-tree-side');
        const vs = W.card(`This laptop vs GitHub (${t.head})`);
        const tiles = W.box('cp-tiles');
        tiles.add_child(tile('To push', t.toPush, 'cp-text-amber'));
        tiles.add_child(tile('To pull', t.toPull, 'cp-text-amber'));
        tiles.add_child(tile('Not committed', t.notCommitted, 'cp-text-amber', t.notCommitted === 1 ? 'file' : 'files'));
        vs.add_child(tiles);
        side.add_child(vs);

        // branch colours: the lane colour where the branch's tip shows in the graph
        const colorOf = new Map();
        for (const c of t.commits) {
            if (c.branch && !colorOf.has(c.branch))
                colorOf.set(c.branch, laneColor(c.color));
        }
        const br = W.card('Branches', `${t.onGitHub} on GitHub`, 'cp-branches');
        const list = W.vbox('cp-branch-list');
        const branchRow = (dot, name, extras, age, hint) => {
            const r = W.box('cp-branch-row', {x_expand: true});
            r.add_child(new St.Widget({style_class: 'cp-branch-dot', style: `background-color: ${dot};`,
                y_align: Clutter.ActorAlign.CENTER}));
            r.add_child(W.label(name, 'cp-branch-name'));
            for (const e of extras)
                r.add_child(e);
            r.add_child(W.spacer());
            r.add_child(W.label(age, 'cp-branch-age'));
            if (hint)
                r.add_child(W.label(hint, 'cp-branch-hint'));
            return r;
        };
        for (const b of t.branches) {
            const extras = [];
            if (b.current)
                extras.push(W.label('you are here', 'cp-here'));
            if (!b.onGitHub)
                extras.push(W.pill('only here', 'amber'));
            // "up to date" is only as fresh as the last fetch
            const state = b.state === 'up to date' && !t.checkedAt ? 'matches last fetch' : b.state;
            extras.push(W.pill(state, b.tone === 'good' ? 'green' : b.tone === 'warn' ? 'amber' : 'grey'));
            const dot = colorOf.get(b.name) ?? ink(b.current ? W.LANE_COLORS[0] : ['main', 'master'].includes(b.name) ? '#4ade80' : '#71717a');
            list.add_child(branchRow(dot, b.name, extras, W.ago(b.age), b.hint));
        }
        if (t.stale.length) {
            const names = t.stale.slice(0, 2).map(b => b.name).join(' · ') + (t.stale.length > 2 ? ` · +${t.stale.length - 2}` : '');
            const months = a => Math.floor(a / 86400 / 30);
            const lo = months(t.stale[0].age), hi = months(t.stale[t.stale.length - 1].age);
            list.add_child(branchRow(ink('#52525b'), names, [W.pill('old', 'grey')],
                lo === hi ? `${lo} months` : `${lo}–${hi} months`, 'stale'));
        }
        br.add_child(W.scroll(list, 'cp-scroll cp-branch-scroll'));
        side.add_child(br);

        // pushes per day: only when signed in
        const pushes = t.origin ? this.ctx.engine.pushesFor(t.origin.repo) : null;
        if (pushes?.data) {
            const total = pushes.data.reduce((n, d) => n + d.count, 0);
            const pc = W.card('Pushes · last 14 days', `${total} push${total === 1 ? '' : 'es'}`, 'cp-pushes');
            const max = Math.max(1, ...pushes.data.map(d => d.count));
            pc.add_child(W.drawing(470, 56, (cr, w, h) => {
                const n = pushes.data.length, gap = 6, bw = (w - gap * (n - 1)) / n;
                pushes.data.forEach((d, i) => {
                    const bh = d.count ? 8 + (h - 8) * d.count / max : 4;
                    cr.setSourceRGBA(...W.rgba(ink(d.count ? '#60a5fa' : '#27272a')));
                    W.roundRect(cr, i * (bw + gap), h - bh, bw, bh, 3);
                    cr.fill();
                });
            }));
            side.add_child(pc);
        }
        return side;
    }
}

// git's own wording ("not a git repository (or any of the parent directories): .git") means nothing to most people
function plainError(message) {
    if (/not a git repository/i.test(message))
        return 'its .git folder is empty or broken, so git can\'t read it';
    if (/dubious ownership/i.test(message))
        return 'owned by another user, so git refuses to read it';
    return message;
}
