import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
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
            ['overview', 'Activities overview', 'Search and workspaces hang from the island'],
            ['island', 'Island drips', 'Goo drips from the island as it grows and shrinks'],
        ]) {
            const row = new Adw.SwitchRow({title, subtitle});
            group.add(row);
            settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
        }
    }
}
