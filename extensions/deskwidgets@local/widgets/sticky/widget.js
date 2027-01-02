// SPDX-License-Identifier: GPL-3.0-or-later
// A note on the desktop. It opens for reading: tick boxes, see dates. Click a line to type there.
import {onKey} from '../../keys.js';
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import Pango from 'gi://Pango';
import {starter, row, text, action} from '../../host/starter.js';
import {scroll} from '../../dashboard/ui.js';
import {ink} from '../../dashboard/tone.js';
import {VERTICAL} from '../../box.js';
import {dueOf, dueState, dueLabel, dueTokens} from '../../agents/model.js';
import {inked, dots, penColor} from '../../notes/paint.js';
import {listNotes, newNote, lines, previewLines} from '../../notes/library.js';
import {parse} from '../../notes/ink.js';
import {fileAt} from '../../notes/store.js';

const item = /^(\s*[-*] )\[[ xX]\] /;
// a new note is remounted before it can be typed in: remember to focus it
let typeInto = null;

const dated = (due, extra = '') => ({value: '◷ ' + dueLabel(due) + extra,
    style: 'dw-task-meta' + (dueState(due) === 'overdue' ? ' dw-late' : '')});

function markupLabel(parent, markup, style, wrap = false) {
    const label = text(parent, '', style);
    label.x_expand = true;
    label.clutter_text.set_markup(markup);
    if (wrap) {
        label.clutter_text.line_wrap = true;
        label.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
        label.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
    } else {
        label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
    }
    return label;
}

