import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';
import St from 'gi://St';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';
import * as Updates from './updates.js';

export default class GooShell extends Extension {
    enable() {
        // Bar Styles may load later, including after unlocking.
        this._changed = Main.extensionManager.connect('extension-state-changed',
            (_manager, extension) => {
                if (extension.uuid === 'barstyles@local')
                    this._attach();
            });
        this._attach();

        this._settings = this.getSettings();
        this._session = new Soup.Session({timeout: 15});
        this._cancel = new Gio.Cancellable();
        this._switched = this._settings.connect('changed::check-updates', () => this._look());
        // Not at once: the network is often not up yet at login.
        this._wait(60);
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
        if (!settings.get_boolean('check-updates'))
            return;
        let latest = settings.get_string('latest-version');
        if (Updates.now() - settings.get_int64('last-checked') >= Updates.EVERY_S) {
            try {
                latest = await Updates.check(settings, this._session, cancel);
            } catch (error) {
                if (!cancel.is_cancelled())
                    console.debug(`goo-shell: could not look for an update: ${error.message}`);
                return;
            }
        }
        if (cancel.is_cancelled() || latest === settings.get_string('update-shown') ||
            !Updates.isNewer(latest, this.metadata['version-name']))
            return;
        settings.set_string('update-shown', latest);
        this._announce(latest);
    }

    _announce(latest) {
        this._source?.destroy();
        const source = this._source = new MessageTray.Source({title: 'Goo Shell',
            iconName: 'software-update-available-symbolic'});
        source.connect('destroy', () => {
            if (this._source === source)
                this._source = null;
        });
        Main.messageTray.add(source);
        const notification = new MessageTray.Notification({source, title: `Goo Shell ${latest} is out`,
            body: 'Copy the update command, run it in a terminal, then log out and back in.'});
        notification.addAction('Copy command', () =>
            St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, Updates.COMMAND));
        notification.addAction('What’s new', () => Gio.AppInfo.launch_default_for_uri(
            Updates.notesUrl(latest), global.create_app_launch_context(0, -1)));
        source.addNotification(notification);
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
        GLib.source_remove(this._timer);
        this._cancel.cancel();
        this._session.abort();
        this._settings.disconnect(this._switched);
        this._source?.destroy();
        this._timer = this._switched = 0;
        this._source = this._settings = this._session = this._cancel = null;
        Main.extensionManager.disconnect(this._changed);
        this._changed = 0;
        this._item?.destroy();
        this._item = null;
    }
}
