// SPDX-License-Identifier: MIT
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {excerpt, failed, failedFirst, screenPrivacy} from '../lib/details.mjs';
import {boardButton} from './board.js';
import {Page, button, line} from './page.js';
import {ink} from '../tone.js';
import * as W from './widgets.js';

// Shell versions expose different indicators. Absence of evidence is unknown.
function sharing() {
    try {
        const area = Main.panel.statusArea;
        const handles = area.screenSharing?._handles;
        const recording = area.quickSettings?._remoteAccess?._handles ?? area.screenRecording?._handles;
        const recorder = Main.screenshotUI?.screencast_in_progress ??
            Main.screenshotUI?.screencastInProgress ?? Main.screenshotUI?._screencastInProgress;
        return screenPrivacy(handles, recording, recorder);
    } catch {}
    return null;
}

export class RunPage extends Page {
    async load() {
        const path = this.root + '/actions/runs/' + this.item.runId;
        const jobs = failedFirst(await this.call(path + '/jobs', {list: 'jobs'}));
        this.privacy = sharing;
        const update = () => this.update();
        for (const indicator of [Main.panel.statusArea.screenSharing, Main.panel.statusArea.screenRecording])
            indicator?.connectObject?.('notify::visible', update, this.actor);
        if (Main.screenshotUI && 'screencast_in_progress' in Main.screenshotUI)
            Main.screenshotUI.connectObject?.('notify::screencast-in-progress', update, this.actor);
        this.timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 200, () => {
            this.update();
            return GLib.SOURCE_CONTINUE;
        });
        line(this.body, this.item.title, 'cp-head-title');
        const job = jobs.find(failed);
        const step = failedFirst(job?.steps || []).find(failed);
        boardButton(this.body, this.view, {title: this.item.title, url: this.item.url,
            body: [job?.name, step?.name].filter(Boolean).join(' · ')});
        if (job)
            button(this.body, 'Re-run failed jobs', b => this.write(b, async () => {
                await this.call(path + '/rerun-failed-jobs', {method: 'POST'});
                b.hide();
                this.status.text = 'Re-run requested';
            }), 'cp-button-warn');
        if (!jobs.length)
            line(this.body, 'GitHub ran no jobs for this. The workflow file may have a mistake: open it in the browser to see.', 'cp-note');
        for (const job of jobs) {
            const card = W.card(job.name, job.conclusion || job.status);
            this.body.add_child(card);
            for (const step of failedFirst(job.steps || []))
                line(card, step.name + ' · ' + (step.conclusion || step.status), failed(step) ? 'cp-text-red' : '');
            const panel = W.vbox('cp-page');
            const actions = W.box('cp-drawer-actions');
            card.add_child(actions);
            button(actions, 'Show log', async b => {
                if (!b.reactive) return;
                this.show?.show();
                this.copy?.destroy();
                this.copy = null;
                this.show = b;
                this.actions = actions;
                this.panel?.destroy_all_children();
                this.panel = panel;
                this.log = null;
                this.reveal = false;
                this.update();
                b.reactive = b.can_focus = false;
                try {
                    const raw = await this.call(this.root + '/actions/jobs/' + job.id + '/logs', {text: true});
                    if (panel === this.panel) this.log = raw ? excerpt(raw) : '';
                } catch {
                    if (panel === this.panel) this.log = '';
                }
                if (this.current()) {
                    b.reactive = b.can_focus = true;
                    this.update();
                }
            });
            card.add_child(panel);
        }
    }

    update() {
        if (this.dead || !this.panel) return;
        const state = this.privacy();
        if (state === true) this.reveal = false;
        const mode = state === true ? 'hidden' : state === null && !this.reveal ? 'unknown' :
            this.log === null ? 'loading' : this.log ? 'shown' : 'expired';
        if (mode === this.mode && this.panel.get_n_children()) return;
        this.mode = mode;
        W.clearChildren(this.panel);
        this.copy?.destroy();
        this.copy = null;
        this.show.visible = !this.log;
        if (mode === 'shown') {
            this.copy = button(this.actions, 'Copy', () => {
                const privacy = this.privacy();
                if (privacy === false || privacy === null && this.reveal)
                    St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, this.log);
            });
            const markup = this.log.split('\n').map(row => {
                const safe = GLib.markup_escape_text(row, -1);
                return row.includes('##[error]') ? `<span foreground="${ink('#f87171')}">${safe}</span>` : safe;
            });
            line(this.panel, '', 'cp-mono').clutter_text.set_markup('\u200b' + markup.join('\n'));
            this.scrollToLog();
        } else if (mode === 'unknown') {
            button(this.panel, 'Cannot verify screen privacy · Reveal log', () => {
                this.reveal = true;
                this.update();
            });
        } else {
            line(this.panel, {hidden: 'Log hidden while sharing or recording', loading: 'Loading log…',
                expired: 'Log expired, unavailable or not ready yet'}[mode]);
        }
    }

    scrollToLog() {
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 60, () => {
            if (!this.dead && this.mode === 'shown') {
                const adj = this.scroll.get_vadjustment?.() ?? this.scroll.vadjustment;
                adj.value = Math.max(0, this.actions.get_parent().y + this.actions.y - 12);
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    cleanup() {
        if (this.timer) GLib.Source.remove(this.timer);
        this.log = null;
    }
}
