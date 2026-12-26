import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as Updates from './updates.js';
import {UpdateButton} from './button.js';
import {Tools} from './tools/tools.js';
import {toned} from './tools/tone.js';

export default toned(class GooShell extends Extension {
    enable() {
        if (this._on)           // GNOME can tell it twice to start, or to stop, when its rounds of restarts overlap
            return;
        this._on = true;
        // Bar Styles may load later, including after unlocking.
        this._changed = Main.extensionManager.connect('extension-state-changed',
            (_manager, extension) => {
                if (extension.uuid === 'barstyles@local')
                    this._attach();
            });
        this._attach();

        this._settings = this.getSettings(Updates.SCHEMA);
        this._session = new Soup.Session({timeout: 15});
        this._cancel = new Gio.Cancellable();
        this._switched = [
            this._settings.connect('changed::check-updates', () => this._look()),
            this._settings.connect('changed::latest-version', () => this._show()),
        ];
        this._show();
        this.tools = new Tools(this, this._settings);
        // Not at once: the network is often not up yet at login.
        this._wait(60);
    }

    get _installed() {
        return Updates.installedVersion(this.dir, this.metadata['version-name']);
    }

    // An hourly look at the clock: a day counts through sleep, and a failed check is retried an hour later.
    _wait(seconds) {
        this._timer = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, seconds, () => {
            this._wait(3600);
            this._look();
            return GLib.SOURCE_REMOVE;
        });
    }

    async _look() {
        const settings = this._settings;
        const cancel = this._cancel;
        // What an earlier check found shows right away, before asking again.
        this._show();
        if (!settings.get_boolean('check-updates') ||
            Updates.now() - settings.get_int64('last-checked') < Updates.EVERY_S)
            return;
        try {
            await Updates.check(settings, this._session, cancel);
        } catch (error) {
            if (!cancel.is_cancelled())
                console.debug(`goo-shell: could not look for an update: ${error.message}`);
        }
    }

    // The icon is there exactly while the latest release is newer than the copy on disk.
    _show() {
        const latest = this._settings.get_string('latest-version');
        const installed = this._installed;
        const wanted = this._settings.get_boolean('check-updates') && Updates.isNewer(latest, installed);
        if (this._update && (!wanted || this._update.latest !== latest)) {
            this._update.destroy();
            this._update = null;
            GLib.source_remove(this._watch);
            this._watch = 0;
        }
        if (!wanted || this._update)
            return;
        this._update = new UpdateButton(latest, installed, this._session);
        // Only while the icon shows: gone as soon as the new files are in place.
        this._watch = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, 5, () => {
            this._show();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _attach() {
        const menu = Main.panel.statusArea['barstyles@local']?.menu;
        if (!menu?.addAction || this._item)
            return;

        this._item = menu.addAction('Goo Shell settings...', () => this.openPreferences());
        this._item.connect('destroy', () => {
            this._item = null;
        });

        const line = this._version = new PopupMenu.PopupMenuItem('', {reactive: false, can_focus: false});
        line.label.add_style_class_name('goo-version');
        const name = () => (line.label.text = `Version ${this._installed}`);
        name();
        // Read again at every opening, so an update shows without logging out.
        const opened = menu.connect('open-state-changed', (_, open) => open && name());
        line.connect('destroy', () => {
            menu.disconnect(opened);
            this._version = null;
        });
        menu.addMenuItem(line);
    }

    disable() {
        if (!this._on)
            return;
        this._on = false;
        this.tools.destroy();
        this.tools = null;
        GLib.source_remove(this._timer);
        this._cancel.cancel();
        this._session.abort();
        for (const id of this._switched)
            this._settings.disconnect(id);
        if (this._watch)
            GLib.source_remove(this._watch);
        this._update?.destroy();
        this._timer = this._watch = 0;
        this._switched = this._update = this._settings = this._session = this._cancel = null;
        Main.extensionManager.disconnect(this._changed);
        this._changed = 0;
        this._item?.destroy();
        this._version?.destroy();
        this._item = null;
    }
});
