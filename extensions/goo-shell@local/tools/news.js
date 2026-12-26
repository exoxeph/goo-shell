// What an update brought, once, on a panel like the others.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Shade, button, panel as makePanel, scaleFactor, scrolling, wrapped} from './shade.js';
import {isLight} from './tone.js';
import {VERTICAL} from './vertical.js';
import {newsSince} from '../whatsnew.js';

const SIZE = 40, WIDTH = 560, BETWEEN = 14;      // css px

// The cat's own drawing, read from its folder: it need not be switched on for its picture.
async function catPicture(bin, scale) {
    const dir = Main.extensionManager.lookup('goocat@local')?.dir;
    if (!dir)
        return;
    const load = file => import(dir.resolve_relative_path(file).get_uri());
    const [{picture}, {WIDE, FLOOR}, {HOLDS}, {LOOKS}] = await Promise.all(['figure.js', 'cat/size.js', 'perch.js', 'cat/draw.js'].map(load));
    if (!bin.get_stage())
        return;
    // the drawing has room around it for jumps; here only the cat counts
    const unit = 0.72 * scale, cat = picture(() => HOLDS.sit, () => isLight() ? LOOKS.snow : LOOKS.ink, unit), size = SIZE * scale;
    const frame = new St.Widget({layout_manager: new Clutter.FixedLayout(), clip_to_allocation: true, width: size, height: size});
    cat.set_position(Math.round((size - WIDE * unit) / 2), Math.round(size - 3 * scale - FLOOR * unit));
    frame.add_child(cat);
    bin.set_child(frame);
}

export class News {
    constructor({tour, gallery}) {
        this._tour = tour;
        this._gallery = gallery;
    }

    get _actor() {
        return this._shade?.actor ?? null;
    }

    /** False when there is nothing to tell or nobody to tell it to. */
    open(seen, running) {
        const items = newsSince(seen, running);
        if (this._actor || Main.sessionMode.isLocked || !items.length)
            return false;
        const panel = makePanel('goo-news');
        panel.add_child(new St.Label({style_class: 'goo-title', text: `New in Goo Shell ${running}`}));
        this._rows = [];
        const list = new St.BoxLayout({...VERTICAL, style_class: 'goo-news-list'});
        for (const item of items)
            list.add_child(this._row(item));
        // someone who skipped a few releases has more to read than fits
        panel.add_child(scrolling(list, 0.7));
        const buttons = new St.BoxLayout({style_class: 'goo-buttons', x_align: Clutter.ActorAlign.END});
        buttons.add_child(button('Show me', () => {
            this.destroy();
            this._tour(items.map(i => i.step).filter(Boolean));
        }));
        const ok = button('Got it', () => this.destroy(), 'goo-button goo-primary');
        buttons.add_child(ok);
        panel.add_child(buttons);
        this._shade = new Shade(panel, () => this.destroy(), {name: 'gooNews'});
        this._measure();
        ok.grab_key_focus();
        return true;
    }

    _row({title, line, icon, cat, turnOn, widget}) {
        const row = new St.BoxLayout({style_class: 'goo-news-row'});
        const bin = new St.Bin({style_class: 'goo-news-icon', style: `width: ${SIZE}px; height: ${SIZE}px;`,
            y_align: Clutter.ActorAlign.CENTER});
        row.add_child(bin);
        const own = widget && Main.extensionManager.lookup('deskwidgets@local')?.dir?.resolve_relative_path(`icons/widgets/${widget}-symbolic.svg`);
        if (cat)
            catPicture(bin, scaleFactor()).catch(e => console.debug(`goo-shell: no cat picture: ${e.message}`));
        else
            bin.set_child(new St.Icon({icon_size: 20, ...own?.query_exists(null) ? {gicon: new Gio.FileIcon({file: own})} : {icon_name: icon}}));
        const words = new St.BoxLayout({...VERTICAL, x_expand: true, y_align: Clutter.ActorAlign.CENTER, style_class: 'goo-news-words'});
        words.add_child(new St.Label({style_class: 'goo-news-title', text: title}));
        const text = wrapped('goo-tour-text', line);
        words.add_child(text);
        row.add_child(words);
        this._rows.push({row, words, text});
        const act = (label, work) => row.add_child(button(label, work, 'goo-button', {y_align: Clutter.ActorAlign.CENTER}));
        const ext = turnOn && Main.extensionManager.lookup(turnOn);
        if (ext) {
            const name = {1: 'Turn off', 3: 'Did not start'};      // running, failed; anything else is off
            const says = state => name[state] ?? 'Turn on';
            act(says(ext.state), b => {
                b.reactive = b.can_focus = false;
                Main.extensionManager[ext.state === 1 ? 'disableExtension' : 'enableExtension'](turnOn);
            });
            const b = row.get_last_child();
            Main.extensionManager.connectObject('extension-state-changed', (_, {uuid, state}) => {
                if (uuid !== turnOn || ![1, 2, 3].includes(state))         // still on its way
                    return;
                b.label = says(state);
                b.reactive = b.can_focus = true;
            }, b);
        }
        if (widget && Main.extensionManager.lookup('deskwidgets@local')?.state === 1) {
            act('Look', () => {
                this.destroy();
                this._gallery(widget);
            });
        }
        return row;
    }

    // Wrapped text beside something else asks for one line's height, and its panel comes out too short: tell it the truth.
    _measure() {
        const scale = scaleFactor();
        for (const {row, words, text} of this._rows) {
            const beside = row.get_children().filter(a => a !== words)
                .reduce((sum, a) => sum + a.get_preferred_width(-1)[1] + BETWEEN * scale, 0);
            const width = WIDTH * scale - beside;
            text.set_size(width, text.get_preferred_height(width)[1]);
        }
        this._rows = null;
    }

    destroy() {
        this._shade?.destroy();
        this._shade = null;
    }
}
