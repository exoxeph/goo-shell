// SPDX-License-Identifier: GPL-3.0-or-later
import GObject from 'gi://GObject';
import GLib from 'gi://GLib';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import {Dashboard} from './dashboard/space.js';
import {DashboardButton} from './dashboard/button.js';
import {Grid} from './grid.js';
import {Layer} from './layer.js';
import {Wifi} from './cards/wifi.js';
import {UpdatesCard} from './cards/updates.js';
import {Looks} from './looks/looks.js';

export default class DesktopWidgets extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._layer = new Layer((visible, covers) => this._grid.refresh(visible, covers));
        this._grid = new Grid(this, this._settings, this._layer);
        this.dashboard = new Dashboard(this._settings, this._grid);
        this._dashButton = new DashboardButton(this.dir, this.dashboard);
        // wallpaper and feel: Isle's wallpaper button, the grid menu and Isle Home's card use it (stateObj.looks)
        this.looks = new Looks(this._settings, () => this.openPreferences());
        this._ids = ['wifi-enabled', 'updates-enabled'].map(key =>
            this._settings.connect('changed::' + key, () => this._sync()));
        this._sync();
        if (GLib.getenv('SHOT_OUT')) {
            globalThis.__deskwidgetsTest = {
                dashboard: this.dashboard.hooks(),
                cards: () => Object.keys(this._grid.positions()),
                positions: () => this._grid.positions(),
                wifiState: () => ({...this._wifi?.status}),
                injectSamples: (...args) => this._wifi?.injectSamples(...args),
                setEditMode: enabled => this._grid.edit(enabled),
                layerOrder: () => this._layer.order(),
                looks: this.looks,
            };
        }
    }

    _sync() {
        if (this._settings.get_boolean('wifi-enabled')) {
            if (!this._wifi) {
                this._wifi = new Wifi(this._settings);
                this._grid.add('wifi', this._wifi);
            }
        } else {
            this._grid.remove('wifi');
            this._wifi = null;
        }
        if (this._settings.get_boolean('updates-enabled')) {
            if (!this._updates) {
                this._updates = new UpdatesCard({openSettings: () => this.openPreferences()});
                this._grid.add('updates', this._updates);
            }
        } else {
            this._grid.remove('updates');
            this._updates = null;
        }
    }

    disable() {
        delete globalThis.__deskwidgetsTest;
        for (const id of this._ids)
            GObject.signal_handler_disconnect(this._settings, id);
        this.looks?.destroy();
        this.looks = null;
        this._dashButton?.destroy();
        this._dashButton = null;
        this.dashboard.destroy();
        this.dashboard = null;
        this._grid.destroy();
        this._layer.destroy();
        this._settings = this._wifi = this._updates = this._layer = this._grid = null;
    }
}
