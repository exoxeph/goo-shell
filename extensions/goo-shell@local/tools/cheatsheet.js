// Every shortcut on one sheet, read from the live settings each time it opens. A row does the thing;
// its keys open the settings to change them; a key used twice is marked.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Shade, button, panel as makePanel, scrolling} from './shade.js';
import {VERTICAL} from './vertical.js';
import {clashes, pretty} from '../actions.js';
import {shortcuts} from './keys.js';

const COLUMNS = [['Goo Shell', 'Notes', 'Screen'], ['Island', 'Your own'], ['Windows']];

export class CheatSheet {
    constructor(run, change) {
        this._run = run;
        this._change = change;
        this._shade = null;
        this._later = 0;
    }

    get _actor() {
        return this._shade?.actor ?? null;
    }

    toggle() {
        if (this._actor && !this._closing)
            this.close();
        else
            this.open();
    }

    open() {
        if (Main.sessionMode.isLocked)
            return false;
        this._destroyActor();
        const panel = makePanel();
        const search = this._search = new St.Entry({style_class: 'goo-search', can_focus: true,
            hint_text: 'Find a shortcut'});
        panel.add_child(search);
        const body = new St.BoxLayout({style_class: 'goo-columns'});
        panel.add_child(scrolling(body, 0.72));
        const foot = new St.BoxLayout({style_class: 'goo-buttons'});
        foot.add_child(new St.Label({style_class: 'goo-hint', x_expand: true, x_align: Clutter.ActorAlign.START, y_align: Clutter.ActorAlign.CENTER,
            text: 'Click a row to do it · click its keys to change them · Esc closes'}));
        foot.add_child(button('Show me round', () => this._then(() => this._run('tour'))));
        panel.add_child(foot);
        this._fill(body);
        search.clutter_text.connect('text-changed', () => this._filter(search.text));
        search.clutter_text.connect('activate', () => this._rows.find(r => r.actor.visible && r.command)?.go());

        this._closing = false;
        this._shade = new Shade(panel, () => this.close(), {duration: 160});
        this._actor.connect('button-release-event', (_, event) => {
            const [x, y] = event.get_coords();
            const [px, py] = panel.get_transformed_position();
            if (x >= px && y >= py && x <= px + panel.width && y <= py + panel.height)
                return Clutter.EVENT_PROPAGATE;
            this.close();
            return Clutter.EVENT_STOP;
        });
        search.grab_key_focus();
        panel.set_pivot_point(0.5, 0.5);
        panel.set_scale(0.96, 0.96);
        panel.ease({scale_x: 1, scale_y: 1, duration: 220, mode: Clutter.AnimationMode.EASE_OUT_CUBIC});
        return true;
    }

    _fill(body) {
        const rows = shortcuts();
        const twice = clashes(rows);
        this._rows = [];
        this._groups = [];
        for (const groups of COLUMNS) {
            const column = new St.BoxLayout({...VERTICAL, style_class: 'goo-column'});
            for (const group of groups) {
                // Unset Isle keys would only be noise; Goo's own unset ones can still be given a key.
                const mine = rows.filter(r => r.group === group && (r.keys.length || r.group === 'Goo Shell'));
                if (!mine.length)
                    continue;
                const title = new St.Label({text: group, style_class: 'goo-group'});
                column.add_child(title);
                const entries = mine.map(row => this._row(row, twice));
                for (const entry of entries)
                    column.add_child(entry.actor);
                this._rows.push(...entries);
                this._groups.push({title, entries});
            }
            if (column.get_n_children())
                body.add_child(column);
        }
    }

    _row(row, twice) {
        const line = new St.BoxLayout({style_class: 'goo-row', x_expand: true});
        const go = () => this._then(() => this._run(row.command));
        const name = new St.Button({style_class: 'goo-name', x_expand: true, reactive: !!row.command,
            can_focus: !!row.command, child: new St.Label({text: row.title, x_align: Clutter.ActorAlign.START,
                x_expand: true})});
        if (row.command)
            name.connect('clicked', go);
        line.add_child(name);
        const keys = row.keys.map(pretty);
        const shared = keys.filter(k => twice.has(k));
        const both = keys.slice(0, 2).join('  or  ');
        line.add_child(button(!keys.length ? 'set a key' : both.length > 24 ? keys[0] : both,
            () => this._then(() => this._change(row)), shared.length ? 'goo-key goo-clash' : 'goo-key',
            {accessible_name: `Change the key for ${row.title}`}));
        const actor = new St.BoxLayout({...VERTICAL});
        actor.add_child(line);
        if (shared.length) {
            const others = twice.get(shared[0]).filter(t => t !== row.title);
            actor.add_child(new St.Label({style_class: 'goo-warn',
                text: others.length ? `Also used by ${others.join(', ')}` : 'Used twice'}));
        }
        return {actor, command: row.command, go, words: `${row.group} ${row.title} ${keys.join(' ')}`.toLowerCase()};
    }

    _filter(text) {
        const words = text.toLowerCase().split(/\s+/).filter(Boolean);
        for (const row of this._rows)
            row.actor.visible = words.every(w => row.words.includes(w));
        for (const group of this._groups)
            group.title.visible = group.entries.some(e => e.actor.visible);
    }

    // once the grab is gone, so what opens can take the keyboard
    _then(work) {
        this.close();
        if (this._later)
            GLib.source_remove(this._later);
        this._later = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 200, () => {
            this._later = 0;
            work();
            return GLib.SOURCE_REMOVE;
        });
    }

    close() {
        if (!this._actor || this._closing)
            return;
        this._closing = true;
        this._shade.release();
        this._actor.reactive = false;
        this._actor.ease({opacity: 0, duration: 120, onComplete: () => this._destroyActor()});
    }

    _destroyActor() {
        this._shade?.destroy();
        this._shade = null;
        this._closing = false;
    }

    destroy() {
        if (this._later)
            GLib.source_remove(this._later);
        this._later = 0;
        this._destroyActor();
    }
}
