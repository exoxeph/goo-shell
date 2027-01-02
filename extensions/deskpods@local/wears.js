// SPDX-License-Identifier: GPL-3.0-or-later
// What the desktop wears (deskwidgets, looks/dress.js), for everyone who has to look like it: Original where that is not there.
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const WIDGETS = 'deskwidgets@local';
const NOTHING = Object.freeze({skin: 'original', pods: true, side: 'left', quiet: false, colors: null, glass: null});
const PATIENCE = 1500;

export class Wears {
    /** {skin, pods, side, quiet, colors, glass}; null until it is known, which takes a moment when everything starts. */
    now = null;

    /** `fn(now)` as soon as it is known, and whenever it changes. */
    constructor(fn) {
        this._fn = fn;
        this._watch = Main.extensionManager.connect('extension-state-changed', (_, {uuid}) => uuid === WIDGETS && this._find());
        this._find();
        if (this.now)
            return;
        if (Main.extensionManager.lookup(WIDGETS) && global.settings.get_strv('enabled-extensions').includes(WIDGETS))
            this._wait = GLib.timeout_add(GLib.PRIORITY_DEFAULT, PATIENCE, () => {
                this._wait = 0;
                if (!this.now)
                    this._tell(NOTHING);
                return GLib.SOURCE_REMOVE;
            });
        else
            this._tell(NOTHING);
    }

    _find() {
        const there = Main.extensionManager.lookup(WIDGETS), dress = there?.state === 1 ? there.stateObj?.looks?.dress : null;
        if (dress === this._dress)
            return;
        this._stop?.();
        [this._dress, this._stop] = [dress, null];
        if (dress)
            this._stop = dress.watch(now => this._tell(now));
        else if (this.now)
            this._tell(NOTHING);
    }

    _tell(now) {
        if (now === this.now)
            return;
        this.now = now;
        this._fn(now);
    }

    destroy() {
        this._fn = () => {};
        Main.extensionManager.disconnect(this._watch);
        this._stop?.();
        if (this._wait)
            GLib.Source.remove(this._wait);
        this._wait = 0;
    }
}
