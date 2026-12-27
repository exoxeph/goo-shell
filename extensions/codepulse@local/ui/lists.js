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
export function itemRow(it, {onClick, icon, pills}) {
    const r = W.row('cp-item', onClick);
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
    }

    get engine() {
        return this.ctx.engine;
    }

    get items() {
        return this.engine.sections[this.section];
    }

    /** What the chosen chip leaves, most pressing first. */
    get shown() {
        return Contract.sortItems(Contract.applyChip(this.items, this.chip), this.section);
    }

    build() {
        if (!this.engine.configured)
            return signedOut(this.ctx);
        const page = W.vbox('cp-page', {x_expand: true, y_expand: true});
        const row = W.box('cp-chips');
        for (const [id, text] of this.chips) {
            row.add_child(W.button(`${text}  ${Contract.applyChip(this.items, id).length}`,
                `cp-chip ${id === this.chip ? 'cp-chip-on' : ''}`, () => this.pick(id)));
        }
        page.add_child(row);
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
    section = 'inbox';
    emptyText = 'Inbox zero';
    emptyIcon = 'mail-read-symbolic';

    chips = [['all', 'All'], ['needs', 'Needs you'], ['mention', 'Mentions'], ['unread', 'Unread']];

    fill(list) {
        const items = this.shown;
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
    section = 'actions';
    emptyText = 'No recent workflow runs';
    emptyIcon = 'media-playback-start-symbolic';

    chips = [['all', 'All'], ['failed', 'Failed'], ['active', 'Running']];

    fill(list) {
        for (const it of this.shown) {
            list.add_child(itemRow(it, {
                icon: runIcon(it), pills: [W.pill(it.label, W.TONE[it.tone])],
                onClick: () => this.ctx.openPage(it),
            }));
        }
    }
}

export class PullsTab extends ListTab {
    slot = 'search';
    section = 'pulls';
    emptyText = 'No open pull requests';
    emptyIcon = 'mail-send-symbolic';

    chips = [['all', 'All'], ['review', 'Review asked'], ['mine', 'Yours']];

    fill(list) {
        const items = this.shown;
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
    section = 'issues';
    emptyText = 'No open issues involving you';
    emptyIcon = 'emblem-ok-symbolic';

    chips = [['all', 'All'], ['assigned', 'Assigned'], ['mine', 'Opened by you']];

    fill(list) {
        for (const it of this.shown) {
            const pills = [W.pill(it.label, W.TONE[it.tone])];
            if (it.detail)
                pills.push(W.pill(it.detail, 'grey'));
            const row = W.box('cp-item-meta');
            list.add_child(row);
            row.add_child(itemRow(it, {
                icon: it.assigned ? 'avatar-default-symbolic' : 'dialog-information-symbolic', pills,
                onClick: () => this.ctx.openPage(it),
            }));
            boardButton(row, this.ctx.view, {...it.raw, url: it.url, title: it.title});
        }
    }
}
