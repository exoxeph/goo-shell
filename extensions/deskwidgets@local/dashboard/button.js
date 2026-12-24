// SPDX-License-Identifier: GPL-3.0-or-later
// The top-bar button that opens and closes the dashboard (a board icon: three columns of cards). It has no menu of its
// own: a click just pours the dashboard out of the island or drains it back. It looks pressed while the dashboard is open.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

const ID = 'deskwidgets-dashboard';

export class DashboardButton {
    constructor(dir, dashboard, gallery) {
        this._button = new PanelMenu.Button(0.5, 'Dashboard', true);
        this._button.add_child(new St.Icon({
            gicon: Gio.FileIcon.new(dir.get_child('icons').get_child('dashboard-symbolic.svg')),
            style_class: 'system-status-icon',
        }));
        this._button.accessible_name = 'Dashboard: notes and board';
        const toggle = (_actor, event) => {
            if (event?.get_button() === 3)
                gallery();
            else
                dashboard.toggle();
            return Clutter.EVENT_STOP;
        };
        this._button.connect('button-press-event', toggle);
        this._button.connect('touch-event', (_, event) =>
            event.type() === Clutter.EventType.TOUCH_BEGIN ? toggle() : Clutter.EVENT_PROPAGATE);
        this._button.connect('key-press-event', (_, event) =>
            [Clutter.KEY_Return, Clutter.KEY_KP_Enter, Clutter.KEY_space].includes(event.get_key_symbol())
                ? toggle() : Clutter.EVENT_PROPAGATE);
        this._button.connect('destroy', () => {
            this._button = null;
        });
        // next to the other status icons, on the left of the right-hand group (where the GitHub button sits)
        Main.panel.addToStatusArea(ID, this._button, 1, 'right');
        dashboard.onState = open => this.setActive(open);
    }

    setActive(open) {
        if (open)
            this._button?.add_style_pseudo_class('active');
        else
            this._button?.remove_style_pseudo_class('active');
    }

    destroy() {
        this._button?.destroy();
        this._button = null;
    }
}
