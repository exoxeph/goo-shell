import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import {today, timeout} from './store.js';
import {search} from './search.js';
import {add, box, label, button, link, wrap, scroll, editor, conflict, mask, spacer} from '../dashboard/ui.js';

const colors = ['#a693ff', '#ff8fa4', '#ffb76c', '#f5dc75', '#77dfae', '#62d4e3', '#80abff'];

export class Notes {
    actor = box(true, 'db-panel', {reactive: true});
    constructor(host) {
        this.host = host;
        this.select('dots/1.md');
    }
    select(path) {
        this.stop();
        this.path = path;
        this.doc = this.host.document(path);
        this.changed = reload => {
            if (reload || this.doc.conflict || this.doc.error || this.warning)
                this.render();
        };
        this.unwatch = this.doc.watch(this.changed);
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
    render() {
        this.cancel();
        this.actor.destroy_all_children();
        this.entry = null;
        const {doc, path} = this;
        const tabs = box(false, 'db-tabs');
        colors.forEach((color, i) => {
            const file = 'dots/' + (i + 1) + '.md';
            const dot = button('●', () => this.select(file), 'db-dot');
            dot.accessible_name = 'Scratchpad ' + (i + 1);
            dot.style = 'color: ' + color + (path === file ? '; background-color: #38383f;' : ';');
            add(tabs, dot);
        });
        for (const [name, file] of [['Today', 'daily/' + today() + '.md'], ['Inbox', 'inbox.md']])
            add(tabs, button(name, () => this.select(file), path === file ? 'db-button db-active' : 'db-button'));
        add(this.actor, add(box(), label('NOTES', 'db-heading'), spacer(),
            button('Find', () => this.find()), button('Aa', () => {
                this.mono = !this.mono;
                this.render();
            }), button(this.preview ? 'Edit' : 'Preview', () => {
                this.preview = !this.preview;
                this.render();
            })), tabs);
        if (this.host.hidden) {
            add(this.actor, mask(), mask(), mask());
            return;
        }
        this.warning = doc.conflict || doc.error;
        if (this.warning)
            add(this.actor, conflict(doc));
        const content = box(true);
        const viewport = scroll(content);
        add(this.actor, viewport);
        if (!this.preview) {
            const entry = this.entry = editor(doc.text, 'Write a note…', this.mono);
            // Let the viewport fill the panel. The entry takes only its
            // wrapped text height so St cannot centre it in the empty space.
            viewport.style_class = 'db-paper';
            entry.y_align = Clutter.ActorAlign.START;
            entry.y_expand = false;
            entry.clutter_text.y_align = Clutter.ActorAlign.START;
            if (entry.hint_actor)
                entry.hint_actor.y_align = Clutter.ActorAlign.START;
            content.reactive = true;
            content.connect('button-press-event', () => {
                entry.grab_key_focus();
                return true;
            });
            entry.clutter_text.connect('cursor-changed', text => {
                if (!text.has_key_focus() || !text.has_allocation())
                    return;
                const rect = text.get_cursor_rect();
                const top = entry.y + text.y + rect.origin.y;
                viewport.get_vadjustment().clamp_page(top, top + rect.size.height);
            });
            entry.clutter_text.connect('text-changed', () => doc.edit(entry.get_text(), 600, this.changed));
            add(content, entry);
            return;
        }
        const lines = doc.text.split('\n');
        lines.forEach((line, i) => {
            if (/^- \[[ xX]\]/.test(line)) {
                add(content, button((line[3] === ' ' ? '☐ ' : '☑ ') + line.slice(6), () => {
                    lines[i] = line.replace(/\[.\]/, line[3] === ' ' ? '[x]' : '[ ]');
                    doc.edit(lines.join('\n'), 600, this.changed);
                    this.render();
                }));
                return;
            }
            const title = /^#+\s+/.test(line);
            const row = wrap('', title ? 'db-title' : 'db-prose');
            row.clutter_text.set_markup(GLib.markup_escape_text(line.replace(/^#+\s+/, ''), -1)
                .replace(/`([^`]+)`/g, '<tt>$1</tt>'));
            add(content, row);
            for (const url of line.match(/https?:\/\/[^\s)]+/g) ?? [])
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
