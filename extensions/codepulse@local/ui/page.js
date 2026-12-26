// SPDX-License-Identifier: MIT
import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import St from 'gi://St';
import * as GitHub from '../lib/github.js';
import * as W from './widgets.js';

export function line(parent, text, style = '') {
    const l = W.label(text, style);
    l.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
    l.clutter_text.line_wrap = true;
    l.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
    parent.add_child(l);
    return l;
}

export function button(parent, title, click, style = '') {
    const b = W.button(title, style, click);
    parent.add_child(b);
    return b;
}

export function entry(parent, hint, multi = false, text = '') {
    const field = new St.Entry({style_class: 'cp-entry', hint_text: hint, can_focus: true, x_expand: true, text});
    if (multi) {
        field.y_align = Clutter.ActorAlign.START;
        field.clutter_text.single_line_mode = false;
        field.clutter_text.activatable = false;
        field.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
        field.clutter_text.line_wrap = true;
        field.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
        const area = W.vbox('cp-entry', {style: 'min-height: 86px;', reactive: true});
        area.connect('button-press-event', () => { field.grab_key_focus(); return false; });
        field.style = 'padding: 0; border: none;';
        area.add_child(field);
        parent.add_child(area);
    } else parent.add_child(field);
    return field;
}

/** Whether this is "owner/name", as GitHub allows it. */
export const isRepo = name => /^[\w-]+\/(?!\.{1,2}$)[\w.-]+$/.test(name);

export function web(parent, title, url) {
    if (/^https?:\/\//i.test(url))
        button(parent, title, () => W.openUrl(url));
}

export class Page {
    constructor(view, item) {
        this.item = item;
        this.view = view;
        this.engine = view.engine;
        this.gen = this.engine.generation;
        this.account = this.engine.accountFor(item.account || 'github');
        this.root = '/repos/' + item.repo;
        this.requests = [];
        this.actor = W.vbox('cp-page', {x_expand: true, y_expand: true});
        const bar = W.box('cp-drawer-actions');
        button(bar, '‹ Back', () => view.back());
        bar.add_child(W.label(item.repo || 'New issue', 'cp-head-title'));
        bar.add_child(W.spacer());
        web(bar, 'Open in browser', item.url);
        this.actor.add_child(bar);
        this.status = line(this.actor, 'Loading…', 'cp-note');
        this.body = W.vbox('cp-page', {x_expand: true, y_align: Clutter.ActorAlign.START});
        this.scroll = W.scroll(this.body);
        this.actor.add_child(this.scroll);
        this.actor.connect('destroy', () => {
            this.dead = true;
            for (const req of this.requests) req?.abort();
            this.cleanup?.();
        });
    }

    current() {
        if (this.dead) return false;
        if (this.gen === this.engine.generation) return true;
        this.status.text = 'Account changed. Reopen to refresh before trying again.';
        this.busy = false;
        this.cancel?.();
        this.body.hide();
        return false;
    }

    call(path, options = {}) {
        if (!this.current()) throw new Error('Page expired');
        return new Promise((resolve, reject) => {
            const done = res => {
                if (!this.current()) return;
                if (res.ok) resolve(res.data);
                else {
                    const refused = [401, 403].includes(res.status) && options.method;
                    const message = refused ? "Your token can't write to this repository." :
                        res.message || 'GitHub request failed. Check your connection and permissions.';
                    reject(Object.assign(new Error(message), {status: res.status}));
                }
            };
            this.requests.push('list' in options
                ? GitHub.pages(this.account, path, options.list, done)
                : GitHub.detail(this.account, path, options, done));
        });
    }

    async start() {
        try {
            if (!this.account?.login) throw new Error('Sign in to GitHub and reopen this page.');
            await this.load();
            if (this.current() && this.status.text === 'Loading…') this.status.text = this.item.notice || '';
        } catch (e) {
            if (this.current()) this.status.text = e.message;
        }
    }

    async write(b, send) {
        if (this.busy || !this.current()) return;
        this.busy = true;
        b.reactive = b.can_focus = false;
        this.status.text = 'Sending…';
        try {
            await send();
        } catch (e) {
            if (this.current()) this.status.text = e.message;
        } finally {
            if (this.current()) {
                this.busy = false;
                b.reactive = b.can_focus = true;
            }
        }
    }

    reload(message) {
        this.view.openPage({...this.item, notice: message});
    }
}

export class IssuePage extends Page {
    load() {
        const card = W.card('New issue');
        this.body.add_child(card);
        const repo = entry(card, 'owner/repository');
        const title = entry(card, 'Title');
        const body = entry(card, 'Description', true);
        const labels = entry(card, 'Labels, separated by commas');
        button(card, 'Create issue', b => this.write(b, async () => {
            const name = repo.text.trim();
            if (!isRepo(name) || !title.text.trim())
                throw new Error('Enter owner/repository and a title.');
            const tags = labels.text.split(',').map(x => x.trim()).filter(Boolean);
            const issue = await this.call('/repos/' + name + '/issues', {method: 'POST',
                body: {title: title.text, body: body.text, ...(tags.length ? {labels: tags} : {})}});
            b.hide();
            this.status.text = 'Created issue #' + issue.number;
            web(card, 'Open issue', issue.html_url);
        }), 'cp-button-primary');
    }
}
