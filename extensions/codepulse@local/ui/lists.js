// SPDX-License-Identifier: MIT
// Inbox, Actions, Pulls and Issues. The list logic (chips, sort, de-dup, freshness) follows Gitpulse's
// ActivityList.qml / FilterChips.qml / RowActions.qml and calls the ported Contract.js; the rows are new St code.
import Clutter from 'gi://Clutter';
import St from 'gi://St';

import * as Contract from '../lib/contract.js';
import * as Fmt from '../lib/format.js';
import * as Forge from '../lib/forge.js';
import {boardButton} from './board.js';
import * as W from './widgets.js';

const ICON = {
    review_requested: 'document-edit-symbolic', approval_requested: 'document-edit-symbolic',
    mention: 'avatar-default-symbolic', team_mention: 'system-users-symbolic', assign: 'avatar-default-symbolic',
    security_alert: 'dialog-warning-symbolic', ci_activity: 'media-playback-start-symbolic',
    state_change: 'emblem-ok-symbolic', comment: 'mail-unread-symbolic', author: 'document-edit-symbolic',
};

function runIcon(it) {
    if (it.running)
        return 'emblem-synchronizing-symbolic';
    if (it.tone === 'negative')
        return 'process-stop-symbolic';
    if (it.tone === 'positive')
        return 'emblem-ok-symbolic';
    return 'media-playback-pause-symbolic';
}

function pullIcon(it) {
    return it.merged ? 'emblem-ok-symbolic' : it.draft ? 'document-edit-symbolic' : 'mail-send-symbolic';
}

/** One list row in Gitpulse's layout: accent bar, icon tile, title, meta line with pills, time. */
export function itemRow(it, {onClick, icon, pills = [], selected = false} = {}) {
    const r = W.row(`cp-item ${selected ? 'cp-item-open' : ''}`, onClick);
    const tone = W.TONE[it.tone] ?? 'grey';
    r.inner.add_child(new St.Widget({style_class: `cp-item-bar cp-bar-${it.counts || it.tone === 'negative' ? tone : 'none'}`}));
    const tile = new St.Bin({style_class: `cp-item-tile cp-tile-${tone}`, y_align: Clutter.ActorAlign.CENTER,
        child: new St.Icon({icon_name: icon, style_class: 'cp-item-icon'})});
    r.inner.add_child(tile);
    const text = W.vbox('cp-item-text', {x_expand: true});
    text.add_child(W.label(it.title, `cp-item-title ${it.unread || it.kind !== 'notification' ? '' : 'cp-dim'}`));
    const meta = W.box('cp-item-meta');
    const where = [Forge.shortName(it.provider), it.repo, it.kind === 'run' ? it.detail : it.number].filter(Boolean).join(' · ');
    meta.add_child(W.label(where, 'cp-mono cp-item-where'));
    for (const p of pills)
        meta.add_child(p);
    if (it.additions !== null && it.additions !== undefined)
        meta.add_child(W.label(Fmt.diffAdditions(it.additions), 'cp-mono cp-add'));
    if (it.deletions !== null && it.deletions !== undefined)
        meta.add_child(W.label(Fmt.diffDeletions(it.deletions), 'cp-mono cp-del'));
    text.add_child(meta);
    r.inner.add_child(text);
    r.inner.add_child(W.label(Fmt.relative(it.updatedAt), 'cp-item-time cp-mono'));
    return r;
}

function chips(defs, current, onPick) {
    const b = W.box('cp-chips');
    for (const [id, text, count] of defs) {
        const c = W.button(count === null ? text : `${text}  ${count}`, `cp-chip ${id === current ? 'cp-chip-on' : ''}`,
            () => onPick(id));
        b.add_child(c);
    }
    return b;
}

function signedOut(ctx) {
    return W.placeholder('Sign in to GitHub in settings',
        'Paste a token (notifications, repo including writes, read:org, read:user). It is kept in GNOME Keyring. ' +
        'Tree and Status work without it.', 'dialog-password-symbolic', 'Open settings', () => ctx.openPrefs());
}

function errorLine(ctx, slot) {
    const e = ctx.engine.errorFor(slot);
    if (!e)
        return null;
    const words = {auth: 'GitHub refused the token (expired or revoked?)', forbidden: 'the token cannot read this',
        rate_limit: 'rate limit reached, waiting for the reset', offline: 'cannot reach GitHub',
        server: 'GitHub had a problem, retrying later', not_found: 'not found', parse: 'unreadable reply'};
    return W.label(`⚠ ${words[e] ?? e}${ctx.engine.messageFor(slot) ? ` · ${ctx.engine.messageFor(slot)}` : ''}`, 'cp-error-line');
}

