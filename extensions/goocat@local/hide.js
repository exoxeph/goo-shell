// SPDX-License-Identifier: GPL-3.0-or-later
// Keeps the cat out of screenshots, recordings and shared screens. `away(why, on)` is called at once, before the picture.
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {InjectionManager} from 'resource:///org/gnome/shell/extensions/extension.js';
import {Signals} from './signals.js';

// everything GNOME, its own tool and other programs take pictures of the screen with
const TAKES = ['screenshot', 'screenshot_area', 'screenshot_window', 'screenshot_stage_to_content'];

export class Hide {
    _signals = new Signals();
    _shares = new Map();
    _hooks = new InjectionManager();
    _timer = 0;

    constructor(away) {
        this._away = away;
        const back = () => this._back(), before = () => this._before();
        for (const name of TAKES) {
            if (typeof Shell.Screenshot.prototype[name] !== 'function')
                continue;
            this._hooks.overrideMethod(Shell.Screenshot.prototype, name, original => function (...args) {
                before();
                // GNOME's own code awaits it, others hand in a callback
                const told = args.at(-1);
                if (typeof told === 'function') {
                    args[args.length - 1] = (...result) => {
                        back();
                        return told(...result);
                    };
                }
                const taking = original.apply(this, args);
                if (typeof taking?.finally === 'function')
                    taking.finally(back).catch(() => {});
                return taking;
            });
        }
        const ui = Main.screenshotUI;
        if (ui) {
            this._signals.on(ui, 'notify::visible', back);
            if ('screencast-in-progress' in ui || 'screencast_in_progress' in ui) {
                const film = () => away('recording', ui.screencast_in_progress);
                this._signals.on(ui, 'notify::screencast-in-progress', film);
                film();
            }
        }
        const controller = global.backend.get_remote_access_controller?.();
        if (controller)
            this._signals.on(controller, 'new-handle', (_, handle) => this._share(handle));
        const known = Main.panel.statusArea?.screenSharing?._handles;
        if (known instanceof Set)
            known.forEach(handle => this._share(handle));
    }

    _before() {
        this._away('picture', true);
        this._back(5000);       // should nobody ever hear back
    }

    // GNOME's own tool stays up until it is closed
    _back(ms = 150) {
        this._stop();
        this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            this._timer = 0;
            if (!Main.screenshotUI?.visible)
                this._away('picture', false);
            return GLib.SOURCE_REMOVE;
        });
    }

    _stop() {
        if (this._timer)
            GLib.source_remove(this._timer);
        this._timer = 0;
    }

    _share(handle) {
        if (!handle || this._shares.has(handle))
            return;
        const signals = new Signals();
        signals.on(handle, 'stopped', () => {
            signals.clear();
            this._shares.delete(handle);
            this._away('sharing', this._shares.size > 0);
        });
        this._shares.set(handle, signals);
        this._away('sharing', true);
    }

    destroy() {
        this._stop();
        this._hooks.clear();
        this._signals.clear();
        for (const signals of this._shares.values())
            signals.clear();
        this._shares.clear();
    }
}
