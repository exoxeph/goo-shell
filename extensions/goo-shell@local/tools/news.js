// What an update brought, once, on a panel like the others.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import Pango from 'gi://Pango';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {VERTICAL} from './vertical.js';
import {newsSince} from '../whatsnew.js';

const SIZE = 40, WIDTH = 560, BETWEEN = 14;      // css px

// The cat's own drawing, read from its folder: it need not be switched on for its picture.
async function catPicture(bin, scale) {
    const dir = Main.extensionManager.lookup('goocat@local')?.dir;
    if (!dir)
        return;
    const load = file => import(dir.resolve_relative_path(file).get_uri());
    const [{picture, WIDE, FLOOR}, {HOLDS}, {LOOKS}] = await Promise.all(['figure.js', 'perch.js', 'cat/draw.js'].map(load));
    if (!bin.get_stage())
        return;
    // the drawing has room around it for jumps; here only the cat counts
    const unit = 0.72 * scale, cat = picture(() => HOLDS.sit, () => LOOKS.ink, unit), size = SIZE * scale;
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

    /** False when there is nothing to tell or nobody to tell it to. */
    open(seen, running) {
        const items = newsSince(seen, running);
        if (this._actor || Main.sessionMode.isLocked || !items.length)
            return false;
        Main.overview.hide();
        const monitor = Main.layoutManager.primaryMonitor;
        const shade = this._actor = new St.Widget({name: 'gooNews', style_class: 'goo-shade', reactive: true, layout_manager: new Clutter.BinLayout(),
            x: monitor.x, y: monitor.y, width: monitor.width, height: monitor.height});
        const panel = new St.BoxLayout({style_class: 'goo-sheet goo-news', ...VERTICAL, x_expand: true, y_expand: true,
            x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER});
        panel.add_child(new St.Label({style_class: 'goo-title', text: `New in Goo Shell ${running}`}));
        this._rows = [];
        const list = new St.BoxLayout({...VERTICAL, style_class: 'goo-news-list'});
        for (const item of items)
            list.add_child(this._row(item));
        // someone who skipped a few releases has more to read than fits
        const scroll = new St.ScrollView({hscrollbar_policy: St.PolicyType.NEVER, overlay_scrollbars: true, child: list,
            style: `max-height: ${Math.round(monitor.height / St.ThemeContext.get_for_stage(global.stage).scale_factor * 0.7)}px;`});
        panel.add_child(scroll);
        const buttons = new St.BoxLayout({style_class: 'goo-buttons', x_align: Clutter.ActorAlign.END});
        const button = (label, act, style) => {
            const b = new St.Button({label, style_class: style, can_focus: true});
            b.connect('clicked', act);
            buttons.add_child(b);
            return b;
        };
        button('Show me', () => {
            this.destroy();
            this._tour(items.map(i => i.step).filter(Boolean));
        }, 'goo-button');
        const ok = button('Got it', () => this.destroy(), 'goo-button goo-primary');
        panel.add_child(buttons);
        shade.add_child(panel);
        shade.connect('captured-event', (_, event) => {
            if (event.type() !== Clutter.EventType.KEY_PRESS || event.get_key_symbol() !== Clutter.KEY_Escape)
                return Clutter.EVENT_PROPAGATE;
            this.destroy();
            return Clutter.EVENT_STOP;
        });
        Main.layoutManager.addTopChrome(shade);
        this._measure();
        this._grab = Main.pushModal(shade);
        global.focus_manager.add_group(panel);
        ok.grab_key_focus();
        shade.opacity = 0;
        shade.ease({opacity: 255, duration: 220, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        return true;
    }

    _row({title, line, icon, cat, turnOn, widget}) {
        const row = new St.BoxLayout({style_class: 'goo-news-row'});
        const bin = new St.Bin({style_class: 'goo-news-icon', style: `width: ${SIZE}px; height: ${SIZE}px;`,
            y_align: Clutter.ActorAlign.CENTER});
        row.add_child(bin);
        const own = widget && Main.extensionManager.lookup('deskwidgets@local')?.dir?.resolve_relative_path(`icons/widgets/${widget}-symbolic.svg`);
        if (cat)
            catPicture(bin, St.ThemeContext.get_for_stage(global.stage).scale_factor).catch(e => console.debug(`goo-shell: no cat picture: ${e.message}`));
        else
            bin.set_child(new St.Icon({icon_size: 20, ...own?.query_exists(null) ? {gicon: new Gio.FileIcon({file: own})} : {icon_name: icon}}));
        const words = new St.BoxLayout({...VERTICAL, x_expand: true, y_align: Clutter.ActorAlign.CENTER, style_class: 'goo-news-words'});
        words.add_child(new St.Label({style_class: 'goo-news-title', text: title}));
        const text = new St.Label({style_class: 'goo-tour-text', text: line});
        Object.assign(text.clutter_text, {line_wrap: true, ellipsize: Pango.EllipsizeMode.NONE});
        words.add_child(text);
        row.add_child(words);
        this._rows.push({row, words, text});
        const act = (label, work) => {
            const b = new St.Button({label, style_class: 'goo-button', can_focus: true, y_align: Clutter.ActorAlign.CENTER});
            b.connect('clicked', () => work(b));
            row.add_child(b);
        };
        const ext = turnOn && Main.extensionManager.lookup(turnOn);
        if (ext && ext.state !== 1) {
            act('Turn on', b => {
                b.label = 'Starting…';
                b.reactive = b.can_focus = false;
                Main.extensionManager.connectObject('extension-state-changed', (_, {uuid, state}) => {
                    if (uuid !== turnOn || ![1, 3].includes(state))         // running, failed
                        return;
                    b.label = state === 1 ? 'On' : 'Did not start';
                    if (state === 1)
                        b.add_style_class_name('goo-done');
                }, b);
                Main.extensionManager.enableExtension(turnOn);
            });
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
        const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        for (const {row, words, text} of this._rows) {
            const beside = row.get_children().filter(a => a !== words)
                .reduce((sum, a) => sum + a.get_preferred_width(-1)[1] + BETWEEN * scale, 0);
            const width = WIDTH * scale - beside;
            text.set_size(width, text.get_preferred_height(width)[1]);
        }
        this._rows = null;
    }

    destroy() {
        const actor = this._actor;
        if (!actor)
            return;
        this._actor = null;
        Main.popModal(this._grab);
        this._grab = null;
        Main.layoutManager.removeChrome(actor);
        actor.destroy();
    }
}
