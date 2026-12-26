// SPDX-License-Identifier: MIT
// The full view: header, tab strip, the visible tab and the footer (Gitpulse's HeaderBar / TabStrip / FooterBar,
// redrawn in St). Only the visible tab is built; a failing tab shows an error line instead of breaking the rest.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';

import {initials} from '../git.js';
import * as Fmt from '../lib/format.js';
import {ActionsTab, InboxTab, IssuesTab, PullsTab} from './lists.js';
import {ProfileTab, StatusTab} from './profile.js';
import {TreeTab} from './tree.js';
import {IssuePage} from './page.js';
import {PullPage} from './pull.js';
import {RunPage} from './run.js';
import {ink, isLight} from '../tone.js';
import * as W from './widgets.js';

export const TABS = [
    ['inbox', 'Inbox', InboxTab], ['actions', 'Actions', ActionsTab], ['pulls', 'Pulls', PullsTab],
    ['issues', 'Issues', IssuesTab], ['tree', 'Tree', TreeTab], ['profile', 'Profile', ProfileTab],
    ['status', 'Status', StatusTab],
];

const ago = ms => Fmt.since(new Date(ms).toISOString());

export class FullView {
    constructor(ctx) {
        this.ctx = Object.assign(ctx, {view: this, openPage: item => this.openPage(item), rerender: what => this.queue(what)});
        this.tab = 'inbox';
        this.tabs = new Map(TABS.map(([id, , Cls]) => [id, new Cls(this.ctx)]));
        this.actor = W.vbox(`cp-view ${isLight() ? 'cp-light' : ''}`, {x_expand: true, y_expand: true});
        this._header = W.box('cp-header', {x_expand: true});
        this._strip = W.box('cp-tabs', {x_expand: true});
        this._content = new St.Bin({style_class: 'cp-content', x_expand: true, y_expand: true,
            x_align: Clutter.ActorAlign.FILL, y_align: Clutter.ActorAlign.FILL});
        this._footer = W.box('cp-footer', {x_expand: true});
        for (const a of [this._header, this._strip, this._content, this._footer])
            this.actor.add_child(a);
        this._idle = 0;
        this.actor.connect('destroy', () => {
            if (this._idle)
                GLib.Source.remove(this._idle);
            this._idle = 0;
            this._destroyed = true;
        });
        this.render();
    }

    get engine() {
        return this.ctx.engine;
    }

    openPage(item) {
        this.dropPage();
        const Type = item.runId ? RunPage : item.repo ? PullPage : IssuePage;
        this.page = new Type(this, item);
        this._strip.hide();
        this._header.hide();
        this._footer.hide();
        this._content.hide();
        this.actor.add_child(this.page.actor);
        this.page.start();
    }

    dropPage() {
        if (!this.page) return;
        this.page.actor.destroy();
        this.page = null;
        this._content.show();
        this._strip.show();
        this._header.show();
        this._footer.show();
    }

    back() {
        if (this.page?.confirm) return this.page.cancel();
        if (!this.page) return this.ctx.close();
        this.dropPage();
        this.render();
    }

    show(tab) {
        this.dropPage();
        if (!this.tabs.has(tab))
            return;
        this.tab = tab;
        this.tabs.get('tree').pickerOpen = false;
        if (tab === 'tree')
            this.tabs.get('tree').refresh();
        this.render();
    }

