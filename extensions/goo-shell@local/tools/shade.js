// A panel in the middle of the dimmed screen that has the keyboard until it is closed: the shortcut sheet, the first
// choice and the news. The tour dims the screen its own way and only borrows the pieces.
import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {VERTICAL} from './vertical.js';

export const scaleFactor = () => St.ThemeContext.get_for_stage(global.stage).scale_factor;

/** The panel itself, to be filled and given to Shade. */
export const panel = (style = '') => new St.BoxLayout({style_class: `goo-sheet ${style}`, ...VERTICAL, reactive: true,
    x_expand: true, y_expand: true, x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER});

/** Text that goes on over as many lines as it needs. */
export function wrapped(style, text = '') {
    const label = new St.Label({style_class: style, text});
    Object.assign(label.clutter_text, {line_wrap: true, ellipsize: Pango.EllipsizeMode.NONE});
    return label;
}

export function button(label, act, style = 'goo-button', more = {}) {
    const made = new St.Button({style_class: style, can_focus: true, ...label && {label}, ...more});
    made.connect('clicked', () => act(made));
    return made;
}

/** `child` in a box that scrolls once it is taller than `part` of the screen. */
export const scrolling = (child, part) => new St.ScrollView({hscrollbar_policy: St.PolicyType.NEVER, overlay_scrollbars: true, child,
    style: `max-height: ${Math.round(Main.layoutManager.primaryMonitor.height / scaleFactor() * part)}px;`});

/** Puts `actor` over everything with the keyboard, fading in; call what it returns to give the keyboard back. */
export function takeOver(actor, duration = 220) {
    Main.layoutManager.addTopChrome(actor);
    let grab = Main.pushModal(actor);
    actor.opacity = 0;
    actor.ease({opacity: 255, duration, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
    return () => {
        if (grab)
            Main.popModal(grab);
        grab = null;
    };
}

export function takeAway(actor) {
    Main.layoutManager.removeChrome(actor);
    actor.destroy();
}

export class Shade {
    /** `escape()` is called for Esc. */
    constructor(content, escape, {name = '', duration} = {}) {
        const {x, y, width, height} = Main.layoutManager.primaryMonitor;
        this.actor = new St.Widget({name, style_class: 'goo-shade', reactive: true, layout_manager: new Clutter.BinLayout(),
            x, y, width, height});
        this.actor.add_child(content);
        this.actor.connect('captured-event', (_, event) => {
            if (event.type() !== Clutter.EventType.KEY_PRESS || event.get_key_symbol() !== Clutter.KEY_Escape)
                return Clutter.EVENT_PROPAGATE;
            escape();
            return Clutter.EVENT_STOP;
        });
        Main.overview.hide();
        this.release = takeOver(this.actor, duration);
        global.focus_manager.add_group(this.actor);
    }

    destroy() {
        this.release();
        takeAway(this.actor);
    }
}