class ListTab {
    constructor(ctx) {
        this.ctx = ctx;
        this.chip = 'all';
        this.open = '';
    }

    get engine() {
        return this.ctx.engine;
    }

    build() {
        if (!this.engine.configured)
            return signedOut(this.ctx);
        const page = W.vbox('cp-page', {x_expand: true, y_expand: true});
        page.add_child(this.chipRow());
        const err = errorLine(this.ctx, this.slot);
        if (err)
            page.add_child(err);
        const list = W.vbox('cp-list', {x_expand: true});
        this.fill(list);
        if (!list.get_n_children()) {
            list.add_child(W.placeholder(this.engine.everLoaded || this.engine.errorFor(this.slot) ? this.emptyText
                : 'Loading…', '', this.emptyIcon));
        }
        page.add_child(W.scroll(list));
        return page;
    }

    pick(chip) {
        this.chip = chip;
        this.ctx.rerender();
    }
}

export class InboxTab extends ListTab {
    slot = 'inbox';
    emptyText = 'Inbox zero';
    emptyIcon = 'mail-read-symbolic';

    chipRow() {
        const items = this.engine.sections.inbox;
        return chips([
            ['all', 'All', items.length], ['needs', 'Needs you', Contract.applyChip(items, 'needs').length],
            ['mention', 'Mentions', Contract.applyChip(items, 'mention').length],
            ['unread', 'Unread', Contract.applyChip(items, 'unread').length],
        ], this.chip, c => this.pick(c));
    }

    fill(list) {
        const items = Contract.sortItems(Contract.applyChip(this.engine.sections.inbox, this.chip), 'inbox');
        // Gitpulse: unread and inside the freshness window → "new since you last looked"
        const looked = this.ctx.lastLooked() || Date.now() - 3600000;
        const fresh = items.filter(i => i.unread && Date.parse(i.updatedAt) >= looked);
        const older = items.filter(i => !fresh.includes(i));
        if (fresh.length)
            list.add_child(W.label('NEW SINCE YOU LAST LOOKED', 'cp-divider cp-divider-accent'));
        const add = it => list.add_child(itemRow(it, {
            icon: ICON[it.reason] ?? 'mail-unread-symbolic',
            pills: [W.pill(it.label, it.unread ? (it.counts ? 'blue' : W.TONE[it.tone]) : 'grey')],
            onClick: () => it.raw?.subject?.type === 'PullRequest'
                ? this.ctx.openPage(it) : it.raw?.subject?.type === 'Issue'
                    ? this.ctx.openPage({...it, kind: 'issue'}) : W.openUrl(it.url),
        }));
        fresh.forEach(add);
        if (fresh.length && older.length)
            list.add_child(W.label('EARLIER', 'cp-divider'));
        older.forEach(add);
    }
}

export class ActionsTab extends ListTab {
    slot = 'actions';
    emptyText = 'No recent workflow runs';
    emptyIcon = 'media-playback-start-symbolic';

    chipRow() {
        const items = this.engine.sections.actions;
        return chips([
            ['all', 'All', items.length], ['failed', 'Failed', Contract.applyChip(items, 'failed').length],
            ['active', 'Running', Contract.applyChip(items, 'active').length],
        ], this.chip, c => this.pick(c));
    }

    fill(list) {
        const items = Contract.sortItems(Contract.applyChip(this.engine.sections.actions, this.chip), 'actions');
        for (const it of items) {
            const isOpen = this.open === it.id;
            list.add_child(itemRow(it, {
                icon: runIcon(it), selected: isOpen,
                pills: [W.pill(it.label, W.TONE[it.tone])],
                onClick: () => {
                    if (it.runId) return this.ctx.openPage(it);
                    this.open = isOpen ? '' : it.id;
                    this.confirm = '';
                    this.ctx.rerender();
                },
            }));
            if (isOpen)
                list.add_child(this.drawer(it));
        }
    }

