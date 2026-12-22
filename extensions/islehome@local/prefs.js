// SPDX-License-Identifier: GPL-3.0-or-later
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

export default class Preferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const page = new Adw.PreferencesPage({title: 'Home', icon_name: 'go-home-symbolic'});
        window.add(page);
        const cards = new Adw.PreferencesGroup({
            title: 'Home cards',
            description: 'Control centre uses Music, Calendar and Notifications when their tabs are visible. Isle row follows the card choices in Isle’s Pages settings.',
        });
        page.add(cards);
        function choice(group, key, title, values, labels) {
            const row = new Adw.ComboRow({
                title, model: Gtk.StringList.new(labels),
                selected: values.indexOf(settings.get_string(key)),
            });
            group.add(row);
            row.connect('notify::selected', () => settings.set_string(key, values[row.selected]));
            const id = settings.connect('changed::' + key, () => {
                row.selected = values.indexOf(settings.get_string(key));
            });
            window.connect('close-request', () => {
                settings.disconnect(id);
                return false;
            });
        }
        choice(cards, 'layout', 'Layout', ['control-centre', 'isle-row'], ['Control centre', 'Isle row']);
        for (const [key, title, subtitle] of [
            ['controls', 'Controls', 'Six switches, volume and brightness'],
            ['weather', 'Weather', 'Open-Meteo updates every 30 minutes while Home is open'],
            ['actions', 'Actions', 'Night Light, lock and session controls'],
        ]) {
            const row = new Adw.SwitchRow({title, subtitle});
            cards.add(row);
            settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
        }

        const panel = new Adw.PreferencesGroup({title: 'Top bar'});
        page.add(panel);
        choice(panel, 'pill-click', 'Primary click on Quick Settings',
            ['island-home', 'nothing', 'gnome-menu'], ['Open Isle Home', 'Do nothing', 'Open GNOME menu']);
    }
}
