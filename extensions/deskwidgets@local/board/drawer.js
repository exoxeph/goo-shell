import St from 'gi://St';
import Gio from 'gi://Gio';
import {Signals} from '../signals.js';
import {activityFile} from '../notes/store.js';
import {describe, addComment, dueLabel, dueState} from '../agents/model.js';
import {dueControls} from './due.js';
import {add, box, button, label, wrap, scroll, paper, spacer} from '../dashboard/ui.js';
import {badge} from './actions.js';
import {recent} from './activity.js';

// Writing or editing a card, on the notes side: a column is too narrow for a long one.
export class Editor {
    constructor(view, draft) {
        this.view = view;
        this.draft = draft;
        this.card = draft.card;
        const {screen} = view;
        const {input, address, accept, cancel} = this.form = view.compose(draft);
        this.address = address;
        const actor = this.actor = box(true, 'db-panel db-drawer', {
            name: 'dashboard-card-editor', reactive: true, width: screen.notes.actor.width, x_expand: false,
        });
        const close = button('×', () => this.leave());
        close.accessible_name = 'Save and close card';
        add(actor, add(box(), label(draft.column.name, 'db-chip'), label('Shift + Enter   New line'), spacer(),
            button('Cancel', cancel), button('Save', () => {
                const known = draft.column.items.includes(draft.card);
                if (accept() && known && !view.doc.dirty) view.details(draft.card);
            }, 'db-button db-active'), close), address.list, paper(input), dueControls(input));
        screen.notes.actor.hide();
        add(screen.body, actor);
        input.grab_key_focus();
    }

    // × and Esc keep what was typed; only Cancel throws it away.
    leave() {
        const {view, draft} = this;
        if (draft.value !== draft.start && this.form.accept(true))
            return;
        view.editing = null;
        view.closeDetails(false);
        if (view.doc.dirty) view.doc.load();
        view.focus();
    }

    destroy() {
        this.actor.destroy();
        this.view.screen.notes.actor.visible = !this.view.screen.index;
    }
}

export class Drawer {
    signals = new Signals();
    constructor(view, card, draft = '') {
        this.view = view;
        this.card = card;
        const {screen, host} = view;
        const col = view.find(card.id);
        const data = describe(card, col.name, host.testTime ?? Date.now());
        const actor = this.actor = box(true, 'db-panel db-drawer', {
            name: 'dashboard-card-details', reactive: true, width: screen.notes.actor.width, x_expand: false,
        });
        const close = button('×', () => view.closeDetails());
        close.accessible_name = 'Close card details';
        const header = add(box(), label(col.name, 'db-chip'));
        const person = data.working?.agent || data.assignee;
        if (person) add(header, badge(person, data.working?.stale), label(person));
        add(actor, add(header, spacer(), button('Edit', () => view.edit(col, card)), close));
        const content = box(true, 'db-drawer-content');
        add(actor, scroll(content));
        add(content, wrap(data.title, 'db-drawer-title'));
        if (data.due) {
            const due = {date: data.due, time: data.time};
            const late = data.status.toLowerCase() !== 'x' && col.name !== 'Done' && dueState(due) === 'overdue';
            add(content, add(box(), label('◷ Due ' + dueLabel(due), 'db-chip' + (late ? ' db-over' : ''))));
        }
        add(content, label('DETAILS', 'db-heading'),
            wrap(data.details || 'No details yet', 'db-prose'), label('COMMENTS', 'db-heading'));
        this.thread = box(true);
        for (const c of data.comments) {
            add(this.thread, add(box(true, 'db-tile'), wrap(c.author + ' · ' + c.time, 'db-label'),
                wrap(c.text, 'db-prose')));
        }
        if (!data.comments.length) add(this.thread, label('No comments yet'));
        this.log = wrap('No activity yet', 'db-log');
        add(content, this.thread, label('ACTIVITY', 'db-heading'), this.log);
        if (data.id) this.watch(data.id);
        const input = this.input = new St.Entry({text: draft, hint_text: 'Add a comment…',
            can_focus: true, x_expand: true, style_class: 'db-editor'});
        const post = button('Comment', () => {
            const text = input.get_text().trim();
            if (!text || host.hidden || view.doc.dirty || !view.doc.check()) return;
            addComment(card, 'Me', text);
            view.save();
            if (!view.doc.dirty) view.details(card);
        }, 'db-button db-active');
        input.clutter_text.connect('activate', () => post.emit('clicked', 1));
        add(actor, add(box(), input, post));
        screen.notes.actor.hide();
        add(screen.body, actor);
        close.grab_key_focus();
    }

    watch(id) {
        const {host, name} = this.view;
        const refresh = async () => {
            const token = this.request = {};
            const events = await recent(host.root, name).catch(() => []);
            if (this.closed || host.hidden || token !== this.request) return;
            this.log.text = events.filter(e => e.ids.includes(id)).slice(-40).reverse()
                .map(e => new Date(e.time).toLocaleString() + '   ' + e.author + ' · ' + e.action)
                .join('\n') || 'No activity yet';
        };
        try {
            this.monitor = activityFile(host.root, name, true).monitor_file(Gio.FileMonitorFlags.NONE, null);
            this.signals.on(this.monitor, 'changed', () => { refresh(); });
        } catch { /* Some filesystems do not support monitoring. */ }
        refresh();
    }
    destroy() {
        this.closed = true;
        this.signals.clear();
        this.monitor?.cancel();
        this.actor.destroy();
        this.view.screen.notes.actor.visible = !this.view.screen.index;
    }
}