    /** Coalesce bursts of engine changes into one rebuild. */
    queue(what = '') {
        if (this.page && !this._destroyed) this.page.current();
        if (this.page || this._destroyed || this._idle)
            return;
        if (what === 'busy') {
            this._renderFooter();
            return;
        }
        this._idle = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._idle = 0;
            this.render();
            return GLib.SOURCE_REMOVE;
        });
    }

    render() {
        if (this.page || this._destroyed)
            return;
        this._guard('header', () => this._renderHeader());
        this._guard('tabs', () => this._renderStrip());
        this._guard('content', () => {
            const old = this._content.get_child();
            this._content.set_child(this.tabs.get(this.tab).build());
            old?.destroy();
        }, () => {
            const old = this._content.get_child();
            this._content.set_child(W.placeholder('This tab ran into a problem', 'The other tabs still work. Details are in the system log.',
                'dialog-warning-symbolic'));
            old?.destroy();
        });
        this._guard('footer', () => this._renderFooter());
    }

    _guard(what, fn, fallback = null) {
        try {
            fn();
        } catch (e) {
            logError(e, `codepulse: ${this.tab} ${what}`);
            try {
                fallback?.();
            } catch {}
        }
    }

    _renderHeader() {
        W.clearChildren(this._header);
        const v = this.engine.viewer;
        const needs = this.engine.badge.needsYou;
        // local work, its own part next to "need you": repos with commits not pushed
        const push = this.ctx.local?.toPush ?? 0;
        const local = push ? ` · ${push} repo${push === 1 ? '' : 's'} to push` : '';
        let title = 'Code', subtitle, status = null, avatar = 'GH';
        if (this.tab === 'tree') {
            const h = this.tabs.get('tree').header();
            title = h.title;
            subtitle = h.subtitle;
            status = h.status;
            avatar = v ? initials(v.name || v.login) : h.avatar;
        } else if (v) {
            title = v.name || v.login;
            avatar = initials(title);
            const more = Math.max(0, this.engine.badge.unread - needs);
            subtitle = `${v.login} · ${needs ? `${needs} need${needs === 1 ? 's' : ''} you` : 'nothing needs you'}${local}${more ? ` · ${more} more` : ''}`;
        } else if (this.engine.configured) {
            subtitle = (this.engine.errorFor('inbox') ? 'GitHub did not accept the token' : 'signing in…') + local;
        } else {
            subtitle = `not signed in to GitHub · Tree and Status work without it${local}`;
        }
        this._header.add_child(W.avatar(avatar, true, 'cp-avatar-head'));
        const text = W.vbox('cp-head-text', {y_align: Clutter.ActorAlign.CENTER});
        text.add_child(W.label(title, 'cp-head-title'));
        const sub = W.label(subtitle, 'cp-head-subtitle');
        if (this.tab === 'tree') {
            const t = this.tabs.get('tree');
            const branch = t.data.get(t.current?.path)?.head;
            if (branch) {
                // "on <branch>" in blue like the mock-up
                sub.clutter_text.set_markup(GLib.markup_escape_text(subtitle, -1)
                    .replace(`on ${GLib.markup_escape_text(branch, -1)}`, `on <span foreground="${ink('#60a5fa')}" weight="bold">${GLib.markup_escape_text(branch, -1)}</span>`));
            }
        } else if ((v && needs) || push) {
            sub.clutter_text.set_markup(GLib.markup_escape_text(subtitle, -1)
                .replace(/(\d+ needs? you)/, `<span foreground="${ink('#60a5fa')}" weight="bold">$1</span>`)
                .replace(/(\d+ repos? to push)/, `<span foreground="${ink('#f87171')}" weight="bold">$1</span>`));
        }
        text.add_child(sub);
        this._header.add_child(text);
        this._header.add_child(W.spacer());
        if (status)
            this._header.add_child(W.pill(status[0], status[1], 'cp-head-pill'));
        this._header.add_child(W.iconButton('view-refresh-symbolic', '', () => {
            this.engine.refreshAll(true);
            if (this.tab === 'tree')
                this.tabs.get('tree').refresh(true);
            if (this.tab === 'status' || !this.engine.configured)
                this.engine.refreshStatus();
        }));
        this._header.add_child(W.iconButton('emblem-system-symbolic', '', () => this.ctx.openPrefs()));
        this._header.add_child(W.iconButton('window-close-symbolic', '', () => this.ctx.close()));
    }

    _renderStrip() {
        W.clearChildren(this._strip);
        const per = this.engine.badge.perTab;
        for (const [id, name] of TABS) {
            const n = per[id] ?? 0;
            const b = new St.Button({style_class: `cp-tab ${id === this.tab ? 'cp-tab-on' : ''}`, can_focus: true});
            const inner = W.box('cp-tab-inner');
            inner.add_child(W.label(name, 'cp-tab-label'));
            if (n)
                inner.add_child(W.label(String(n), 'cp-tab-count'));
            b.set_child(inner);
            b.connect('clicked', () => this.show(id));
            this._strip.add_child(b);
        }
        this._strip.add_child(W.spacer());
        const extra = this.tabs.get(this.tab).tabBarExtra?.();
        if (extra)
            this._strip.add_child(extra);
    }

    _renderFooter() {
        if (this._destroyed)
            return;
        W.clearChildren(this._footer);
        const e = this.engine;
        const ok = !e.primaryError || e.primaryError === 'no_token';
        this._footer.add_child(new St.Widget({style_class: `cp-dot cp-dot-${ok ? 'green' : 'amber'}`, y_align: Clutter.ActorAlign.CENTER}));
        let text;
        if (this.tab === 'tree') {
            const t = this.tabs.get('tree');
            const d = t.data.get(t.current?.path);
            const L = this.ctx.local;
            const check = t.checkEvery ? `checks GitHub ${t.checkEvery} (fetch only)` : 'background fetch is off';
            if (t.current)
                text = d ? `read ${ago(d.at)} · ${check}` : 'reading…';
            else
                text = L?.scannedAt ? `scanned ${ago(L.scannedAt)} · ${L.repos.length} repos · ${check}` : 'looking for repos…';
        } else if (!e.configured) {
            text = e.statusSummary ? `status ${ago(e.lastStatus)}` : 'not signed in';
        } else {
            text = e.lastUpdateMs ? `updated ${ago(e.lastUpdateMs)}` : 'loading…';
        }
        if (e.busy)
            text += ' · refreshing';
        this._footer.add_child(W.label(text, 'cp-footer-text cp-mono'));
        if (e.primaryError && e.primaryError !== 'no_token') {
            const words = {auth: 'token refused', rate_limit: 'rate limited', offline: 'offline'};
            this._footer.add_child(W.label(`· ${words[e.primaryError] ?? e.primaryError}`, 'cp-footer-text cp-text-amber'));
        }
        this._footer.add_child(W.spacer());
        if (e.rateLimit > 0) {
            const frac = Math.max(0, Math.min(1, e.rateRemaining / e.rateLimit));
            const meter = new St.Widget({style_class: 'cp-meter', y_align: Clutter.ActorAlign.CENTER});
            meter.add_child(new St.Widget({style_class: 'cp-meter-fill', style: `width: ${Math.round(40 * frac)}px;`}));
            this._footer.add_child(meter);
            this._footer.add_child(W.label(`${e.rateRemaining} left`, 'cp-footer-text cp-mono'));
        }
        if (e.configured && this.tab === 'inbox' && e.badge.unread) {
            // marking read is a write: only ever from this button, and only after a second click
            if (this._confirmRead) {
                this._footer.add_child(W.button('Mark all read on GitHub?', 'cp-button-warn cp-footer-button', b => {
                    b.reactive = false;
                    this._confirmRead = false;
                    e.markAllRead(ok => {
                        this._readFailed = !ok;
                        this.queue();
                    });
                }));
                this._footer.add_child(W.button('Cancel', 'cp-footer-button', () => {
                    this._confirmRead = false;
                    this._renderFooter();
                }));
            } else {
                if (this._readFailed)
                    this._footer.add_child(W.label('GitHub did not mark them read', 'cp-footer-text cp-text-amber'));
                this._footer.add_child(W.button('✓ Mark all read', 'cp-footer-button', () => {
                    this._confirmRead = true;
                    this._readFailed = false;
                    this._renderFooter();
                }));
            }
        }
    }
}
