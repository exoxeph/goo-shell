// Loads a settings file, or undoes it, exactly as the settings window does.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const goo = `file://${GLib.get_user_data_dir()}/gnome-shell/extensions/goo-shell@local`;
const {apply, changes, undo} = await import(`${goo}/pages/profile.js`);
const {setAddon} = await import(`${goo}/pages/addons.js`);
const {clean} = await import(`${goo}/share.js`);
const states = {'deskwidgets@local': true};
if (ARGV[0] === 'load') {
    const file = clean(JSON.stringify({format: 'goo-shell settings', version: 1,
        widgets: [{id: 'far', type: 'weather', size: 'small', settings: {}}], positions: {far: {x: 19999, y: 100}}}));
    const list = changes(file, states, setAddon, {});
    print(list.map(c => c.text).join('; '));
    await apply(list, states, setAddon);
} else {
    await undo(states, setAddon);
}
Gio.Settings.sync();
