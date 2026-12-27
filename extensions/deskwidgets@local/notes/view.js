import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import Pango from 'gi://Pango';
import {VERTICAL} from '../box.js';
import {timeout, fileAt} from './store.js';
import {Sheet} from './editor.js';
import {dots} from './paint.js';
import {listNotes, newNote, summary} from './library.js';
import {search} from './search.js';
import {add, box, label, button, wrap, scroll, conflict, mask, spacer} from '../dashboard/ui.js';

export class Notes {
    actor = box(true, 'db-panel', {reactive: true});
    path = null;
    stacks = null;      // the two columns of the wall, while that is what shows
    constructor(host, screen) {
        this.host = host;
        this.screen = screen;
        this.select(null);
    }
    /** A note's path, or null for the wall of all notes. */
    select(path) {
        this.screen.wet?.pane();
        this.stop();
        this.path = path;
        this.doc = path ? this.host.document(path) : null;
        if (this.doc) {
            this.changed = reload => {
                if (reload || this.doc.conflict || this.doc.error || this.warning)
                    this.render();
            };
            this.unwatch = this.doc.watch(this.changed);
        }
        this.render();
    }
    stop() {
        this.unwatch?.();
        this.unwatch = null;
        this.cancel();
    }
    cancel() {
        this.job?.cancel();
        if (this.timer)
            GLib.Source.remove(this.timer);
        this.timer = 0;
    }
    wall() {
        add(this.actor, add(box(), label('NOTES', 'db-heading'), spacer(), button('Find', () => this.find()),
            button('+ New note', () => {
                this.select(newNote());
                this.entry?.grab_key_focus();
            }, 'db-button db-active')));
        if (this.host.hidden) {
            add(this.actor, mask(), mask(), mask());
            return;
        }
        const columns = box(false, 'db-row');
        const stacks = this.stacks = [box(true, 'db-row', {x_expand: true}), box(true, 'db-row', {x_expand: true})];
        add(columns, ...stacks);
        const found = listNotes(this.host.root);
        if (!found.length)
            this.stacks = null;
        found.forEach(({path}, i) => {
            const {title, body} = summary(this.host.root, path, 4);
            const card = new St.Button({style_class: 'db-tile db-note', can_focus: true, x_expand: true,
                accessible_name: 'Open ' + path});
            const content = new St.BoxLayout({...VERTICAL, x_expand: true});
            for (const [markup, style] of [[title, 'db-title'], [body, 'db-prose']]) {
                if (!markup)
                    continue;
                const text = wrap('', style);
                text.clutter_text.set_markup(markup);
                text.clutter_text.ellipsize = Pango.EllipsizeMode.END;
                content.add_child(text);
            }
            card.set_child(content);
            card.connect('clicked', () => this.select(path));
            stacks[i % 2].add_child(card);
        });
        add(this.actor, found.length ? scroll(columns) : label('No notes yet'));
    }
    render() {
        this.screen.wet?.pane();
        this.cancel();
        this.actor.destroy_all_children();
        this.stacks = this.sheet = this.entry = null;
        const {doc, path} = this;
        if (!path)
            return this.wall();
        const bin = button('Delete', () => {
            if (!this.binning) {
                this.binning = true;
                bin.label = 'Delete?';
                return;
            }
            this.binning = false;
            this.stop();
            const file = fileAt(this.host.root, path);
            if (file.query_exists(null))
                file.trash(null);
            doc.load();
            this.select(null);
        });
        this.binning = false;
        this.mode = button('Edit all', () => this.sheet.toggle());
        this.mode.visible = !this.host.hidden;
        add(this.actor, add(box(), button('‹ Notes', () => this.select(null)), spacer(),
            button('Aa', () => {
                this.mono = !this.mono;
                this.render();
            }), this.mode, bin));
        if (this.host.hidden) {
            add(this.actor, mask(), mask(), mask());
            return;
        }
        this.warning = doc.conflict || doc.error;
        if (this.warning)
            add(this.actor, conflict(doc));
        add(this.actor, dots(() => this.sheet));
        this.sheet = new Sheet(this);
    }
    find() {
        if (this.host.hidden)
            return;
        this.screen.wet?.pane();
        this.cancel();
        this.actor.destroy_all_children();
        this.stacks = this.sheet = this.entry = null;
        const entry = new St.Entry({hint_text: 'Search notes…', x_expand: true, can_focus: true});
        const results = box(true);
        add(this.actor, add(box(), entry, button('Back', () => this.render())), scroll(results));
        entry.clutter_text.connect('text-changed', () => {
            this.cancel();
            results.destroy_all_children();
            const job = this.job = new Gio.Cancellable();
            this.timer = timeout(180, () => {
                this.timer = 0;
                search(this.host.root, entry.get_text(), job, path =>
                    add(results, button(path, () => this.select(path)))).catch(e => {
                    if (!job.is_cancelled())
                        add(results, label(e.message));
                });
            });
        });
        entry.grab_key_focus();
    }
}
