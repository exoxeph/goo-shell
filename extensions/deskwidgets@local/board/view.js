import {onKey} from '../keys.js';
import {Drawer, Editor} from './drawer.js';
import {preview} from './preview.js';
import {drop as letGo, follow, forget, lift} from './carry.js';
import {picture} from '../notes/reader.js';
import {prose} from '../notes/prose.js';
import {autocomplete} from './address.js';
import {controls, settings} from './actions.js';
import {cleanTitle, visibleText, identity, identify, editedTitle, setWorking, dueOf, dueLabel, dueState, dueTokens, setDue, valid} from '../agents/model.js';
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {today} from '../notes/store.js';
import {ensure, parse, serialize, template, archive, cards, complete, newCard, insert} from './model.js';
import {add, box, button, label, wrap, scroll, mask, editor, link, conflict, spacer} from '../dashboard/ui.js';
import {ink} from '../dashboard/tone.js';

const palette = ['#bcafff', '#82d9ff', '#fbb88d', '#eb9ac5', '#8ee7b6'];
function chip(token, repo) {
    if (token.startsWith('https://'))
        return link(token.includes('/pull/') ? 'PR #' + token.split('/').pop() : '↗ ' + token.split('/').pop(), token);
    if (/^#\d+$/.test(token)) {
        const url = repo?.web ? repo.web + '/issues/' + token.slice(1)
            : 'https://github.com/search?type=issues&q=' + encodeURIComponent((repo?.name ?? '') + ' ' + token);
        return link('PR ' + token, url);
    }
    const pill = label(token.replace(/^branch:/, '⎇ '), 'db-chip');
    const hash = [...token].reduce((n, c) => n * 31 + c.codePointAt(0) | 0, 0);
    pill.style = ink('color: ' + palette[Math.abs(hash) % palette.length] + ';');
    return pill;
}

function napping() {
    const cat = Main.extensionManager.lookup('goocat@local');
    const nap = cat?.state === 1 ? cat.stateObj.napping?.(1.5 * St.ThemeContext.get_for_stage(global.stage).scale_factor) : null;
    if (nap)
        nap.x_align = Clutter.ActorAlign.CENTER;
    return nap;
}

// The board you were on, kept beside the boards so each notes folder has its own.
export function lastBoard(root) {
    try {
        const [, bytes] = GLib.file_get_contents(root + '/boards/.last');
        const name = new TextDecoder().decode(bytes).trim();
        return valid(name) ? name : 'personal';
    } catch {
        return 'personal';
    }
}
function rememberBoard(root, name) {
    if (lastBoard(root) === name)
        return;
    GLib.mkdir_with_parents(root + '/boards', 0o700);
    try {
        GLib.file_set_contents(root + '/boards/.last', name + '\n');
    } catch {
        console.warn('Could not remember the board');
    }
}

