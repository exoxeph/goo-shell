// SPDX-License-Identifier: MIT
import St from 'gi://St';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import * as Fmt from '../lib/format.js';
import {widgets, boardButton} from './board.js';
import {timeline, blockers, hunks, reviewers, reviewState} from '../lib/details.mjs';
import {Page, button, entry, line, web} from './page.js';
import {ink} from '../tone.js';
import * as W from './widgets.js';

async function markdown() {
    try {
        const ext = widgets();
        if (!ext) return null;
        const root = ext.dir.get_uri() + '/notes/';
        const [{parse}, {reader}, {Sheet}] = await Promise.all(['markdown', 'reader', 'editor']
            .map(name => import(root + name + '.js')));
        return widgets() === ext ? {parse, reader, Sheet} : null;
    } catch { return null; }
}

function draftFile(account, repo, number) {
    const key = JSON.stringify([account.host, account.id, account.userId || account.login, repo, number]);
    const dir = GLib.build_filenamev([GLib.get_user_data_dir(), 'codepulse', 'drafts']);
    GLib.mkdir_with_parents(dir, 0o700);
    return Gio.File.new_for_path(dir).get_child(GLib.compute_checksum_for_string(GLib.ChecksumType.SHA256, key, -1));
}

export class PullPage extends Page {
    async load() {
        const n = this.item.raw?.number || Number(String(this.item.number).replace('#', ''));
        this.comments = this.root + '/issues/' + n + '/comments';
        this.file = draftFile(this.account, this.item.repo, n);
        if (this.item.kind === 'issue') {
            const [issue, comments, md] = await Promise.all([this.call(this.root + '/issues/' + n),
                this.call(this.comments, {list: null}), markdown()]);
            if (!this.current()) return;
            this.md = md;
            const top = W.card('Issue #' + n, issue.state);
            this.body.add_child(top);
            line(top, issue.title, 'cp-head-title');
            line(top, [issue.user.login, ...issue.labels.map(l => l.name ?? l)].join(' · '), 'cp-mono');
            this.prose(top, issue.body);
            boardButton(top, this.view, {...issue, url: issue.html_url});
            this.conversation(timeline(comments));
            return;
        }
        const path = this.path = this.root + '/pulls/' + n;
        const pr = this.pr = await this.call(path);
        if (!pr?.head?.sha) throw new Error('GitHub did not return a pull request head.');
        const commit = this.root + '/commits/' + pr.head.sha;
        const missing = [];
        const list = (url, field, name) => this.call(url, {list: field}).catch(() => {
            missing.push(name);
            return [];
        });
        const [repo, checks, statuses, reviews, files, comments, inline, md, commits] = await Promise.all([
            this.call(this.root).catch(() => { missing.push('repository permissions'); return {}; }),
            list(commit + '/check-runs', 'check_runs', 'checks'), list(commit + '/status', 'statuses', 'statuses'),
            list(path + '/reviews', null, 'reviews'), list(path + '/files', null, 'files'),
            list(this.comments, null, 'comments'), list(path + '/comments', null, 'inline comments'), markdown(),
            this.item.previous ? list(this.root + '/compare/' + this.item.previous + '...' + pr.head.sha,
                'commits', 'new commits') : [],
        ]);
        if (!this.current()) return;
        this.md = md;
        const top = W.card('Pull request #' + n, pr.commits + ' commits');
        this.body.add_child(top);
        line(top, pr.title, 'cp-head-title');
        line(top, `@${pr.user.login} · ${pr.head.label} → ${pr.base.ref} · ${pr.head.sha.slice(0, 8)}`, 'cp-mono');
        for (const c of commits)
            line(top, c.sha.slice(0, 8) + ' · ' + c.commit.message.split('\n')[0], 'cp-mono');
        if (this.item.previous && !commits.length)
            web(top, 'Review commits on GitHub', pr.html_url + '/commits');
        this.prose(top, pr.body);
        boardButton(top, this.view, {...pr, url: pr.html_url});
        line(top, 'Reviewers · ' + (reviewers(pr, reviews) || 'None'));
        const all = [...checks, ...statuses];
        line(top, 'Checks · ' + (all.map(c => (c.name || c.context) + ' — ' +
            (c.conclusion || c.status || c.state)).join('   ·   ') || 'None'));
        if (missing.length) line(top, 'Unavailable · ' + missing.join(', '), 'cp-text-amber');
        const gate = W.vbox('cp-page');
        top.add_child(gate);
        const offer = () => {
            W.clearChildren(gate);
            const reasons = blockers(this.pr, all, reviews);
            if (reasons.length) line(gate, reasons.join(' · '), 'cp-text-red');
            else if (repo.permissions?.push && !missing.some(x => ['checks', 'statuses', 'reviews'].includes(x)))
                this.merge(gate, repo);
        };
        if (pr.state === 'open' && !pr.merged && pr.mergeable === null) {
            line(gate, 'GitHub is still checking whether this can be merged…');
            this.recheck(offer);
        } else {
            offer();
        }
        this.files(files);
        this.conversation(timeline(comments, reviews, inline));
    }

