import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export default class GooShell extends Extension {
    enable() {
        // Bar Styles may load later, including after unlocking.
        this._changed = Main.extensionManager.connect('extension-state-changed',
            (_manager, extension) => {
                if (extension.uuid === 'barstyles@local')
                    this._attach();
            });
        this._attach();
    }

    _attach() {
        const menu = Main.panel.statusArea['barstyles@local']?.menu;
        if (!menu?.addAction || this._item)
            return;

        this._item = menu.addAction('Goo Shell settings...', () => this.openPreferences());
        this._item.connect('destroy', () => {
            this._item = null;
        });
    }

    disable() {
        Main.extensionManager.disconnect(this._changed);
        this._changed = 0;
        this._item?.destroy();
        this._item = null;
    }
}
