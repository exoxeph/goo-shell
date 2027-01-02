// Save, load a stranger's file, and undo, against throwaway settings. Run by tests/profile.sh.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {apply, backupPath, changes, collect, undo} from '../extensions/goo-shell@local/pages/profile.js';
import {clean} from '../extensions/goo-shell@local/share.js';
import {settingsFor} from '../extensions/goo-shell@local/tools/keys.js';

let failed = 0;
const check = (ok, name) => {
    failed += ok ? 0 : 1;
    print(`${ok ? 'OK' : 'FAIL'} ${name}`);
};
const home = GLib.get_home_dir();
const desk = settingsFor('org.gnome.shell.extensions.deskwidgets');
const pulse = settingsFor('org.gnome.shell.extensions.codepulse');
const cat = settingsFor('org.gnome.shell.extensions.goocat');
const barFile = `${GLib.get_user_config_dir()}/barstyle`;
const read = path => new TextDecoder().decode(GLib.file_get_contents(path)[1]);
const background = new Gio.Settings({schema_id: 'org.gnome.desktop.background'});
const picture = `${home}/SecretTrip-Zanzibar.png`;
GLib.spawn_command_line_sync(`cp /usr/share/icons/hicolor/48x48/apps/org.gnome.Shell.Extensions.png ${picture}`);
if (!GLib.file_test(picture, GLib.FileTest.EXISTS)) {
    const Pixbuf = (await import('gi://GdkPixbuf')).default.Pixbuf;
    const made = Pixbuf.new(0, false, 8, 32, 32);
    made.fill(0x8b5cf6ff);
    made.savev(picture, 'png', [], []);
}
background.set_string('picture-uri', Gio.File.new_for_path(picture).get_uri());
background.set_string('picture-uri-dark', Gio.File.new_for_path(picture).get_uri());

// everything private, seeded
desk.set_string('notes-dir', `${home}/SecretNotes`);
desk.set_string('ping-target', 'secret.router.lan');
desk.set_strv('wallpaper-dirs', [`${home}/SecretPictures`]);
desk.set_string('widget-state', JSON.stringify({approvals: {secretwidget: 'abc'}, items: [
    {id: 'clock', type: 'clock', size: 'small', settings: {zone: 'Africa/Secretcity'}},
    {id: 'gh', type: 'github', size: 'large', settings: {repository: 'work/secretproject'}},
    {id: 'st', type: 'sticky', size: 'small', settings: {note: 'notes/secretplan.md'}},
]}));
desk.set_string('positions', JSON.stringify({clock: {x: 100, y: 100}}));
desk.set_string('wallpaper-looks', JSON.stringify({[picture]: {feel: '#8b5cf6'}}));
pulse.set_strv('repo-folders', [`${home}/SecretCode`]);
GLib.file_set_contents(barFile, 'capsule\n');
cat.set_strv('reminded', ['secret card']);
cat.set_boolean('reminders', false);

const states = {'deskwidgets@local': true, 'codepulse@local': true, 'barstyles@local': true};
const names = {};
const switched = [];
const setAddon = async (uuid, on) => {
    switched.push(`${on ? '+' : '-'}${uuid}`);
};

for (const withPicture of [false, true]) {
    const text = JSON.stringify(collect(states, withPicture));
    const plain = text + (withPicture ? new TextDecoder('latin1').decode(GLib.base64_decode(JSON.parse(text).wallpaper.data)) : '');
    check(!/secret/i.test(plain) && !plain.includes(home), `nothing private in the file${withPicture ? ' with its wallpaper' : ''}`);
}
const mine = collect(states, false);
check(mine.settings.goocat?.reminders === false, "the cat's switches are saved");
check(changes(clean(JSON.stringify(mine)), states, setAddon, names).length === 0, 'your own file changes nothing');

const before = {
    state: desk.get_string('widget-state'), positions: desk.get_string('positions'),
    looks: desk.get_string('wallpaper-looks'), skin: desk.get_string('widgets-skin'), places: desk.get_string('widgets-places'), capture: desk.get_strv('capture'), bar: read(barFile),
    uri: background.get_string('picture-uri'),
};
const stranger = clean(JSON.stringify({format: 'goo-shell settings', version: 1,
    addons: {'codepulse@local': false, 'evil@x': true},
    settings: {deskwidgets: {'capture': ['<Super><Shift>m'], 'notes-dir': '/tmp/evil', 'ping-target': 'evil'},
        goocat: {yarn: false, reminded: ['x']},
        codepulse: {'repo-folders': ['/']}},
    widgets: [{id: 'other', type: 'sticky', size: 'large', settings: {note: '/etc/passwd'}},
        {id: 'w', type: 'weather', size: 'small', settings: {}}],
    positions: {w: {x: 999999, y: 5}}, bar: 'bezel', colour: '#112233', approvals: {evil: '1'},
    look: {skin: 'smoke', pods: false}, wallpaper: mine.wallpaper ?? collect(states, true).wallpaper}));
const list = changes(stranger, states, setAddon, names);
list.forEach(c => print(`  would: ${c.text}`));
check(list.length >= 6, 'the changes are listed');
check(desk.get_string('widget-state') === before.state && read(barFile) === before.bar, 'listing changes nothing');
await apply(list, states, setAddon);
const state = JSON.parse(desk.get_string('widget-state'));
check(state.approvals.secretwidget === 'abc' && !state.approvals.evil, 'approvals are yours alone');
check(desk.get_string('widgets-skin') === 'smoke' && JSON.parse(desk.get_string('widgets-places')).original.clock.x === 100 &&
    JSON.parse(desk.get_string('positions')).w.y === 5, 'its places are for its look, yours are kept for yours');
check(Object.values(JSON.parse(desk.get_string('wallpaper-looks'))).some(l => l.skin === 'smoke' && l.pods === false), 'its look comes along');
check(state.items[0].settings.note === 'notes/secretplan.md', 'your note stays in your sticky widget');
check(desk.get_string('notes-dir') === `${home}/SecretNotes` && desk.get_string('ping-target') === 'secret.router.lan' &&
    pulse.get_strv('repo-folders')[0] === `${home}/SecretCode`, 'folders and addresses untouched');
check(read(barFile) === 'bezel\n' && desk.get_strv('capture')[0] === '<Super><Shift>m', 'allowed things applied');
check(cat.get_boolean('yarn') === false && cat.get_strv('reminded')[0] === 'secret card', 'cat switches applied, what it reminded of kept');
check(switched.indexOf('-deskwidgets@local') < switched.indexOf('+deskwidgets@local') &&
    switched.includes('-codepulse@local') && !switched.includes('+evil@x'), 'parts restarted around the write');
check(background.get_string('picture-uri') !== before.uri, 'wallpaper changed');

states['codepulse@local'] = false;
switched.length = 0;
await undo(states, setAddon);
check(desk.get_string('widget-state') === before.state && desk.get_string('positions') === before.positions &&
    desk.get_string('wallpaper-looks') === before.looks && read(barFile) === before.bar, 'undo puts it all back');
check(desk.get_string('widgets-skin') === before.skin && desk.get_string('widgets-places') === before.places, 'and the look');
check(JSON.stringify(desk.get_strv('capture')) === JSON.stringify(before.capture) && desk.get_user_value('capture') === null,
    'a setting you never changed goes back to unset');
check(background.get_string('picture-uri') === before.uri && switched.includes('+codepulse@local'), 'wallpaper and add-ons back');
check(!GLib.file_test(backupPath(), GLib.FileTest.EXISTS), 'nothing left to undo');
print(failed ? `FAILED ${failed}` : 'PASS profile');
