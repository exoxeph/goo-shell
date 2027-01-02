// SPDX-License-Identifier: GPL-3.0-or-later
import {Widgets} from './host/manager.js';
import {Tips} from './tips.js';
import GLib from 'gi://GLib';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import {Dashboard} from './dashboard/space.js';
import {DashboardButton} from './dashboard/button.js';
import {goodbye} from './goodbye.js';
import {Grid} from './grid.js';
import {Layer} from './layer.js';
import {Looks} from './looks/looks.js';
import {Tempo} from './tempo.js';
import {toned} from './dashboard/tone.js';

export default toned(class DesktopWidgets extends Extension {
    _moved = new Set();         // onRoom()
    _used = new Set();

    enable() {
        if (this._on)           // GNOME can tell it twice to start, or to stop, when its rounds of restarts overlap
            return;
        this._on = true;
        this._settings = this.getSettings();
        this._tempo = new Tempo(this.dir);
        this._layer = new Layer((visible, covers) => this._grid.refresh(visible, covers));
        this._grid = new Grid(this, this._settings, this._layer);
        this._grid.laid.add(() => this._moved.forEach(fn => fn()));
        this._grid.used.add(id => this._used.forEach(fn => fn(id)));
        this.dashboard = new Dashboard(this._settings, this._grid);
        this._dashButton = new DashboardButton(this.dir, this.dashboard, () => this.widgets.gallery.open());
        // wallpaper and feel: Isle's wallpaper button, the grid menu and Isle Home's card use it (stateObj.looks)
        this.looks = new Looks(this._settings, () => this.openPreferences());
        this.widgets = new Widgets(this, this._grid, this._settings);
        this.looks.outline = path => this.widgets?.outline(path) ?? [];
        this.looks.order = this.widgets.order;
        // the pods may be at the other edge now, or gone
        this.looks.dress.watch(() => this._layer?.queue());
        this._tips = new Tips();
        this._goodbye = goodbye();
        if (GLib.getenv('SHOT_OUT')) {
            globalThis.__deskwidgetsTest = {
                dashboard: this.dashboard.hooks(),
                cards: () => Object.keys(this._grid.positions()),
                positions: () => this._grid.positions(),
                widgets: this.widgets,
                wifiState: () => ({...this.widgets.live.get('wifi')?.card?.status}),
                injectSamples: (...args) => this.widgets.live.get('wifi')?.card?.injectSamples(...args),
                setEditMode: enabled => this._grid.edit(enabled),
                layerOrder: () => this._layer.order(),
                looks: this.looks,
            };
        }
    }

    // ── for the cat, which lives here ───────────────────────────────────────

    /** The desktop as somewhere to live (grid.js, room()), or null while it is not there: in the dashboard, or on a shared
     *  screen. `busy`: its cards are being changed for others. */
    room() {
        const room = this._grid?.room();
        return room && {...room, busy: this.widgets.changing};
    }

    /** `moved()` is called whenever something in there moved, `used(id)` when a card was clicked in. Returns what ends that.
     *  In a round of restarts GNOME calls this add-on active while it is off: who asks then hears of it once it is on again. */
    onRoom(moved, use) {
        this._moved.add(moved);
        this._used.add(use);
        return () => this._moved.delete(moved) && this._used.delete(use);
    }

    disable() {
        if (!this._on)
            return;
        this._on = false;
        delete globalThis.__deskwidgetsTest;
        this._goodbye();
        this._goodbye = null;
        this._tempo.destroy();
        this._tempo = null;
        this._tips.destroy();
        this._tips = null;
        this.widgets.destroy();
        this.widgets = null;
        this.looks?.destroy();
        this.looks = null;
        this._dashButton?.destroy();
        this._dashButton = null;
        this.dashboard.destroy();
        this.dashboard = null;
        this._grid.destroy();
        this._layer.destroy();
        this._settings = this._layer = this._grid = null;
    }
});
