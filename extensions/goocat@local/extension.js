// SPDX-License-Identifier: GPL-3.0-or-later
import GLib from 'gi://GLib';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {TaskbarCat} from './cat.js';
import {openMenu} from './menu.js';

export default class GooCat extends Extension {
    enable() {
        this._settings = this.getSettings();
        this.cat = new TaskbarCat(this._settings, {menu: (source, low) => this._open(source, low)});
        if (GLib.getenv('SHOT_OUT'))
            globalThis.__goocatTest = this;
    }

    _open(source, low) {
        this.menu?.destroy();
        this.menu = openMenu(source, low, [
            {text: 'Nothing happened yet'},
            null,
            {text: 'Sleep for today', act: () => this.cat.hold('sleep')},
            {text: 'Cat settings…', act: () => this._openSettings()},
        ], () => (this.menu = null));
    }

    _openSettings() {
        Main.extensionManager.lookup('goo-shell@local')?.stateObj?.tools?.openSettings('home');
    }

    disable() {
        delete globalThis.__goocatTest;
        this.menu?.destroy();
        this.cat.destroy(!Main.sessionMode.isLocked);
        this.cat = null;
        this._settings = null;
    }
}