    drawer(it) {
        const d = W.vbox('cp-drawer');
        const facts = [['branch', it.detail || '—'], ['job', it.raw?.display_title || it.title],
            ['by', it.actor || '—'], ['updated', Fmt.since(it.updatedAt)]];
        for (const [k, v] of facts) {
            const line = W.box('cp-drawer-line');
            line.add_child(W.label(k, 'cp-mono cp-drawer-key'));
            line.add_child(W.label(v, 'cp-mono cp-drawer-value'));
            d.add_child(line);
        }
        const actions = W.box('cp-drawer-actions');
        actions.add_child(W.button('Open', 'cp-button-primary', () => W.openUrl(it.url)));
        if (it.pullNumber)
            actions.add_child(W.button(`Pull request #${it.pullNumber}`, '', () => W.openUrl(Forge.itemPullUrl(it))));
        // Re-run is the only write Gitpulse has: always behind a second click.
        if (this.confirm === it.id) {
            actions.add_child(W.button('Re-run this workflow?', 'cp-button-warn', b => {
                b.reactive = false;
                b.label = 'Asking GitHub…';
                this.engine.rerun(it, ok => {
                    this.confirm = '';
                    this.note = ok ? 'Re-run requested' : 'Re-run failed';
                    this.ctx.rerender();
                });
            }));
            actions.add_child(W.button('Cancel', '', () => {
                this.confirm = '';
                this.ctx.rerender();
            }));
        } else if (!it.running) {
            actions.add_child(W.button('Re-run', '', () => {
                this.confirm = it.id;
                this.note = '';
                this.ctx.rerender();
            }));
        }
        actions.add_child(W.button('Repository', '', () => W.openUrl(Forge.itemRepoUrl(it))));
        if (this.note)
            actions.add_child(W.label(this.note, 'cp-note'));
        d.add_child(actions);
        return d;
    }
}

export class PullsTab extends ListTab {
    slot = 'search';
    emptyText = 'No open pull requests';
    emptyIcon = 'mail-send-symbolic';

    chipRow() {
        const items = this.engine.sections.pulls;
        return chips([
            ['all', 'All', items.length], ['review', 'Review asked', Contract.applyChip(items, 'review').length],
            ['mine', 'Yours', Contract.applyChip(items, 'mine').length],
        ], this.chip, c => this.pick(c));
    }

    fill(list) {
        const items = Contract.sortItems(Contract.applyChip(this.engine.sections.pulls, this.chip), 'pulls');
        const review = items.filter(i => i.reviewRequested);
        const mine = items.filter(i => !i.reviewRequested && i.yours);
        const other = items.filter(i => !review.includes(i) && !mine.includes(i));
        const add = it => list.add_child(itemRow(it, {
            icon: pullIcon(it),
            pills: [it.reviewRequested ? W.pill('review asked', 'purple') : it.yours ? W.pill('your PR', 'blue') : null,
                it.draft ? W.pill('draft', 'grey') : null, it.duplicate ? W.pill('in inbox', 'grey') : null].filter(Boolean),
            onClick: () => this.ctx.openPage(it),
        }));
        for (const [title, group] of [['Awaiting your review', review], ['Yours', mine], ['Other', other]]) {
            if (!group.length)
                continue;
            list.add_child(W.label(title.toUpperCase(), 'cp-divider'));
            group.forEach(add);
        }
    }
}

export class IssuesTab extends ListTab {
    tabBarExtra() {
        return this.engine.configured ? W.button('New issue', 'cp-button-primary', () => this.ctx.openPage({})) : null;
    }

    slot = 'search';
    emptyText = 'No open issues involving you';
    emptyIcon = 'emblem-ok-symbolic';

    chipRow() {
        const items = this.engine.sections.issues;
        return chips([
            ['all', 'All', items.length], ['assigned', 'Assigned', Contract.applyChip(items, 'assigned').length],
            ['mine', 'Opened by you', Contract.applyChip(items, 'mine').length],
        ], this.chip, c => this.pick(c));
    }

    fill(list) {
        const items = Contract.sortItems(Contract.applyChip(this.engine.sections.issues, this.chip), 'issues');
        for (const it of items) {
            const pills = [W.pill(it.label, W.TONE[it.tone])];
            if (it.detail)
                pills.push(W.pill(it.detail, 'grey'));
            const row = W.box('cp-item-meta');
            list.add_child(row);
            row.add_child(itemRow(Object.assign({}, it, {additions: null, deletions: null, detail: ''}), {
                icon: it.assigned ? 'avatar-default-symbolic' : 'dialog-information-symbolic', pills,
                onClick: () => this.ctx.openPage(it),
            }));
            boardButton(row, this.ctx.view, {...it.raw, url: it.url, title: it.title});
        }
    }
}
