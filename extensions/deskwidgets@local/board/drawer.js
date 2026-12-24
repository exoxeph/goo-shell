import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {cardLink} from './github.js';
import {parse, cards, ensure, serialize} from './model.js';
import {identity, detailLines, detailsText} from '../agents/model.js';
import St from 'gi://St';
import Gio from 'gi://Gio';
import {Signals} from '../signals.js';
import {activityFile} from '../notes/store.js';
import {describe, addComment, dueLabel, dueState} from '../agents/model.js';
import {detailsSheet} from './details.js';
import {prose} from '../notes/prose.js';
import {dueControls} from './due.js';
import {add, box, button, label, wrap, spacer} from '../dashboard/ui.js';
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
        this.mode = button('Edit all', () => this.sheet.toggle());
        add(actor, add(box(), label(draft.column.name, 'db-chip'), this.mode, spacer(),
            button('Cancel', cancel), button('Save', () => {
                const known = draft.column.items.includes(draft.card);
                if (accept() && known && !view.doc.dirty) view.details(draft.card);
            }, 'db-button db-active'), close), address.list, input);
        this.sheet = detailsSheet(this, lines => {
            draft.details = lines;
            this.form.stage();
        });
        this.sheet.note.onOpen = () => address.list.hide();
        input.clutter_text.connect('key-focus-in', address.update);
        add(actor, dueControls(input));
        screen.notes.actor.hide();
        add(screen.body, actor);
        input.grab_key_focus();
    }

    // × and Esc keep what was typed; only Cancel throws it away.
    leave() {
        const {view, draft} = this;
        if ((draft.value !== draft.start || draft.details !== draft.card.details) && this.form.accept(true))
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
        this.mode = button('Edit all', () => this.sheet.toggle());
        add(actor, add(header, spacer(), this.mode, button('Edit', () => view.edit(col, card)), close));
        const content = box(true, 'db-drawer-content');
        add(actor, wrap(prose(data.title).plain, 'db-drawer-title'));
        if (data.due) {
            const due = {date: data.due, time: data.time};
            const late = data.status.toLowerCase() !== 'x' && col.name !== 'Done' && dueState(due) === 'overdue';
            add(actor, add(box(), label('◷ Due ' + dueLabel(due), 'db-chip' + (late ? ' db-over' : ''))));
        }
        const code = Main.extensionManager.lookup('codepulse@local')?.stateObj;
        if (code?.githubCard) {
            const {doc, name} = view;
            const root = host.root;
            const ready = () => !this.closed && !host.hidden && doc.flush() && doc.check() && !this.closed;
            const panel = box(true);
            add(actor, panel);
            code.githubCard(panel, {title: data.title, details: data.details}, cardLink(data.details), {
                ready() {
                    if (!ready()) return false;
                    if (!identity(card)) view.write(0);
                    return !doc.dirty && !!identity(card);
                },
                done: col.name === 'Done' ? null : () => {
                    if (!ready()) return;
                    if (!view.column('Done')) view.columns.push(ensure(view.model, 'Done'));
                    view.move(card.id, 'Done');
                },
                save(url) {
                    if (host.root !== root) throw Error('Folder changed');
                    const current = host.document('boards/' + name + '.md');
                    if (current.dirty || !current.check()) throw Error('Board changed');
                    const model = parse(current.text);
                    const target = model.columns.flatMap(cards).find(c => identity(c) === identity(card));
                    if (!target) throw Error('Card moved');
                    target.details = detailLines(target.details, [detailsText(target.details), url].filter(Boolean).join('\n\n'));
                    if (!current.edit(serialize(model), 0)) throw Error('Save failed');
                    current.emit(true);
                },
            });
        }
        add(actor, label('DETAILS', 'db-heading'));
        add(content, label('COMMENTS', 'db-heading'));
        this.thread = box(true);
        for (const c of data.comments) {
            add(this.thread, add(box(true, 'db-tile'), wrap(c.author + ' · ' + c.time, 'db-label'),
                wrap(c.text, 'db-prose')));
        }
        if (!data.comments.length) add(this.thread, label('No comments yet'));
        this.log = wrap('No activity yet', 'db-log');
        add(content, this.thread, label('ACTIVITY', 'db-heading'), this.log);
        this.sheet = detailsSheet(this, lines => {
            card.details = lines;
            view.write(600);
            this.pending = true;
        }, content);
        if (data.id) this.watch(data.id);
        const input = this.input = new St.Entry({text: draft, hint_text: 'Add a comment…',
            can_focus: true, x_expand: true, style_class: 'db-editor'});
        const post = button('Comment', () => {
            const text = input.get_text().trim();
            if (this.pending) view.doc.flush();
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
        if (this.pending) {
            this.view.doc.flush();
            this.view.render();
        }
        this.signals.clear();
        this.monitor?.cancel();
        this.actor.destroy();
        this.view.screen.notes.actor.visible = !this.view.screen.index;
    }
}