export class Board {
    actor = box(true, 'db-panel', {reactive: true, x_expand: true});
    index = 0;
    ticks = [];
    clearTicks() {
        for (const id of this.ticks.splice(0))
            GLib.Source.remove(id);
        this.address = this.drawer?.address ?? null;
    }
    details(card, draft = '') {
        if (this.host.hidden || this.editing || !this.find(card.id)) return;
        this.screen.wet?.pane();
        this.closeDetails(false);
        this.id = card.id;
        this.index = this.columns.indexOf(this.find(card.id));
        this.drawer = new Drawer(this, card, draft);
    }
    closeDetails(focus = true) {
        if (!this.drawer) return;
        this.screen.wet?.pane();
        this.drawer.destroy();
        this.drawer = null;
        if (focus) this.focus();
    }
    // Leave the open card, keeping an edit in progress.
    closeCard() {
        if (this.drawer instanceof Editor) this.drawer.leave();
        else this.closeDetails();
    }
    constructor(host, screen) {
        this.screen = screen;
        this.host = host;
        this.select(lastBoard(host.root));
    }
    select(name) {
        this.stop();
        this.name = name;
        rememberBoard(this.host.root, name);
        this.index = 0;
        this.doc = this.host.document('boards/' + name + '.md');
        this.changed = reload => {
            if (reload)
                this.read();
            else if (this.warning || this.doc.error || this.doc.conflict)
                this.render();
        };
        this.unwatch = this.doc.watch(this.changed);
        this.read();
    }
    read() {
        const openId = this.drawer && identity(this.drawer.card);
        const draft = this.drawer?.input?.get_text(); // an unsent comment
        this.closeDetails(false);
        this.model = parse(this.doc.text || template);
        this.columns = this.model.columns.filter(c => c.name !== 'Archive');
        this.index = Math.min(this.index, Math.max(0, this.columns.length - 1));
        this.menu = this.editing = null;
        if (archive(this.model, today()))
            this.doc.edit(serialize(this.model), 0, this.changed);
        this.render();
        if (openId) {
            const current = this.columns.flatMap(cards).find(c => identity(c) === openId);
            if (current) this.details(current, draft);
        }
    }
    stop() {
        this.closeDetails(false);
        this.clearTicks();
        this.endDrag();
        this.unwatch?.();
        this.unwatch = null;
    }
    column(value) {
        return typeof value === 'number' ? this.columns[value] :
            this.columns.find(c => c.name.toLowerCase() === value.toLowerCase());
    }
    find(id) {
        return this.columns.find(c => c.items.some(item => item.id === id));
    }
    get current() {
        return this.columns[this.index];
    }
    save() {
        this.closeDetails(false);
        this.editing = this.menu = null;
        this.write(0);
        this.render();
        this.focus();
    }
    write(delay) {
        for (const card of this.model.columns.flatMap(cards)) identify(card, GLib.uuid_string_random);
        this.doc.edit(serialize(this.model), delay, this.changed);
    }
    create(col, text) {
        const target = this.column(col);
        const card = newCard(text);
        insert(target, card);
        this.index = this.columns.indexOf(target);
        this.id = card.id;
        this.save();
        return card.id;
    }
    move(id, col, before = null) {
        const from = this.find(id);
        const to = this.column(col);
        if (!from || !to || before?.id === id)
            return;
        const card = cards(from).find(c => c.id === id);
        from.items.splice(from.items.indexOf(card), 1);
        insert(to, card, before);
        if (from !== to) {
            if (to.name !== 'Doing') setWorking(card, null);
            complete(card, to.name === 'Done', today());
            if (to.name === 'Doing' || to.name === 'Blocked')
                card.status = to.name === 'Doing' ? '/' : '!';
        }
        this.index = this.columns.indexOf(to);
        this.id = id;
        this.save();
    }
    remove(card) {
        const column = this.find(card.id);
        const index = column.items.indexOf(card);
        column.items.splice(index, 1);
        this.save();
        const model = this.model;
        this.host.toast('Card deleted', () => {
            if (model !== this.model)
                return;
            column.items.splice(index, 0, card);
            this.id = card.id;
            this.index = this.columns.indexOf(column);
            this.save();
        });
    }
    focus() {
        if (this.host.hidden || !this.current)
            return;
        const list = cards(this.current);
        this.id = (list.find(c => c.id === this.id) ?? list[0])?.id;
        const actor = this.tiles.get(this.id) ?? this.buttons[this.index];
        actor?.grab_key_focus();
    }
    key(key, mods) {
        if (this.host.hidden || this.editing || !this.current || this.picking)
            return false;
        const list = cards(this.current);
        const pos = list.findIndex(c => c.id === this.id);
        const card = list[pos];
        const delta = key === Clutter.KEY_Left ? -1 : key === Clutter.KEY_Right ? 1 : 0;
        if (card && key === Clutter.KEY_Menu) {
            this.menu = card;
            this.render();
            this.focus();
        } else if (delta) {
            const next = this.index + delta;
            if (this.columns[next]) {
                if (card && (mods & Clutter.ModifierType.SHIFT_MASK))
                    this.move(card.id, next);
                else {
                    this.index = next;
                    this.id = cards(this.current)[Math.max(0, pos)]?.id;
                    this.focus();
                }
            }
        } else if (key === Clutter.KEY_Up || key === Clutter.KEY_Down) {
            this.id = list[pos + (key === Clutter.KEY_Up ? -1 : 1)]?.id ?? this.id;
            this.focus();
        } else if (key === Clutter.KEY_n || key === Clutter.KEY_N) {
            this.edit(this.current);
        } else if (card && key === Clutter.KEY_Return) {
            this.details(card);
        } else if (card && key === Clutter.KEY_F2) {
            this.edit(this.current, card);
        } else if (card && key === Clutter.KEY_space) {
            this.toggle(card);
        } else if (card && key === Clutter.KEY_Delete) {
            this.remove(card);
        } else {
            return false;
        }
        return true;
    }
    toggle(card) {
        if (this.find(card.id).name === 'Done' && this.column('Todo')) {
            this.move(card.id, 'Todo');
            return;
        }
        setWorking(card, null);
        complete(card, !/x/i.test(card.status), today());
        this.save();
    }
    edit(column, card = newCard('')) {
        if (this.drawer) {
            this.closeCard();
            column = this.column(column.name);
        }
        if (this.editing || this.doc.conflict || this.doc.error)
            return;
        this.screen.wet?.pane();
        const value = visibleText(card);
        this.editing = {column, card, value, start: value, details: card.details};
        this.index = this.columns.indexOf(column);
        if (column.items.includes(card)) this.id = card.id;
        this.drawer = new Editor(this, this.editing);
        this.address = this.drawer.address;
    }
    compose(draft) {
        const input = editor(draft.value, 'Title, #tag, due date below…');
        const address = autocomplete(this.host, input);
        const apply = (column, card) => {
            if (!setDue(draft.value, null).trim()) return false;
            card.text = editedTitle(draft.card, draft.value);
            card.details = draft.details;
            if (!column.items.includes(card)) {
                insert(column, card);
                if (column.name === 'Doing' || column.name === 'Blocked')
                    card.status = column.name === 'Doing' ? '/' : '!';
                if (column.name === 'Done') complete(card, true, today());
            }
            return true;
        };
        // literal: keep the text here even if it starts with an unfinished @board
        const accept = (literal = false) => {
            const target = literal ? '' : address.resolve();
            if (target === null) return false;
            if (target) {
                const value = draft.value.replace(/^@\S+\s*/, '');
                if (!value.trim()) return false;
                if (target !== this.name) {
                    const doc = this.host.document('boards/' + target + '.md');
                    if (doc.dirty || doc.conflict || !doc.check()) return false;
                    const model = parse(doc.text || template);
                    const copy = newCard(editedTitle(draft.card, value));
                    copy.details = draft.details;
                    insert(ensure(model, 'Inbox'), copy);
                    if (!doc.edit(serialize(model), 0)) return false;
                    doc.emit(true);
                    const i = draft.column.items.indexOf(draft.card);
                    if (i >= 0) draft.column.items.splice(i, 1);
                    this.save();
                    this.select(target);
                    return true;
                }
                draft.value = value;
            }
            if (!apply(draft.column, draft.card))
                return false;
            this.index = this.columns.indexOf(draft.column);
            this.id = draft.card.id;
            this.save();
            return true;
        };
        const cancel = () => {
            this.doc.load();
            this.focus();
        };
        // Stage an independent copy so a monitor event during typing prompts
        // for a decision instead of replacing the in-place editor.
        const stage = () => {
            const column = {...draft.column, items: [...draft.column.items]};
            const card = {...draft.card};
            const index = column.items.indexOf(draft.card);
            if (index >= 0)
                column.items[index] = card;
            if (apply(column, card)) {
                const columns = this.model.columns.map(c => c === draft.column ? column : c);
                this.doc.text = serialize({...this.model, columns});
                this.doc.dirty = true;
            } else {
                this.doc.text = this.doc.disk.text;
                this.doc.dirty = false;
            }
        };
        input.clutter_text.connect('text-changed', () => {
            const [title, ...rest] = input.get_text().split(/\r\n?|\n/);
            if (rest.length) {
                // A multiline paste in the title continues in the details.
                const sheet = this.drawer.sheet;
                const text = rest.join('\n') + (sheet.doc.text ? '\n' + sheet.doc.text : '');
                if (!sheet.doc.accepts(text)) {
                    input.set_text(draft.value);
                    return;
                }
                input.set_text(title);
                sheet.doc.edit(text);
                sheet.draw();
                return;
            }
            draft.value = title;
            stage();
        });
        onKey(input.clutter_text, (key, mods) => {
            if (key !== Clutter.KEY_Return) return false;
            if (mods & Clutter.ModifierType.SHIFT_MASK) this.drawer.sheet.draw(0, 0);
            else accept();
            return true;
        });
        return {input, address, accept, cancel, stage};
    }
    render() {
        this.clearTicks();
        this.endDrag();
        this.picking = false;
        this.actor.destroy_all_children();
        this.tiles = new Map();
        this.buttons = [];
        this.lanes = [];
        const picker = button(this.host.hidden ? 'Private' : this.name === 'personal' ? 'Personal  ▾' : this.name + '  ▾',
            () => this.pick());
        add(this.actor, add(box(), label('BOARD', 'db-heading'), picker, button('⋯', () => this.pick()), spacer(),
            label('N   New     ·     ↵   Details     ·     F2   Edit')));
        this.warning = this.doc.conflict || this.doc.error;
        if (this.warning && !this.host.hidden)
            add(this.actor, conflict(this.doc));
        const row = box(false, 'db-row', {x_expand: true});
        row.layout_manager.homogeneous = true;
        add(this.actor, scroll(row, true));
        // nothing to do: the cat, if it is on, naps in the middle of it
        const nap = !this.host.hidden && this.columns.every(col => !cards(col).length) ? napping() : null;
        this.columns.forEach((col, i) => {
            const list = cards(col);
            const lane = box(true, 'db-lane');
            this.lanes.push(lane);
            const count = list.length + (isFinite(col.limit) ? ' / ' + col.limit : '');
            add(lane, add(box(), label(this.host.hidden ? '•••' : col.name, 'db-column'), spacer(),
                label(count, list.length > col.limit ? 'db-chip db-over' : 'db-chip')));
            for (const card of list)
                add(lane, this.host.hidden ? mask() : this.tile(col, card, i));
            if (nap && i === Math.floor((this.columns.length - 1) / 2))
                add(lane, nap);
            if (!list.length)
                add(lane, label('Drop a card here', 'db-muted'));
            if (this.host.hidden) {
                add(row, lane);
                return;
            }
            const plus = button('+ Add card', () => this.edit(col), 'db-button db-add');
            plus.connect('key-focus-in', () => {
                this.index = i;
                this.id = null;
            });
            this.buttons.push(plus);
            add(lane, plus);
            add(row, lane);
        });
    }
    pick() {
        this.closeCard();
        if (this.host.hidden)
            return;
        this.clearTicks();
        this.picking = true;
        const list = box(true);
        add(list, button('Personal', () => this.select('personal')));
        for (const repo of this.host.directory.filter(r => r.name !== 'personal'))
            add(list, button(repo.name, () => this.select(repo.name)));
        this.actor.destroy_all_children();
        add(list, settings(this));
        this.tiles.clear();
        this.buttons = [];
        add(this.actor, add(box(), label('CHOOSE BOARD'), spacer(), button('Back', () => this.render())), scroll(list));
    }
    tile(col, card, i) {
        const tile = box(true, 'db-tile', {reactive: true, can_focus: true, track_hover: true});
        this.tiles.set(card.id, tile);
        const tokens = [];
        const raw = cleanTitle(card);
        const due = dueOf(raw);
        const title = raw.replace(dueTokens, '').replace(/https:\/\/github\.com\/\S+|(?:^|\s)(?:#[-\w]+|branch:\S+)/g, t => {
            tokens.push(t.trim());
            return '';
        });
        const status = {'!': '⛔ ', '/': '◐ ', x: '✓ ', X: '✓ '}[card.status] ?? '';
        if (title.trim() || status)
            add(tile, wrap(status + prose(title.trim()).plain, 'db-title'));
        const repo = this.host.repos.find(r => r.name === this.name);
        if (tokens.length || due) {
            const gap = 5 * this.host.scale;
            const flow = new Clutter.FlowLayout({orientation: Clutter.Orientation.HORIZONTAL,
                snap_to_grid: false, homogeneous: false, column_spacing: gap, row_spacing: gap});
            // The horizontal board scroller would otherwise request enough
            // space for every chip on one line in every homogeneous lane.
            const pills = new St.Widget({layout_manager: flow, request_mode: Clutter.RequestMode.HEIGHT_FOR_WIDTH,
                min_width: 0, natural_width: 120 * this.host.scale});
            const pillList = tokens.map(token => chip(token, repo));
            if (due) {
                const late = card.status.toLowerCase() !== 'x' && col.name !== 'Done' &&
                    dueState(due, new Date(this.host.testTime ?? Date.now())) === 'overdue';
                const pill = label('◷ ' + dueLabel(due), 'db-chip' + (late ? ' db-over' : ''));
                pill.name = 'dashboard-due';
                pillList.unshift(pill);
            }
            for (const pill of pillList) {
                pill.x_expand = false;
                pill.x_align = Clutter.ActorAlign.START;
                if (pill instanceof St.Button)
                    pill.style_class = 'db-chip db-link';
                add(pills, pill);
            }
            add(tile, pills);
        }
        const {picture: shown, summary, done, total} = preview(card);
        const thumbnail = shown && picture({host: this.host, path: this.doc.path}, shown, 90 * this.host.scale);
        if (thumbnail) add(tile, thumbnail);
        if (summary) add(tile, wrap(summary, 'db-label'));
        if (total) add(tile, label('☑  ' + done + '/' + total));
        controls(this, tile, card);
        if (this.menu === card) {
            add(tile, label('MOVE TO'));
            for (const c of this.columns.filter(c => c !== col))
                add(tile, button('→ ' + c.name, () => this.move(card.id, c.name)));
            add(tile, button('Done', () => {
                setWorking(card, null);
                complete(card, true, today());
                this.save();
            }), button('Delete', () => this.remove(card)), button('Back', () => {
                this.menu = null;
                this.render();
            }));
        }
        tile.connect('key-focus-in', () => {
            this.index = i;
            this.id = card.id;
        });
        tile.connect('button-press-event', (_, event) => {
            const source = global.stage.get_event_actor(event);
            for (let actor = source; actor && actor !== tile; actor = actor.get_parent())
                if (actor instanceof St.Button || actor instanceof St.Entry) return false;
            if (this.editing) {
                // Keep the edit, then show the clicked card. Closing may have re-read the board.
                const id = identity(card);
                this.closeCard();
                const next = this.columns.flatMap(cards).find(c => identity(c) === id);
                if (next) this.details(next);
                return true;
            }
            tile.grab_key_focus();
            if (event.get_button() === 3) {
                this.menu = card;
                this.render();
            } else if (this.lastId === card.id && event.get_time() - this.lastTime < 400) {
                this.lastId = null;
                this.edit(col, card);
            } else {
                const [x, y] = event.get_coords();
                this.lastId = card.id;
                this.lastTime = event.get_time();
                this.drag = {card, tile, x, y};
            }
            return true;
        });
        return tile;
    }
    motion(x, y) {
        const d = this.drag;
        // a hand wobbles a little during a click: that is not a drag
        if (!d || Math.hypot(x - d.x, y - d.y) < 8 * this.host.scale && !d.blob)
            return;
        if (!d.blob) {
            d.blob = new Clutter.Clone({source: d.tile, opacity: 210});
            d.blob.set_size(d.tile.width, d.tile.height);
            d.blob.set_pivot_point(0.5, 0.5);
            this.host.overlay.add_child(d.blob);
            if (this.screen.wet)
                lift(this, d);
            else
                d.tile.add_style_class_name('db-drag');
        }
        const index = this.lanes.findIndex(lane => {
            const [left, top] = lane.get_transformed_position();
            return x >= left && x <= left + lane.width && y >= top && y <= top + lane.height;
        });
        d.slot?.remove_style_class_name('db-slot');
        d.to = this.columns[index];
        d.before = d.to && cards(d.to).find(c => {
            const actor = this.tiles.get(c.id);
            return actor && y < actor.get_transformed_position()[1] + actor.height / 2;
        });
        d.slot = this.tiles.get(d.before?.id) ?? this.buttons[index];
        d.slot?.add_style_class_name('db-slot');
        if (this.screen.wet && d.home) {
            follow(this, d, x, y);
            return;
        }
        const target = d.slot?.get_transformed_position()[1] ?? y;
        const stretch = Math.min(0.4, Math.abs(target - y) / 450);
        d.blob.set_scale(1 - stretch / 3, 1 + stretch);
        d.blob.set_position(x - d.tile.width / 2, y - d.tile.height / 2 + (target - y) * 0.1);
    }
    endDrag(drop = false) {
        const d = this.drag;
        this.drag = null;
        if (!d?.blob) {
            if (drop && d) this.details(d.card);
            return;
        }
        d.slot?.remove_style_class_name('db-slot');
        if (d.home) {
            if (drop && this.screen.wet)
                letGo(this, d, d.to && (() => this.move(d.card.id, d.to.name, d.before)));
            else
                forget(this, d);
            return;
        }
        d.tile.remove_style_class_name('db-drag');
        d.blob.destroy();
        if (drop && d.to) {
            this.move(d.card.id, d.to.name, d.before);
            const tile = this.tiles.get(d.card.id);
            tile.scale_y = 0.84;
            tile.ease({scale_y: 1, duration: 220, mode: Clutter.AnimationMode.EASE_OUT_BACK});
        }
    }
}
