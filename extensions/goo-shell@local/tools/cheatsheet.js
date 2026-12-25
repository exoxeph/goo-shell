// Every shortcut on one sheet, read from the live settings each time it opens. A row does the thing;
// its keys open the settings to change them; a key used twice is marked.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {VERTICAL} from './vertical.js';
import {clashes, pretty} from '../actions.js';
import {shortcuts} from './keys.js';

const COLUMNS = [['Goo Shell', 'Notes', 'Screen'], ['Island', 'Your own'], ['Windows']];

export class CheatSheet {
    constructor(run, change) {
        this._run = run;
        this._change = change;
        this._actor = this._grab = null;
        this._later = 0;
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
        Main.overview.hide();
        this._destroyActor();
        const monitor = Main.layoutManager.primaryMonitor;
        const shade = new St.Widget({style_class: 'goo-shade', reactive: true, layout_manager: new Clutter.BinLayout(),
            x: monitor.x, y: monitor.y, width: monitor.width, height: monitor.height});
        const panel = new St.BoxLayout({style_class: 'goo-sheet', ...VERTICAL, reactive: true,
            x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER, x_expand: true, y_expand: true});
        const search = this._search = new St.Entry({style_class: 'goo-search', can_focus: true,
            hint_text: 'Find a shortcut'});
        panel.add_child(search);
        const scroll = new St.ScrollView({hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.AUTOMATIC, overlay_scrollbars: true});
        const body = new St.BoxLayout({style_class: 'goo-columns'});
        if (scroll.set_child)
            scroll.set_child(body);
        else
            scroll.add_actor(body);
        scroll.style = `max-height: ${Math.round(monitor.height / St.ThemeContext.get_for_stage(global.stage).scale_factor * 0.72)}px;`;
        panel.add_child(scroll);
        const foot = new St.BoxLayout({style_class: 'goo-buttons'});
        foot.add_child(new St.Label({style_class: 'goo-hint', x_expand: true, x_align: Clutter.ActorAlign.START, y_align: Clutter.ActorAlign.CENTER,
            text: 'Click a row to do it · click its keys to change them · Esc closes'}));
        const tour = new St.Button({style_class: 'goo-button', label: 'Show me round', can_focus: true});
        tour.connect('clicked', () => {
            this.close();
            this._after(() => this._run('tour'));
        });
        foot.add_child(tour);
        panel.add_child(foot);
        shade.add_child(panel);
        this._fill(body);
        search.clutter_text.connect('text-changed', () => this._filter(search.text));
        search.clutter_text.connect('activate', () => this._rows.find(r => r.actor.visible && r.command)?.go());

        shade.connect('button-release-event', (_, event) => {
            const [x, y] = event.get_coords();
            const [px, py] = panel.get_transformed_position();
            if (x >= px && y >= py && x <= px + panel.width && y <= py + panel.height)
                return Clutter.EVENT_PROPAGATE;
            this.close();
            return Clutter.EVENT_STOP;
        });
        shade.connect('captured-event', (_, event) => {
            if (event.type() === Clutter.EventType.KEY_PRESS && event.get_key_symbol() === Clutter.KEY_Escape) {
                this.close();
                return Clutter.EVENT_STOP;
            }
            return Clutter.EVENT_PROPAGATE;
        });

        this._actor = shade;
        this._closing = false;
        Main.layoutManager.addTopChrome(shade);
        this._grab = Main.pushModal(shade);
        search.grab_key_focus();
        shade.opacity = 0;
        panel.set_pivot_point(0.5, 0.5);
        panel.set_scale(0.96, 0.96);
        shade.ease({opacity: 255, duration: 160, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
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
        const go = () => {
            this.close();
            // once the grab is gone, so what opens can take the keyboard
            this._after(() => this._run(row.command));
        };
        const name = new St.Button({style_class: 'goo-name', x_expand: true, reactive: !!row.command,
            can_focus: !!row.command, child: new St.Label({text: row.title, x_align: Clutter.ActorAlign.START,
                x_expand: true})});
        if (row.command)
            name.connect('clicked', go);
        line.add_child(name);
        const keys = row.keys.map(pretty);
        const shared = keys.filter(k => twice.has(k));
        const key = new St.Button({style_class: shared.length ? 'goo-key goo-clash' : 'goo-key', can_focus: true,
            label: !keys.length ? 'set a key' : keys.slice(0, 2).join('  or  ').length > 24 ? keys[0]
                : keys.slice(0, 2).join('  or  '),
            accessible_name: `Change the key for ${row.title}`});
        key.connect('clicked', () => {
            this.close();
            this._after(() => this._change(row));
        });
        line.add_child(key);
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

    _after(work) {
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
        this._release();
        this._actor.reactive = false;
        this._actor.ease({opacity: 0, duration: 120, onComplete: () => this._destroyActor()});
    }

    _release() {
        if (this._grab)
            Main.popModal(this._grab);
        this._grab = null;
    }

    _destroyActor() {
        this._release();
        const actor = this._actor;
        this._actor = null;
        this._closing = false;
        if (actor) {
            Main.layoutManager.removeChrome(actor);
            actor.destroy();
        }
    }

    destroy() {
        if (this._later)
            GLib.source_remove(this._later);
        this._later = 0;
        this._destroyActor();
    }
}
