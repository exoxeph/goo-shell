import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import {VERTICAL} from '../box.js';
import St from 'gi://St';
import GLib from 'gi://GLib';
import {editor, add, box, scroll} from '../dashboard/ui.js';
import {parse, serialize} from './markdown.js';
import * as Ink from './ink.js';
import {penColor} from './paint.js';
import {reader} from './reader.js';
import {paint} from './style.js';
import {continuation} from './prose.js';
import {record, travel} from './history.js';
import {tools} from './tools.js';
import {length, ending, locate, splice, joinPrevious} from './edit.js';
import {pastePicture} from './attach.js';

// St.ScrollView scrolls at the child's minimum height. Let the sheet grow to
// its full height at the allocated width instead of compressing block buttons.
const Paper = GObject.registerClass(class NotesPaper extends St.BoxLayout {
    vfunc_get_preferred_height(width) {
        const [, height] = super.vfunc_get_preferred_height(width);
        return [height, height];
    }
});

export class Sheet {
    constructor(note) {
        this.note = note;
        this.doc = note.doc;
        this.content = new Paper({...VERTICAL, style_class: 'md-sheet',
            request_mode: Clutter.RequestMode.HEIGHT_FOR_WIDTH});
        this.content.connect('key-press-event', (_, e) => {
            if (this.field || !(e.get_state() & Clutter.ModifierType.CONTROL_MASK) ||
                ![Clutter.KEY_z, Clutter.KEY_Z].includes(e.get_key_symbol())) return false;
            this.undo(!!(e.get_state() & Clutter.ModifierType.SHIFT_MASK));
            return true;
        });
        const page = note.footer ? add(new Paper({...VERTICAL, style_class: 'db-drawer-content'}),
            this.content, note.footer) : this.content;
        this.view = scroll(page);
        this.view.connect('destroy', () => {
            this.dead = true;
            if (this.pending) GLib.Source.remove(this.pending);
        });
        this.layer = new St.Widget({layout_manager: new Clutter.BinLayout(), x_expand: true, y_expand: true});
        add(note.actor, add(this.layer, this.view));
        this.layer.connect('notify::allocation', () => this.position());
        this.layer.connect('captured-event', (_, e) => e.type() === Clutter.EventType.KEY_PRESS &&
            e.get_key_symbol() === Clutter.KEY_Escape && this.escape());
        this.view.get_vadjustment().connectObject('notify::value', () => this.position(), this.layer);
        this.draw(this.doc.text || note.placeholder ? -1 : 0);
    }
    toggle(select = false) {
        this.whole = !this.whole;
        this.note.mode.label = this.whole ? 'Blocks' : 'Edit all';
        this.draw(this.whole ? 0 : -1, 0);
        if (select) this.field.set_selection(0, -1);
        if (!this.whole) this.content.get_first_child()?.grab_key_focus();
    }
    draw(index = -1, caret = -1, bound = caret) {
        if (this.whole) index = 0;
        this.hide();
        this.emptySelected = false;
        this.rejected = false;
        this.split = false;
        this.dismissed = null;
        this.field = this.note.entry = null;
        this.index = index;
        this.blocks = this.whole ? [{raw: this.doc.text}] : parse(this.doc.text);
        if (!this.whole && (!this.blocks.length || ending(this.doc.text))) this.blocks.push({raw: '', type: 'blank'});
        this.content.destroy_all_children();
        this.blocks.forEach((block, i) => {
            if (i === index) {
                this.slot = box(true, 'md-slot');
                add(this.content, this.slot);
                this.open(block, caret, bound);
            } else {
                add(this.content, reader(this.note, block, (a, b) => this.draw(i, a, b), () => {
                    const raw = block.raw.replace(/\[[ xX]\]/, block.checked ? '[ ]' : '[x]');
                    this.save(i, raw);
                    this.draw();
                    this.content.get_child_at_index(i)?.grab_key_focus();
                }));
            }
        });
    }
    save(i, raw) {
        const text = i === this.index ? this.prefix + raw + this.suffix : serialize(this.blocks.with(i, {raw}));
        if (this.commit(text, i)) this.blocks[i].raw = raw;
    }
    commit(text, i) {
        if (text === this.doc.text) return false;
        if (this.doc.accepts && !this.doc.accepts(text)) {
            this.rejected = true;
            return;
        }
        record(this.doc, text, this.whole ? -1 : i, this.caret ?? -1);
        this.doc.edit(text, 600, this.note.changed);
        return true;
    }
    open(block, caret, bound) {
        this.prefix = serialize(this.blocks.slice(0, this.index));
        this.suffix = serialize(this.blocks.slice(this.index + 1));
        this.note.onOpen?.();
        this.eol = this.whole ? '' : ending(block.raw);
        const raw = block.raw.slice(0, block.raw.length - this.eol.length);
        this.code = block.type === 'code';
        const value = this.code || this.whole ? {text: raw, ink: Array(length(raw)).fill(null)} : Ink.parse(raw);
        this.text = value.text;
        this.ink = value.ink;
        const entry = this.note.entry = editor(this.text, this.note.placeholder ?? 'Write a note…', this.note.mono || this.code);
        add(this.slot, entry);
        const t = this.field = entry.clutter_text;
        entry.grab_key_focus();
        t.set_selection(caret, bound);
        this.caret = t.cursor_position;
        const refresh = () => {
            if (this.field !== t || this.busy || this.dead) return;
            paint(t, this.text, this.ink);
        };
        entry.connect_after('style-changed', refresh);
        t.connect('text-changed', () => {
            if (this.busy || this.rejected || this.field !== t) return;
            const next = t.text;
            // A pasted answer must keep its fence and table delimiters outside colour spans.
            const multiline = next.split('\n').length !== this.text.split('\n').length;
            const ink = Ink.retype(this.text, this.ink, next, this.code || multiline ? null : penColor(), this.caret);
            this.update(next, ink);
        });
        t.connect('notify::cursor-position', () => this.defer());
        t.connect('notify::selection-bound', () => this.defer());
        t.connect('key-press-event', (_, e) => this.key(e.get_key_symbol(), e.get_state()));
        t.connect('cursor-changed', () => {
            if (this.field !== t || !t.has_allocation()) return;
            const r = t.get_cursor_rect();
            const top = this.content.y + this.slot.y + entry.y + t.y + r.origin.y;
            this.view.get_vadjustment().clamp_page(top, top + r.size.height);
            this.position();
        });
        refresh();
        this.defer();
    }
    update(text, ink, caret = null) {
        const newline = text.split('\n').length !== this.text.split('\n').length;
        this.dismissed = null;
        this.text = text;
        this.ink = ink;
        if (caret !== null) {
            this.busy = true;
            this.field.text = text;
            this.field.set_selection(caret, caret);
            this.note.entry.grab_key_focus();
            this.busy = false;
        }
        const raw = this.code || !ink.some(Boolean) ? text : Ink.serialize(text, ink);
        this.save(this.index, raw + this.eol);
        this.split ||= !this.whole && newline;
        this.defer();
    }
    // Let Clutter finish a paste (including selection deletion) before replacing actors.
    defer() {
        if (this.pending || this.dead) return;
        this.pending = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this.pending = 0;
            if (!this.field || this.dead) return GLib.SOURCE_REMOVE;
            if (this.rejected) {
                this.draw(this.index, this.caret);
                return GLib.SOURCE_REMOVE;
            }
            this.caret = this.field.cursor_position;
            if (this.split) {
                this.split = false;
                const before = Array.from(this.text).slice(0, this.range()[1]).join('');
                this.draw(...locate(this.blocks, this.index, before));
            } else {
                paint(this.field, this.text, this.ink);
                this.showTools();
            }
            return GLib.SOURCE_REMOVE;
        });
    }
    range() {
        return [this.field.cursor_position, this.field.selection_bound]
            .map(p => p < 0 ? this.ink.length : p).sort((a, b) => a - b);
    }
    showTools() {
        const [a, b] = this.range();
        if (this.whole && !a && b === this.ink.length) return this.hide();
        if (this.dismissed === a + '/' + b) return;
        this.dismissed = null;
        const slash = !this.code && a === b && /(^|\n)\/$/.test(Array.from(this.text).slice(0, a).join(''));
        if (!slash && a === b) return this.hide();
        if (this.bar && this.slash === slash) return this.position();
        this.hide();
        this.slash = slash;
        this.bar = tools(this, slash);
        this.bar.x_expand = this.bar.y_expand = true;
        this.bar.x_align = Clutter.ActorAlign.START;
        this.bar.y_align = Clutter.ActorAlign.START;
        this.bar.connect('notify::allocation', () => this.position());
        add(this.layer, this.bar);
        this.position();
    }
    position() {
        const {bar, layer, field} = this;
        if (this.dead || !bar?.has_allocation() || !field?.has_allocation() || !layer.has_allocation()) return;
        const [fx, fy] = field.get_transformed_position();
        const [lx, ly] = layer.get_transformed_position();
        const r = field.get_cursor_rect();
        const gap = 8 * this.note.host.scale;
        const x = fx - lx + r.origin.x - bar.width / 2;
        const above = fy - ly + r.origin.y - gap - bar.height;
        const below = fy - ly + r.origin.y + r.size.height + gap;
        const room = layer.height - bar.height;
        const useBelow = this.slash ? below <= room || above < 0 : above < 0 && below <= room;
        const clamp = (value, max) => Math.round(Math.max(0, Math.min(value, max)));
        // Translations are offsets from BinLayout's allocation, not sheet coordinates.
        bar.translation_x = clamp(x, layer.width - bar.width) - bar.x;
        bar.translation_y = clamp(useBelow ? below : above, room) - bar.y;
    }
    hide() {
        const bar = this.bar;
        this.bar = null;
        bar?.destroy();
    }
    escape() {
        if (!this.field) return false;
        if (this.bar) {
            this.dismissed = this.range().join('/');
            this.hide();
            this.note.entry.grab_key_focus();
        } else if (this.whole) {
            this.toggle();
        } else {
            const index = this.index;
            this.draw();
            this.content.get_child_at_index(index)?.grab_key_focus();
        }
        return true;
    }
    recolour() {
        if (!this.field || this.code) return;
        const [a, b] = this.range();
        if (a !== b) this.update(this.text, this.ink.fill(penColor(), a, b));
        this.note.entry.grab_key_focus();
    }
    insert(left, right = '', from = this.range()[0], to = this.range()[1], wrap = false) {
        this.update(...splice(this.text, this.ink, from, to, left, right, wrap));
    }
    format(left, right = left) {
        this.insert(left, right, ...this.range(), true);
    }
    command(value) {
        const pos = this.range()[0];
        const newline = this.eol || this.doc.text.match(/\r?\n/)?.[0] || '\n';
        const [text, ink, end] = splice(this.text, this.ink, pos - 1, pos, value.replaceAll('\n', newline));
        this.update(text, ink, value.startsWith('```') ? end - 3 - newline.length : end);
    }
    // A screenshot on the clipboard becomes its own block, shown as soon as it lands.
    paste() {
        const field = this.field;
        return !this.code && pastePicture(this.note.host.root, this.note.path, link => {
            if (this.dead || this.field !== field) return;
            const eol = this.eol || this.doc.text.match(/\r?\n/)?.[0] || '\n';
            const before = Array.from(this.text).slice(0, this.range()[0]).join('');
            const lead = !before || before.endsWith('\n') ? '' : eol + eol;
            this.insert(`${lead}![picture](${link})${eol}${eol}`);
        });
    }
    undo(redo) {
        const next = travel(this.doc, redo, this.whole ? -1 : this.index, this.caret);
        if (next) {
            this.doc.edit(next.text, 600, this.note.changed);
            this.draw(Math.max(0, next.index), next.index < 0 && !this.whole ? 0 : next.caret);
        }
    }
    key(key, mods) {
        if (key === Clutter.KEY_Escape) return this.escape();
        const shift = mods & Clutter.ModifierType.SHIFT_MASK;
        if ((mods & Clutter.ModifierType.CONTROL_MASK && [Clutter.KEY_v, Clutter.KEY_V].includes(key) ||
            shift && key === Clutter.KEY_Insert) && this.paste()) return true;
        if (mods & Clutter.ModifierType.CONTROL_MASK) {
            if (key === Clutter.KEY_a) {
                const [a, b] = this.range();
                if (!this.whole && a === 0 && b === this.ink.length && (b || this.emptySelected))
                    this.toggle(true);
                else {
                    this.emptySelected = !this.ink.length;
                    this.field.set_selection(0, -1);
                }
            } else if (key === Clutter.KEY_c && this.whole && this.range()[0] === 0 &&
                this.range()[1] === this.ink.length) {
                St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, this.doc.text);
            } else if (key === Clutter.KEY_b) this.format('**');
            else if (key === Clutter.KEY_i) this.format('*');
            else if ([Clutter.KEY_z, Clutter.KEY_Z].includes(key)) this.undo(!!shift);
            else return false;
            return true;
        }
        const [a, b] = this.range();
        if (![Clutter.KEY_Return, Clutter.KEY_BackSpace, Clutter.KEY_Left, Clutter.KEY_Right,
            Clutter.KEY_Up, Clutter.KEY_Down].includes(key)) return false;
        const before = Array.from(this.text).slice(0, a).join('');
        const line = before.split('\n').at(-1);
        if (key === Clutter.KEY_Return && !shift && !this.code) {
            const block = this.whole && parse(before).at(-1);
            const next = block?.type === 'code' && !block.closed ? null : continuation(line);
            if (next === '') this.insert('', '', a - length(line), b);
            else this.insert((this.eol || this.doc.text.match(/\r?\n/)?.[0] || '\n') + (next ?? ''));
            return true;
        }
        if (shift || a !== b) return false;
        if (key === Clutter.KEY_BackSpace && !a && this.index > 0) {
            const join = joinPrevious(this.blocks, this.index);
            if (join && this.commit(join.text, this.index)) this.draw(...join.position);
            return true;
        }
        const back = key === Clutter.KEY_Left && !a || key === Clutter.KEY_Up && !before.includes('\n');
        const forward = key === Clutter.KEY_Right && a === this.ink.length ||
            key === Clutter.KEY_Down && !this.text.slice(before.length).includes('\n');
        if (back && this.index > 0) this.draw(this.index - 1);
        else if (forward && this.index + 1 < this.blocks.length) this.draw(this.index + 1, 0);
        else return false;
        return true;
    }
}
