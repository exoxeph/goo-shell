// The first run of a fresh install: Everyday, Developer, or choose for yourself.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import Pango from 'gi://Pango';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {VERTICAL} from './vertical.js';
import {MODES, plan, switches} from '../modes.js';
import {settingsFor} from './keys.js';

/** Switches the parts a mode names. Nothing of yours is deleted. */
export function applyMode(mode, settings) {
    const {on, off, hidden} = plan(mode);
    const desk = settingsFor('org.gnome.shell.extensions.deskwidgets');
    desk?.set_strv('hidden-widgets', hidden);
    settings.set_string('mode', mode);
    const here = uuid => Main.extensionManager.lookup(uuid), list = name => global.settings.get_strv(`${name}-extensions`);
    for (const [name, uuids] of switches({enabled: list('enabled'), disabled: list('disabled')}, {on: on.filter(here), off: off.filter(here)}))
        global.settings.set_strv(`${name}-extensions`, uuids);
}

// A little drawing of each desktop: the island, then what sits on it.
function picture(mode) {
    const piece = (style, x, y, width, height) => new St.Widget({style_class: style, x, y, width, height});
    const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
    const canvas = new St.Widget({style_class: 'goo-picture'});
    const add = (style, ...at) => canvas.add_child(piece(style, ...at.map(v => v * scale)));
    add('goo-pic-island', 90, 0, 60, 14);
    add('goo-pic-card', 16, 30, 62, 46);
    add('goo-pic-card', 16, 84, 62, 36);
    add('goo-pic-card', 162, 30, 62, 90);
    if (mode === 'developer') {
        add('goo-pic-code', 88, 30, 64, 90);
        for (let i = 0; i < 4; i++)
            add('goo-pic-bar', 96 + i * 13, 108 - [24, 46, 34, 62][i], 8, [24, 46, 34, 62][i]);
    } else {
        add('goo-pic-card', 88, 30, 64, 40);
    }
    return canvas;
}

export class Welcome {
    /** `done(chosen)`: whether to look round now; false when you want to choose for yourself in the settings. */
    constructor(settings, done) {
        this._settings = settings;
        this._done = done;
        this._actor = this._grab = null;
    }

    open() {
        if (this._actor || Main.sessionMode.isLocked)
            return false;
        Main.overview.hide();
        const monitor = Main.layoutManager.primaryMonitor;
        const shade = this._actor = new St.Widget({style_class: 'goo-shade', reactive: true,
            layout_manager: new Clutter.BinLayout(), x: monitor.x, y: monitor.y,
            width: monitor.width, height: monitor.height});
        const panel = new St.BoxLayout({style_class: 'goo-sheet', ...VERTICAL, x_expand: true, y_expand: true,
            x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER});
        panel.add_child(new St.Label({style_class: 'goo-title', text: 'How do you use this computer?',
            x_align: Clutter.ActorAlign.CENTER}));
        const row = new St.BoxLayout({style_class: 'goo-choices'});
        for (const [mode, {title, line}] of Object.entries(MODES)) {
            const content = new St.BoxLayout({...VERTICAL, style_class: 'goo-choice-body'});
            content.add_child(picture(mode));
            content.add_child(new St.Label({style_class: 'goo-title', text: title}));
            const text = new St.Label({style_class: 'goo-hint', text: line});
            Object.assign(text.clutter_text, {line_wrap: true, ellipsize: Pango.EllipsizeMode.NONE});
            content.add_child(text);
            const button = new St.Button({style_class: 'goo-choice', can_focus: true, child: content,
                accessible_name: title});
            button.connect('clicked', () => this._finish(() => applyMode(mode, this._settings)));
            row.add_child(button);
        }
        panel.add_child(row);
        const own = new St.Button({style_class: 'goo-button', label: 'Let me choose', can_focus: true,
            x_align: Clutter.ActorAlign.CENTER});
        own.connect('clicked', () => this._finish(() => {}, false));
        panel.add_child(own);
        panel.add_child(new St.Label({style_class: 'goo-hint', x_align: Clutter.ActorAlign.CENTER,
            text: 'You can switch any time in Goo Shell settings'}));
        shade.add_child(panel);
        shade.connect('captured-event', (_, event) => {
            if (event.type() === Clutter.EventType.KEY_PRESS && event.get_key_symbol() === Clutter.KEY_Escape) {
                this._finish(() => {});
                return Clutter.EVENT_STOP;
            }
            return Clutter.EVENT_PROPAGATE;
        });
        Main.layoutManager.addTopChrome(shade);
        this._grab = Main.pushModal(shade);
        shade.grab_key_focus();
        shade.opacity = 0;
        shade.ease({opacity: 255, duration: 220, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        return true;
    }

    _finish(work, chosen = true) {
        this.destroy();
        this._settings.set_boolean('first-run', false);
        Gio.Settings.sync();
        // first: switching add-ons on and off makes GNOME start this one again as well
        this._done(chosen);
        work();
    }

    destroy() {
        if (this._grab)
            Main.popModal(this._grab);
        const actor = this._actor;
        this._grab = this._actor = null;
        if (actor) {
            Main.layoutManager.removeChrome(actor);
            actor.destroy();
        }
    }
}
