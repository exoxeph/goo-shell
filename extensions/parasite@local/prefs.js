import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

export default class Preferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const page = new Adw.PreferencesPage({title: 'Goo', icon_name: 'preferences-desktop-effects-symbolic'});
        window.add(page);
        const group = new Adw.PreferencesGroup();
        page.add(group);
        for (const [key, title, subtitle] of [
            ['menus', 'Menus', 'Top-bar and taskbar menus grow out of their button'],
            ['switcher', 'Alt+Tab and pickers', 'The app switcher and similar pickers hang from the island'],
            ['dialogs', 'Dialogs', 'Pop-up questions like Run or Log out hang from the island'],
            ['windows', 'Windows', 'Goo seeps from window edges as apps open and close'],
            ['island', 'Island drips', 'Goo drips from the island as it grows and shrinks'],
            ['reactions', 'Reactions', 'The island reaches, swallows and recoils as things happen'],
            ['taskbar', 'Living taskbar', 'Apps bud out of the taskbar and sink back in'],
        ]) {
            const row = new Adw.SwitchRow({title, subtitle});
            group.add(row);
            settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
        }
        const levels = ['off', 'subtle', 'full'];
        const row = new Adw.ComboRow({title: 'Strength', subtitle: 'For Reactions and Living taskbar',
            model: Gtk.StringList.new(['Off', 'Subtle', 'Full'])});
        const show = () => (row.selected = levels.indexOf(settings.get_string('strength')));
        show();
        row.connect('notify::selected', () => settings.set_string('strength', levels[row.selected]));
        const changed = settings.connect('changed::strength', show);
        window.connect('close-request', () => {
            settings.disconnect(changed);
            return false;
        });
        group.add(row);
    }
}
