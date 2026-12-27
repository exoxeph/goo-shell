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
        const changed = [];
        for (const [key, title, subtitle, values] of [
            ['style', 'Animations', 'Lite: all of them as they were. Venom: wet goo, for now on the island’s panels, the GitHub panel, the dashboard, Alt+Tab, app windows, taskbar previews, the desktop pods and the top bar', ['lite', 'venom']],
            ['strength', 'Strength', 'For Reactions and Living taskbar', ['off', 'subtle', 'full']],
            ['speed', 'Speed', 'Everywhere. Light is fast, without strands, for slower computers', ['calm', 'normal', 'fast', 'light']],
        ]) {
            const row = new Adw.ComboRow({title, subtitle, model: Gtk.StringList.new(values.map(v => v[0].toUpperCase() + v.slice(1)))});
            const show = () => (row.selected = values.indexOf(settings.get_string(key)));
            show();
            row.connect('notify::selected', () => settings.set_string(key, values[row.selected]));
            changed.push(settings.connect(`changed::${key}`, show));
            group.add(row);
        }
        window.connect('close-request', () => {
            for (const id of changed)
                settings.disconnect(id);
            return false;
        });
    }
}
