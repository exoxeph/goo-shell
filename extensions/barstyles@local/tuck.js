// SPDX-License-Identifier: GPL-3.0-or-later
// The bezel's notch hangs over the windows, on their tabs and buttons. While one of them is there, Isle keeps its island in the bar,
// where the frame is as black: it melts into it, the clock stays to be read. Alerts and the open island still come down.
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {ISLE} from './settings.js';

const BESIDE = 8;        // logical pixels: this near the notch a window is still under it
const STILL = 500;          // ms. Isle lays its island out again for it, 25 ms: not while a window is on its way
const KINDS = [Meta.WindowType.NORMAL, Meta.WindowType.DIALOG, Meta.WindowType.MODAL_DIALOG];

/** Whether a window is where the notch hangs: `middle` and `half` of its width, and down to `low`. */
function covered({middle, half, low, monitor}) {
    const workspace = global.workspace_manager.get_active_workspace();
    return global.get_window_actors().some(({meta_window: win}) => {
        if (!win || win.minimized || win.skip_taskbar || !KINDS.includes(win.get_window_type()) || win.get_monitor() !== monitor.index ||
            !win.located_on_workspace(workspace) || !win.showing_on_its_workspace())
            return false;
        const {x, y, width, height} = win.get_frame_rect();
        return y < low && y + height > monitor.y && x < middle + half && x + width > middle - half;
    });
}

export class Tuck {
    /** `controller` is Isle's own. */
    constructor(controller) {
        this._controller = controller;
        this.on = false;
        // what Isle asks wherever it places its island. Its own setting for it dresses the whole bar anew as well, which can be seen
        Object.defineProperty(controller, '_insideBar', {get: () => this.on, configurable: true});
        const look = () => this._soon();
        global.window_manager.connectObject('size-change', look, 'size-changed', look, 'map', look, 'minimize', look, 'unminimize', look,
            'destroy', look, 'switch-workspace', look, this);
        global.display.connectObject('restacked', look, 'grab-op-end', look, 'window-left-monitor', look, this);
        this._look(true);
    }

    /** How far the notch hangs out of the bar when it is out, in pixels of the stage. */
    get depth() {
        return this._controller._settings.get_int('notch-depth') * St.ThemeContext.get_for_stage(global.stage).scale_factor;
    }

    _soon() {
        if (this._waits)
            GLib.source_remove(this._waits);
        this._waits = GLib.timeout_add(GLib.PRIORITY_DEFAULT, STILL, () => {
            this._waits = 0;
            this._look(true);
            return GLib.SOURCE_REMOVE;
        });
    }

    /** For what no signal tells of. */
    look() {
        if (!this._waits)
            this._look(false);
    }

    _look(now) {
        const {_island: island, _presentation: shows} = this._controller, {primaryMonitor: monitor, panelBox} = Main.layoutManager;
        if (!monitor || !island)
            return;
        const beside = BESIDE * St.ThemeContext.get_for_stage(global.stage).scale_factor;
        // open, or with an alert, it is wider than the notch
        if (shows === 'compact' || !this._half)
            this._half = island._width.target / 2 + island._shoulder.target;
        const on = covered({monitor, middle: monitor.x + monitor.width / 2, half: this._half + beside, low: panelBox.y + panelBox.height + this.depth + beside});
        if (on === this.on)
            return;
        if (!now) {
            this._soon();
            return;
        }
        this.on = on;
        this._lay();
    }

    _lay() {
        this._controller._syncNotificationsRoom();
        this._controller._render();
    }

    destroy() {
        if (this._waits)
            GLib.source_remove(this._waits);
        this._waits = 0;
        global.window_manager.disconnectObject(this);
        global.display.disconnectObject(this);
        delete this._controller._insideBar;
        // a lock may have taken Isle away first
        if (this.on && Main.extensionManager.lookup(ISLE)?.stateObj?._controller === this._controller)
            this._lay();
    }
}