export function create(context) {
    return starter(context, ctx => {
        const {settings, save, dashboard, header, small, large, preview, empty, after, end, watch, guard, face, kit} = ctx;
        // in a look what counts has the wallpaper's colour
        const main = face ? `color: ${kit.colors.onAccent}; background-color: ${kit.colors.accent}; border-color: ${kit.colors.accent};` : null;
        // the note is its own heading: every pixel goes to what is written
        header?.hide();
        const name = settings.note.trim();
        if (name && (name.startsWith('boards/') || !name.endsWith('.md'))) {
            header?.show();
            return empty('Choose a Markdown note outside boards.');
        }
        const body = face?.(ctx) ?? ctx.body;
        const bar = row(body, false, 'dw-bar');
        const list = new St.BoxLayout({...VERTICAL, style_class: 'dw-list dw-page', x_expand: true});
        const view = scroll(list);
        view.style_class = 'dw-scroll vfade';
        if (!face)
            view.style = 'height: ' + (large ? 292 : 112) + 'px;';
        body.add_child(view);
        const button = (parent, title, icon, run) => {
            const made = action(parent, title, run, icon);
            made.reactive = !preview;
            made.add_style_class_name('dw-tool');
            made.child.icon_size = 16;
            return made;
        };
        const start = () => {
            typeInto = newNote();
            save({note: typeInto});
        };

        if (!name) {
            const found = listNotes(dashboard.root, 30);
            const count = face ? kit.text(bar, kit.skin === 'terminal' ? '' : 'Notes', {size: 16, weight: 600, style: 'padding: 0 6px;'})
                : text(bar, found.length ? 'NOTES  ' + found.length : 'NOTES', 'dw-group');
            count.x_expand = true;
            const add = button(bar, 'New note', 'list-add-symbolic', start);
            add.add_style_class_name('dw-new');
            add.style = main;
            if (!found.length) {
                const first = action(list, 'Write your first note', start);
                first.reactive = !preview;
            }
            for (const {path} of found) {
                let all = [];
                try {
                    const [, data] = fileAt(dashboard.root, path).load_contents(null);
                    all = previewLines(data);
                } catch { continue; }
                const card = new St.Button({style_class: 'dw-note-card', can_focus: !preview, x_expand: true,
                    accessible_name: 'Open ' + path, style: face ? `background-color: ${kit.colors.up};` : null});
                const content = new St.BoxLayout({...VERTICAL, x_expand: true});
                const clean = l => l.markup.replace(dueTokens, '').trim();
                markupLabel(content, all[0] ? clean(all[0]) : 'Empty note', 'dw-task-title');
                const due = all.map(l => dueOf(l.plain)).find(Boolean);
                if (due) {
                    const {value, style} = dated(due);
                    text(content, value, style);
                }
                for (const line of all.slice(1, small ? 1 : large ? 4 : 2))
                    markupLabel(content, clean(line), 'dw-task-meta');
                card.set_child(content);
                card.connect('clicked', () => save({note: path}));
                card.reactive = !preview;
                list.add_child(card);
            }
            return;
        }

        let doc;
        try { doc = dashboard.document(name); } catch { return empty('Cannot open this note.'); }
        let note = null, editing = false, picking = false;
        const read = new St.BoxLayout({...VERTICAL, style_class: 'dw-read', x_expand: true});
        const entry = new St.Entry({style_class: 'dw-note', can_focus: !preview, hint_text: 'Write a note…', x_expand: true});
        const field = entry.clutter_text;
        field.set_single_line_mode(false);
        field.set_line_wrap(true);
        field.set_line_wrap_mode(Pango.WrapMode.WORD_CHAR);
        field.editable = !preview;
        list.add_child(read);
        list.add_child(entry);

        function edit(position = -1) {
            if (preview)
                return;
            editing = true;
            show();
            field.grab_key_focus();
            field.set_cursor_position(position);
            field.set_selection_bound(position);
        }
        function finish() {
            if (!editing)
                return;
            editing = false;
            if (field.has_key_focus())
                global.stage.set_key_focus(null);
            show();
        }
        function addItem() {
            const now = entry.get_text();
            entry.set_text(now + (now && !now.endsWith('\n') ? '\n' : '') + '- [ ] ');
            edit();
        }

        function drawBar() {
            bar.destroy_all_children();
            if (picking) {
                const pens = dots(() => note, () => {
                    picking = false;
                    drawBar();
                });
                pens.x_expand = true;
                for (const dot of pens.get_children())
                    dot.reactive = !preview;
                bar.add_child(pens);
                return;
            }
            button(bar, 'All notes', 'go-previous-symbolic', () => save({note: ''}));
            const state = text(bar, doc.conflict ? 'Conflict · open Notes' : doc.error ? 'Could not save' : '', 'dw-task-meta dw-late');
            state.x_expand = true;
            const pen = action(bar, 'Text colour', () => {
                picking = true;
                drawBar();
            });
            pen.reactive = !preview;
            pen.add_style_class_name('dw-tool');
            pen.label = '●';
            pen.style = 'color: ' + ink(penColor() ?? '#ffffff') + ';';
            button(bar, 'Add checklist item', 'view-list-bullet-symbolic', addItem);
            if (editing)
                button(bar, 'Done writing', 'object-select-symbolic', finish).add_style_class_name('dw-new');
            else
                button(bar, 'New note', 'list-add-symbolic', start);
        }

        function drawRead() {
            read.destroy_all_children();
            const source = doc.text.split('\n');
            let position = 0;
            lines(doc.text).forEach((line, i) => {
                position += Array.from(parse(source[i]).text).length;
                const at = position++;
                const tick = !line.code && source[i].match(item) ? /\[[xX]\]/.test(source[i]) : null;
                const due = dueOf(line.plain);
                if (!line.plain.trim() && tick === null) {
                    read.add_child(new St.Widget({style_class: 'dw-gap'}));
                    return;
                }
                const holder = row(read, false, 'dw-line');
                let markup = line.markup.replace(dueTokens, '').trim();
                if (tick !== null) {
                    markup = markup.replace(/^[☐☑] /, '');
                    const box = new St.Button({label: tick ? '✓' : '', style_class: 'dw-box' + (tick ? ' dw-ticked' : ''),
                        can_focus: !preview, accessible_name: (tick ? 'Untick ' : 'Tick ') + line.plain,
                        y_align: Clutter.ActorAlign.START, style: tick ? main : null});
                    box.reactive = !preview;
                    box.connect('clicked', () => {
                        source[i] = source[i].replace(/\[[ xX]\]/, tick ? '[ ]' : '[x]');
                        doc.edit(source.join('\n'), 0, changed);
                        note.load();
                        drawRead();
                    });
                    holder.add_child(box);
                    if (tick)
                        markup = '<s>' + markup + '</s>';
                } else if (!line.code && /^\s*[-*] /.test(source[i])) {
                    markup = '•  ' + markup;
                }
                const words = new St.Button({style_class: 'dw-words' + (tick ? ' dw-faded' : ''), x_expand: true,
                    can_focus: !preview, accessible_name: 'Edit ' + line.plain});
                const content = new St.BoxLayout({...VERTICAL, x_expand: true});
                if (markup)
                    markupLabel(content, markup, /^#+\s/.test(source[i]) || i === 0 ? 'dw-first' : 'dw-note-line', true);
                if (due) {
                    const {value, style} = dated(due);
                    text(content, value, style);
                }
                words.set_child(content);
                words.reactive = !preview;
                words.connect('clicked', () => edit(at));
                holder.add_child(words);
            });
        }

        function show() {
            // an empty note is for typing into
            const writing = editing || !doc.text.trim();
            entry.visible = writing;
            read.visible = !writing;
            if (!writing)
                drawRead();
            drawBar();
        }
        const changed = guard(() => {
            note.load();
            show();
        });
        note = inked(entry, doc, {delay: 500, origin: changed});
        show();
        end(doc.watch(changed));
        if (preview)
            return;
        watch(field, 'key-focus-in', () => {
            if (!editing) {
                editing = true;
                drawBar();
            }
        });
        watch(field, 'key-focus-out', finish);
        onKey(field, key => {
            if (key === Clutter.KEY_Escape) {
                finish();
                return Clutter.EVENT_STOP;
            }
            if (key !== Clutter.KEY_Return && key !== Clutter.KEY_KP_Enter)
                return Clutter.EVENT_PROPAGATE;
            // Enter on a checklist line starts the next item; on an empty item it ends the list
            const chars = Array.from(entry.get_text());
            const caret = field.cursor_position < 0 ? chars.length : field.cursor_position;
            const from = chars.lastIndexOf('\n', caret - 1) + 1;
            const current = chars.slice(from, caret).join('');
            const lead = current.match(item);
            if (!lead)
                return Clutter.EVENT_PROPAGATE;
            if (current === lead[0]) {
                field.delete_text(from, caret);
                return Clutter.EVENT_STOP;
            }
            field.insert_text('\n' + lead[1] + '[ ] ', caret);
            return Clutter.EVENT_STOP;
        });
        // the empty space under a short note types at its end
        view.reactive = true;
        watch(view, 'button-release-event', (_, event) => {
            const target = global.stage.get_event_actor(event);
            if (target === view || target === list || target === read)
                edit();
            return Clutter.EVENT_PROPAGATE;
        });
        // keep the line being typed in view
        watch(field, 'cursor-changed', () => {
            if (!field.has_key_focus())
                return;
            const [ok, , y, line] = field.position_to_coords(field.cursor_position);
            if (!ok)
                return;
            const at = entry.y + field.y + y;
            const scrolled = view.vadjustment;
            if (at < scrolled.value)
                scrolled.value = at;
            else if (at + line > scrolled.value + scrolled.page_size)
                scrolled.value = at + line - scrolled.page_size;
        });
        if (typeInto === name) {
            typeInto = null;
            after(250, () => edit());
        }
    });
}
