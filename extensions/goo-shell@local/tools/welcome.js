// The first run of a fresh install: Everyday, Developer, or choose for yourself.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Shade, button, panel as makePanel, scaleFactor, wrapped} from './shade.js';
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
    const scale = scaleFactor();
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
        this._shade = null;
    }

    get _actor() {
        return this._shade?.actor ?? null;
    }

    open() {
        if (this._actor || Main.sessionMode.isLocked)
            return false;
        const panel = makePanel();
        panel.add_child(new St.Label({style_class: 'goo-title', text: 'How do you use this computer?',
            x_align: Clutter.ActorAlign.CENTER}));
        const row = new St.BoxLayout({style_class: 'goo-choices'});
        for (const [mode, {title, line}] of Object.entries(MODES)) {
            const content = new St.BoxLayout({...VERTICAL, style_class: 'goo-choice-body'});
            content.add_child(picture(mode));
            content.add_child(new St.Label({style_class: 'goo-title', text: title}));
            content.add_child(wrapped('goo-hint', line));
            row.add_child(button(null, () => this._finish(() => applyMode(mode, this._settings)), 'goo-choice',
                {child: content, accessible_name: title}));
        }
        panel.add_child(row);
        panel.add_child(button('Let me choose', () => this._finish(() => {}, false), 'goo-button',
            {x_align: Clutter.ActorAlign.CENTER}));
        panel.add_child(new St.Label({style_class: 'goo-hint', x_align: Clutter.ActorAlign.CENTER,
            text: 'You can switch any time in Goo Shell settings'}));
        this._shade = new Shade(panel, () => this._finish(() => {}));
        this._actor.grab_key_focus();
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
        this._shade?.destroy();
        this._shade = null;
    }
}
