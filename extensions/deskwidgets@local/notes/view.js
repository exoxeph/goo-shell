import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import Pango from 'gi://Pango';
import {VERTICAL} from '../box.js';
import {timeout, fileAt} from './store.js';
import {inked, dots} from './paint.js';
import {listNotes, newNote, summary, lines as inkLines} from './library.js';
import {search} from './search.js';
import {add, box, label, button, link, wrap, scroll, editor, paper, conflict, mask, spacer} from '../dashboard/ui.js';

export class Notes {
    actor = box(true, 'db-panel', {reactive: true});
    path = null;
    constructor(host) {
        this.host = host;
        this.select(null);
    }
    /** A note's path, or null for the wall of all notes. */
    select(path) {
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
                this.preview = false;
                this.select(newNote());
                this.entry?.grab_key_focus();
            }, 'db-button db-active')));
        if (this.host.hidden) {
            add(this.actor, mask(), mask(), mask());
            return;
        }
        const columns = box(false, 'db-row');
        const stacks = [box(true, 'db-row', {x_expand: true}), box(true, 'db-row', {x_expand: true})];
        add(columns, ...stacks);
        const found = listNotes(this.host.root);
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
        this.cancel();
        this.actor.destroy_all_children();
        this.entry = null;
        const {doc, path} = this;
        if (!path)
            return this.wall();
        let note = null;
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
        add(this.actor, add(box(), button('‹ Notes', () => this.select(null)), spacer(),
            button('Aa', () => {
                this.mono = !this.mono;
                this.render();
            }), button(this.preview ? 'Edit' : 'Preview', () => {
                this.preview = !this.preview;
                this.render();
            }), bin));
        if (this.host.hidden) {
            add(this.actor, mask(), mask(), mask());
            return;
        }
        this.warning = doc.conflict || doc.error;
        if (this.warning)
            add(this.actor, conflict(doc));
        if (!this.preview) {
            add(this.actor, dots(() => note));
            const entry = this.entry = editor('', 'Write a note…', this.mono);
            note = inked(entry, doc, {origin: this.changed});
            add(this.actor, paper(entry));
            return;
        }
        const content = box(true);
        add(this.actor, scroll(content));
        const source = doc.text.split('\n');
        inkLines(doc.text).forEach(({plain, markup}, i) => {
            const line = source[i];
            const title = /^#+\s+/.test(line);
            const row = wrap('', title ? 'db-title' : 'db-prose');
            row.clutter_text.set_markup(markup.replace(/`([^`]+)`/g, '<tt>$1</tt>'));
            if (/^\s*[-*] \[[ xX]\]/.test(line)) {
                const tick = new St.Button({style_class: 'db-button', can_focus: true, child: row,
                    accessible_name: 'Tick ' + plain});
                tick.connect('clicked', () => {
                    source[i] = line.replace(/\[(.)\]/, (_, mark) => mark === ' ' ? '[x]' : '[ ]');
                    doc.edit(source.join('\n'), 600, this.changed);
                    this.render();
                });
                add(content, tick);
                return;
            }
            add(content, row);
            for (const url of plain.match(/https?:\/\/[^\s)]+/g) ?? [])
                add(content, link('↗ ' + url, url));
        });
    }
    find() {
        if (this.host.hidden)
            return;
        this.cancel();
        this.actor.destroy_all_children();
        this.entry = null;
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
