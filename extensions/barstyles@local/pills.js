// SPDX-License-Identifier: GPL-3.0-or-later
// The bar look of config/dconf (a see-through bar, an icon to a dark pill) is Open Bar's work. It has no version for
// GNOME 50 and later, so where it is switched on but GNOME cannot load it, the same look is worn from our own stylesheet.
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {PACKAGE_VERSION} from 'resource:///org/gnome/shell/misc/config.js';
import {ExtensionState} from 'resource:///org/gnome/shell/misc/extensionUtils.js';

const UUID = 'openbar@neuromorph', STYLE = 'barstyles-pills';

function wanted() {
    if (!global.settings.get_strv('enabled-extensions').includes(UUID) ||
        global.settings.get_strv('disabled-extensions').includes(UUID))
        return false;
    const bar = Main.extensionManager.lookup(UUID);
    // not installed at all counts too, where there is no version of it to install
    return bar ? [ExtensionState.OUT_OF_DATE, ExtensionState.ERROR].includes(bar.state) : parseInt(PACKAGE_VERSION) >= 50;
}

export class Pills {
    constructor() {
        this._aside = false;
        const sync = () => this._sync();
        Main.extensionManager.connectObject('extension-state-changed', (_, extension) => {
            if (extension.uuid === UUID)
                sync();
        }, this);
        global.settings.connectObject('changed::enabled-extensions', sync, 'changed::disabled-extensions', sync, this);
        sync();
    }

    /** While there is no top bar of its own (Main.panel is then a taskbar), nothing is styled. */
    set aside(aside) {
        if (aside === this._aside)
            return;
        this._aside = aside;
        this._sync();
    }

    _sync() {
        const wear = !this._aside && wanted();
        if (wear === this.worn)
            return;
        this.worn = wear;
        for (const actor of [Main.layoutManager.panelBox, Main.panel])
            actor[wear ? 'add_style_class_name' : 'remove_style_class_name'](STYLE);
    }

    destroy() {
        Main.extensionManager.disconnectObject(this);
        global.settings.disconnectObject(this);
        for (const actor of [Main.layoutManager.panelBox, Main.panel])
            actor.remove_style_class_name(STYLE);
    }
}
