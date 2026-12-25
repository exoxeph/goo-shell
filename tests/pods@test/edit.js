// Renaming, the Trash and Undo, with a real pointer and keyboard, on throwaway files.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {layout} from './folds.js';

export async function edit({win, k, out, wait, read, check, shot, note}) {
    const backend = Clutter.get_default_backend?.() ?? global.stage.get_context().get_backend();
    const seat = backend.get_default_seat();
    const pointer = seat.create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const keyboard = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
    const now = GLib.get_monotonic_time;
    const a = win.get_frame_rect();
    const height = a.height / k;
    const home = GLib.get_home_dir();
    const doc = () => JSON.parse(read(GLib.get_user_config_dir() + '/goo-shell/pods.json'));
    const items = id => doc().pods.find(p => p.id === id).items.map(u => decodeURIComponent(u.replace(`file://${home}/`, '')));
    const has = path => GLib.file_test(`${home}/${path}`, GLib.FileTest.EXISTS);
    const text = () => read(out + '/shell.log');
    const click = async (x, y, button = Clutter.BUTTON_PRIMARY) => {
        pointer.notify_absolute_motion(now(), a.x + x * k, a.y + y * k);
        await wait(120);
        pointer.notify_button(now(), button, Clutter.ButtonState.PRESSED);
        await wait(50);
        pointer.notify_button(now(), button, Clutter.ButtonState.RELEASED);
    };
    // where the helper last said this button or entry is
    const at = name => {
        const line = text().split('\n').findLast(l => l.startsWith('PODS at ') && l.split(' ').slice(4).join(' ') === name);
        if (!line) throw Error('not on screen: ' + name);
        return line.split(' ').slice(2, 4).map(Number);
    };
    const press = async (name, button) => { await click(...at(name), button); await wait(1500); };
    const menu = name => press(name, Clutter.BUTTON_SECONDARY);
    const key = async (sym, held) => {
        if (held) keyboard.notify_keyval(now(), held, Clutter.KeyState.PRESSED);
        keyboard.notify_keyval(now(), sym, Clutter.KeyState.PRESSED);
        keyboard.notify_keyval(now() + 1000, sym, Clutter.KeyState.RELEASED);
        if (held) keyboard.notify_keyval(now() + 2000, held, Clutter.KeyState.RELEASED);
        await wait(60);
    };
    const type = async word => { for (const c of word) await key(c.charCodeAt(0)); };
    const open = async i => {
        await click(600, 600);
        await wait(1200);
        const pods = doc().pods;
        await click(16, layout(height, pods.length, 0)[pods.findIndex(p => p.id === i)].y);
        await wait(2000);
    };
    const enter = async () => { await key(Clutter.KEY_Return); await wait(1700); };

    await open('kit');
    await shot('edit-1-open');
    await menu('agenda.txt');
    await shot('edit-2-menu');
    await key(Clutter.KEY_Escape);
    await wait(600);
    check(text().split('PODS closed').length === 1, 'Escape closes the menu, not the pod');
    await menu('agenda.txt');
    await press('Rename');
    await shot('edit-3-rename');
    // only the stem is selected: typing keeps the ending
    await type('taken');
    await enter();
    await shot('edit-4-taken');
    check(has('Desktop/agenda.txt') && read(`${home}/Desktop/taken.txt`) === 'taken\n', 'a taken name is refused, nothing overwritten');
    await key(Clutter.KEY_a, Clutter.KEY_Control_L);
    await type('x/y');
    await enter();
    check(has('Desktop/agenda.txt'), 'a slash is refused');
    await key(Clutter.KEY_a, Clutter.KEY_Control_L);
    await key(Clutter.KEY_Delete);
    await enter();
    check(has('Desktop/agenda.txt'), 'empty is refused, and Delete in the field only edits');
    await type('minutes.png');
    await enter();
    check(has('Desktop/minutes.png') && !has('Desktop/agenda.txt'), 'renamed on disk');
    check(items('kit')[0] === 'Desktop/minutes.png', 'same place in the same pod');
    await wait(1200);
    const d = doc();
    check(d.pods.length === 4 && !d.pods.some(p => p.id !== 'kit' && p.items?.some(u => u.includes('minutes'))) &&
        d.seen.some(u => u.endsWith('/minutes.png')) && !d.seen.some(u => u.endsWith('/agenda.txt')), 'not sorted again as new');
    await shot('edit-5-renamed');
    await press('Holiday');
    await key(Clutter.KEY_F2);
    await wait(1400);
    await type('Voyage');
    await enter();
    check(has('Desktop/Voyage/inside.txt') && items('kit').includes('Desktop/Voyage') &&
        items('kit').includes('Desktop/Voyage/inside.txt'), 'F2 on a folder: what is inside follows');

    await menu('Fixture App');
    await shot('edit-6-launcher');
    await key(Clutter.KEY_Escape);
    await wait(600);
    await press('Calculator');
    await key(Clutter.KEY_Delete);
    await wait(1500);
    await shot('edit-7-app');
    check(items('kit').length === 7, 'an installed app is not trashed');
    await press('stuck.txt');
    await key(Clutter.KEY_Delete);
    await wait(3000);
    await shot('edit-8-refused');
    check(has('Locked/stuck.txt') && items('kit').includes('Locked/stuck.txt'), 'a refused trash leaves the file and its place');

    await menu('minutes.png');
    await press('Move to Trash');
    await wait(1200);
    await shot('edit-9-trashed');
    check(!has('Desktop/minutes.png') && has('data/Trash/files/minutes.png') &&
        !doc().pods.some(p => p.items?.some(u => u.includes('minutes'))), 'trashed from the menu');
    await key(Clutter.KEY_Delete);
    await wait(1500);
    check(items('kit').length === 6 && has('Downloads/notes.txt'), 'a second Delete takes nothing else');
    await press('Undo');
    await wait(1200);
    await shot('edit-10-undone');
    check(has('Desktop/minutes.png') && !has('data/Trash/files/minutes.png') && !has('data/Trash/info/minutes.png.trashinfo') &&
        items('kit')[0] === 'Desktop/minutes.png' && doc().pods.length === 4 &&
        !doc().pods[1].items.some(u => u.includes('minutes')), 'Undo puts file and place back');

    // Undo must not land on a new file with the old name
    await menu('minutes.png');
    await press('Move to Trash');
    await wait(1200);
    GLib.file_set_contents(`${home}/Desktop/minutes.png`, 'newcomer');
    await press('Undo');
    await wait(1200);
    await shot('edit-11-undo-refused');
    check(read(`${home}/Desktop/minutes.png`) === 'newcomer' && has('data/Trash/files/minutes.png'), 'Undo never overwrites');
    // put the fixture right by hand for the count at the end
    GLib.unlink(`${home}/Desktop/minutes.png`);
    GLib.spawn_command_line_sync(`mv ${home}/data/Trash/files/minutes.png ${home}/Desktop/minutes.png`);
    GLib.unlink(`${home}/data/Trash/info/minutes.png.trashinfo`);
    await wait(1500);

    await open('downloads');
    await press('notes.txt');
    await key(Clutter.KEY_F2);
    await wait(1400);
    await type('words');
    await enter();
    check(has('Downloads/words.txt') && items('kit').includes('Downloads/words.txt'), 'renamed in a folder pod, the collection follows');
    await shot('edit-12-folder');
    await open('desktop-documents');
    await press('plans.md');
    await key(Clutter.KEY_Delete, Clutter.KEY_Shift_L);
    await wait(1500);
    check(has('Desktop/plans.md'), 'Shift+Delete does nothing');
    await key(Clutter.KEY_Delete);
    await wait(2500);
    await shot('edit-13-delete');
    check(!has('Desktop/plans.md') && has('data/Trash/files/plans.md') &&
        items('desktop-documents').every(u => !u.includes('plans')), 'Delete key moves to the Trash');
    await wait(1500);
    const samples = () => text().match(/PODS frames \d+ snapshots \d+/g);
    const before = samples();
    await wait(1700);
    check(samples().length > before.length && samples().at(-1) === before.at(-1), 'at rest with the notice showing');
    await click(600, 600);
    await wait(1200);
    await click(16, layout(height, doc().pods.length, 0)[0].y, Clutter.BUTTON_SECONDARY);
    await wait(1500);
    await shot('edit-14-pod-menu');
    await press('Use desktop icons instead');
    await shot('edit-15-icons');
    Main.extensionManager.connect('extension-state-changed', (_, e) => note(`  ${e.uuid} is ${e.state}, enabled ${global.settings.get_strv('enabled-extensions')}`));
    await press('Use desktop icons');
    const state = id => Main.extensionManager.lookup(id)?.state;
    if (state('zorin-desktop-icons@zorinos.com')) {
        for (let i = 0; i < 100 && state('deskpods@local') === 1; i++) await wait(100);
        check(state('zorin-desktop-icons@zorinos.com') === 1 && state('deskpods@local') !== 1, 'switched to icons from inside a pod');
    } else {
        check(state('deskpods@local') === 1, 'pods stay on when there are no icons to switch to');
    }
    await wait(1500);
    await shot('edit-16-switched');
    note('PASS edit done');
}
