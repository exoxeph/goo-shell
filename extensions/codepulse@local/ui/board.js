// SPDX-License-Identifier: MIT
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {ExtensionState} from 'resource:///org/gnome/shell/misc/extensionUtils.js';
import * as GitHub from '../lib/github.js';
import * as W from './widgets.js';
import {button, entry, line, web} from './page.js';

export function widgets() {
    const ext = Main.extensionManager.lookup('deskwidgets@local');
    return ext?.state === (ExtensionState.ACTIVE ?? ExtensionState.ENABLED) && ext?.stateObj?.dashboard ? ext : null;
}

const overviewGone = () => new Promise(done => {
    if (!Main.overview.visible) return done();
    const id = Main.overview.connect('hidden', () => {
        Main.overview.disconnect(id);
        done();
    });
    Main.overview.hide();
});

export function boardButton(parent, view, item) {
    if (!widgets()) return;
    button(parent, 'Add to board', async b => {
        const ext = widgets();
        if (!ext || !b.reactive) return;
        b.reactive = false;
        let gone = false;
        const id = b.connect('destroy', () => { gone = true; });
        try {
            const {addGithub} = await import(ext.dir.get_uri() + '/board/import.js');
            if (widgets() !== ext || !view.actor.mapped) return;
            view.ctx.close();
            await overviewGone(); // the dashboard does not open over it
            if (widgets() !== ext) return;
            addGithub(ext.stateObj.dashboard, item);
        } catch (e) {
            Main.notifyError('Add to board', e.message);
        } finally {
            if (!gone) {
                b.reactive = true;
                b.disconnect(id);
            }
        }
    });
}

// The drawer supplies only the visible title and details. The token and
// write callback stay in codepulse, attached to the confirmation button.
export function cardControls(engine, parent, data, link, actions) {
    const acct = engine.accountFor('github');
    if (!acct?.login) return;
    const gen = engine.generation;
    let closed = false;
    parent.connect('destroy', () => { closed = true; });
    const current = () => !closed && gen === engine.generation;
    if (link) {
        const row = W.box('cp-drawer-actions');
        parent.add_child(row);
        web(row, 'GitHub ↗', link.url);
        const state = line(row, 'Checking…');
        GitHub.detail(acct, link.path, {}, res => {
            if (!current()) return;
            const value = res.ok && res.data;
            const status = value?.merged ? 'merged' : value?.state || value?.conclusion || value?.status;
            state.text = status || 'Unavailable';
            if (actions.done && ['closed', 'merged'].includes(status))
                button(row, 'Move to Done', () => { if (current()) actions.done(); });
        });
        return;
    }

    button(parent, 'Make an issue', start => {
        if (!current()) return;
        start.hide();
        const form = W.vbox('cp-page');
        parent.add_child(form);
        const repo = entry(form, 'owner/repository');
        const title = entry(form, 'Title', false, data.title);
        const paper = W.vbox();
        const viewport = W.scroll(paper);
        viewport.style = 'height: 150px;';
        form.add_child(viewport);
        const body = entry(paper, 'Body', true, data.details);
        const status = line(form, 'Check repository visibility before publishing.');
        const row = W.box('cp-drawer-actions');
        form.add_child(row);
        let checked, pending = false;
        const check = button(row, 'Check repository', () => {
            const name = repo.text.trim();
            if (!current() || pending) return;
            if (!/^[\w-]+\/(?!\.{1,2}$)[\w.-]+$/.test(name)) {
                status.text = 'Enter owner/repository';
                return;
            }
            check.reactive = false;
            GitHub.detail(acct, '/repos/' + name, {}, res => {
                if (!current() || !form.visible) return;
                check.reactive = true;
                if (repo.text.trim() !== name) return;
                if (!res.ok || typeof res.data?.private !== 'boolean' ||
                    res.data.full_name?.toLowerCase() !== name.toLowerCase()) {
                    status.text = 'Could not verify repository visibility';
                    return;
                }
                checked = name;
                status.text = name + ' · ' + (res.data.private ? 'Private' : 'Public') + ' · Review the title and body above';
                check.hide();
                confirm.show();
            });
        });
        const confirm = button(row, 'Confirm issue', () => {
            if (!current() || pending || !checked || repo.text.trim() !== checked || !title.text.trim()) return;
            if (!actions.ready()) {
                if (!closed) status.text = 'Save the board before publishing.';
                return;
            }
            const payload = {title: title.text, body: body.text};
            pending = true;
            confirm.reactive = cancel.reactive = false;
            for (const field of [repo, title, body]) field.clutter_text.editable = false;
            status.text = 'Creating issue…';
            GitHub.detail(acct, '/repos/' + checked + '/issues', {method: 'POST', body: payload}, res => {
                if (gen !== engine.generation) {
                    if (!closed) status.text = 'Account changed. Check GitHub and reopen the card.';
                    return;
                }
                if (res.ok && res.data?.html_url) {
                    const url = res.data.html_url;
                    try { actions.save(url); }
                    catch { Main.notifyError('Issue created but card changed', url); }
                    if (!closed) {
                        row.hide();
                        status.text = 'Created ' + url;
                    }
                    return;
                }
                if (closed) return;
                status.text = [401, 403].includes(res.status) ? "Your token can't write issues here." :
                    res.message || 'Could not confirm creation. Check GitHub before retrying.';
                pending = false;
                confirm.reactive = cancel.reactive = true;
                for (const field of [repo, title, body]) field.clutter_text.editable = true;
                reset();
            });
        }, 'cp-button-primary');
        confirm.hide();
        function reset() {
            checked = null;
            confirm.hide();
            check.show();
        }
        repo.clutter_text.connect('text-changed', () => {
            reset();
            status.text = 'Check repository visibility before publishing.';
        });
        const cancel = button(row, 'Cancel', () => {
            if (pending) return;
            form.hide();
            start.show();
        });
        repo.grab_key_focus();
    });
}