    // After a push GitHub takes a few seconds to say whether a pull request merges cleanly.
    recheck(offer, left = 6) {
        this.checking = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1500, () => {
            this.checking = 0;
            this.call(this.path).then(pr => {
                if (pr.mergeable === null && left > 1) return this.recheck(offer, left - 1);
                // a new head needs the whole page again: its checks and files are different
                if (pr.head.sha !== this.pr.head.sha)
                    return this.view.openPage({...this.item, previous: this.pr.head.sha});
                this.pr = pr;
                offer();
            }).catch(() => {});
            return GLib.SOURCE_REMOVE;
        });
    }

    cleanup() {
        if (this.checking) GLib.Source.remove(this.checking);
        this.checking = 0;
    }

    conversation(events) {
        const thread = W.card('Conversation');
        this.body.add_child(thread);
        for (const event of events) {
            const message = W.vbox('cp-message');
            thread.add_child(message);
            line(message, [event.user?.login, reviewState(event.state), event.path, Fmt.relative(event.submitted_at || event.created_at)]
                .filter(Boolean).join(' · '), 'cp-mono');
            this.prose(message, event.body);
        }
        this.reply(thread);
    }

    prose(parent, text) {
        if (!text) return;
        if (this.md) {
            try {
                const blocks = this.md.parse(text).map(b => this.md.reader({}, b, () => {}, () => {}));
                for (const block of blocks) parent.add_child(block);
                return;
            } catch {}
        }
        line(parent, text);
    }

    files(files) {
        const pr = this.pr;
        const huge = pr.changed_files > 100 || pr.additions + pr.deletions > 10000;
        const card = W.card('Changed files', String(pr.changed_files));
        this.body.add_child(card);
        if (huge || files.length < pr.changed_files)
            web(card, 'Large change · view full diff on GitHub', pr.html_url + '/files');
        for (const f of files) {
            const row = W.box('cp-item-meta');
            card.add_child(row);
            if (huge || !f.patch) {
                line(row, f.filename, 'cp-mono');
                if (!huge) web(row, 'Patch unavailable · open file', f.blob_url || pr.html_url);
            } else {
                const diff = W.vbox();
                card.add_child(diff);
                button(row, f.filename, () => {
                    if (diff.get_n_children()) return W.clearChildren(diff);
                    for (const markup of hunks(f.patch, ink))
                        line(diff, '', 'cp-mono').clutter_text.set_markup('\u200b' + markup);
                });
            }
            row.add_child(W.label('+' + f.additions, 'cp-add'));
            row.add_child(W.label('−' + f.deletions, 'cp-del'));
        }
    }

    reply(card) {
        let text = '';
        if (this.file.query_exists(null))
            text = new TextDecoder().decode(this.file.load_contents(null)[1]);
        const save = value => {
            text = value;
            try {
                this.file.replace_contents(new TextEncoder().encode(text), null, false,
                    Gio.FileCreateFlags.PRIVATE | Gio.FileCreateFlags.REPLACE_DESTINATION, null);
            } catch { this.status.text = 'Could not save draft'; }
        };
        const editor = W.vbox(this.md ? 'cp-reply' : '');
        card.add_child(editor);
        if (this.md) {
            try {
                const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
                editor.height = 120 * scale;
                const doc = {text, edit(value) { this.text = value; save(value); }};
                this.sheet = new this.md.Sheet({actor: editor, doc, host: {scale}, mode: {},
                    placeholder: 'Write a reply…'});
            } catch {
                W.clearChildren(editor);
                editor.style_class = '';
                editor.height = -1;
            }
        }
        if (!this.sheet) {
            this.field = entry(editor, 'Write a reply…', true, text);
            this.field.clutter_text.connect('text-changed', t => save(t.text));
        }
        const row = W.box('cp-drawer-actions');
        card.add_child(row);
        const send = event => async () => {
            const body = text;
            if (!body.trim() && event !== 'APPROVE') throw new Error('Write a message first.');
            await this.call(event ? this.path + '/reviews' : this.comments, {method: 'POST',
                body: event ? {event, body, commit_id: this.pr.head.sha} : {body}});
            if (!this.current()) return;
            if (body === text && this.file.query_exists(null)) this.file.delete(null);
            this.reload('Sent');
        };
        for (const [title, event] of [['Comment', null],
            ['Request changes', 'REQUEST_CHANGES'], ['Approve', 'APPROVE']]) {
            // GitHub takes no review from the author of a pull request
            if (event && (!this.pr || this.pr.user?.login.toLowerCase() === this.account.login.toLowerCase())) continue;
            button(row, title, b => this.write(b, send(event)), event ? '' : 'cp-button-primary');
        }
    }

    merge(card, repo) {
        const row = W.box('cp-drawer-actions');
        card.add_child(row);
        for (const method of ['merge', 'squash', 'rebase']) {
            if (!repo[method === 'merge' ? 'allow_merge_commit' : 'allow_' + method + '_merge']) continue;
            button(row, method[0].toUpperCase() + method.slice(1), () => {
                if (this.busy || !this.current()) return;
                const pr = this.pr;
                const box = W.card('Confirm ' + method);
                this.actor.insert_child_below(box, this.scroll);
                this.scroll.hide();
                this.confirm = box;
                line(box, `${this.item.repo} · ${pr.head.label} → ${pr.base.ref} · ${pr.commits} commits · ${pr.head.sha.slice(0, 8)}`);
                let remove = false;
                if (pr.head.repo?.full_name === this.item.repo && repo.default_branch &&
                    pr.head.ref !== repo.default_branch && pr.head.ref !== pr.base.ref)
                    button(box, '□ Delete branch after', b => {
                        if (!this.busy) {
                            remove = !remove;
                            b.label = (remove ? '☑' : '□') + ' Delete branch after';
                        }
                    });
                const actions = W.box('cp-drawer-actions');
                box.add_child(actions);
                button(actions, 'Confirm merge', b => this.write(b, () => this.submit(method, remove)), 'cp-button-warn');
                button(actions, 'Cancel', () => this.cancel());
            }, 'cp-button-primary');
        }
    }

    cancel() {
        if (!this.confirm || this.busy) return;
        this.confirm.destroy();
        this.confirm = null;
        this.scroll.show();
    }

    async submit(method, remove) {
        const {sha, ref} = this.pr.head;
        const latest = await this.call(this.path);
        const moved = () => this.view.openPage({...this.item, previous: sha,
            notice: 'New commits or changed head. Review the updated PR and confirm again.'});
        if (latest.head.sha !== sha || latest.base.ref !== this.pr.base.ref || latest.head.ref !== ref)
            return moved();
        if (latest.draft || latest.state !== 'open' || latest.mergeable === false || latest.mergeable_state === 'blocked')
            return this.reload('Merge blocked. Check the updated PR.');
        try {
            const result = await this.call(this.path + '/merge', {method: 'PUT', body: {sha, merge_method: method}});
            if (!result.merged) throw new Error(result.message || 'Merge refused');
        } catch (e) {
            if (e.status === 409) return moved();
            throw e;
        }
        let message = 'Merged';
        if (remove && latest.head.repo?.full_name === this.item.repo && this.current()) {
            try {
                const repo = await this.call(this.root);
                const branch = 'heads/' + ref.split('/').map(encodeURIComponent).join('/');
                const tip = await this.call(this.root + '/git/ref/' + branch);
                if (!repo.default_branch || repo.default_branch === ref || tip.object.sha !== sha)
                    throw new Error('Branch changed');
                await this.call(this.root + '/git/refs/' + branch, {method: 'DELETE'});
                message += ' · branch deleted';
            } catch { message += ' · could not safely delete branch'; }
        }
        if (this.current()) this.reload(message);
    }
}
