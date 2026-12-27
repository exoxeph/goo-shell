// The dashboard with a real keyboard and touchpad: the board's keys, Esc one level at a time, swiping, and the lock
// screen taking the keyboard over while the dashboard or the capture box is open.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const CODES = {esc: 1, enter: 28, a: 30, f2: 60, up: 103, left: 105, right: 106, down: 108};

export async function realkeys({note, wait, shot, out}) {
    const check = (ok, name) => note((ok ? 'PASS ' : 'FAIL ') + name);
    const d = globalThis.__deskwidgetsTest.dashboard;
    const [keyboard, pointer] = globalThis._shotTestDevices;
    const now = () => GLib.get_monotonic_time();
    const key = async name => {
        keyboard.notify_key(now(), CODES[name], Clutter.KeyState.PRESSED);
        await wait(40);
        keyboard.notify_key(now(), CODES[name], Clutter.KeyState.RELEASED);
        await wait(600);
    };
    const swipe = async (dx, dy) => {
        for (let i = 0; i < 6; i++) {
            pointer.notify_scroll_continuous(now(), dx, dy, Clutter.ScrollSource.FINGER, Clutter.ScrollFinishFlags.NONE);
            await wait(16);
        }
        await wait(900);
    };
    const within = (actor, name) => {
        for (; actor; actor = actor.get_parent()) if (actor.name === name) return true;
        return false;
    };
    const root = `${out}/notes-${GLib.uuid_string_random()}`;
    const file = () => new TextDecoder().decode(GLib.file_get_contents(`${root}/inbox.md`)[1]);
    d.setNotesDir(root);
    d.open();
    await wait(2000);
    d.page(0);
    for (let i = 1; i <= 30; i++) d.addCard('Todo', `Card ${i}`);
    await wait(500);
    const b = d.board();
    const todo = b.columns.findIndex(c => c.name === 'Todo');
    b.index = todo;
    b.id = b.columns[todo].items.find(c => c.text === 'Card 2').id;
    b.focus();
    const text = () => b.find(b.id) && b.columns.flatMap(c => c.items).find(c => c.id === b.id)?.text;

    const first = text();
    await key('down');
    const second = text();
    check(second && second !== first, `down moves to the next card: ${first}, ${second}`);
    await key('up');
    check(text() === first, 'up moves back');
    await key('right');
    check(b.index === todo + 1, 'right moves to the next column');
    await key('left');
    check(b.index === todo, 'left moves back');
    b.id = b.columns[todo].items.find(c => c.text === 'Card 2').id;
    b.focus();
    await key('f2');
    check(b.editing && global.stage.get_key_focus() instanceof Clutter.Text, 'F2 edits the card');
    await key('esc');
    check(!b.drawer && d.isOpen(), 'Esc closes the editor only');
    b.focus();
    await key('enter');
    check(b.drawer && !b.editing, 'Enter shows the card');
    await key('esc');
    check(!b.drawer && d.isOpen(), 'Esc closes the card only');

    // the touchpad, over the first column
    const lane = b.lanes[todo], [x, y] = lane.get_transformed_position(), [w, h] = lane.get_transformed_size();
    pointer.notify_absolute_motion(now(), x + w / 2, y + h / 2);
    await wait(300);
    const scrolls = [];
    const find = a => { if (a.vadjustment) scrolls.push(a.vadjustment); a.get_children().forEach(find); };
    find(b.actor);
    const at = () => scrolls.reduce((sum, v) => sum + v.value, 0), top = at();
    await swipe(0, 8);
    check(at() > top && d.state().pages[0] === 0, `two fingers down scroll the board (${top} to ${at()})`);
    await swipe(8, 0);
    check(d.state().pages[0] === 1, 'two fingers sideways turn to the widgets');
    await swipe(-8, 0);
    check(d.state().pages[0] === 0, 'and back to the board');

    // capture on top of the open dashboard: Enter saves once and opens nothing
    d.quick(false);
    await wait(1000);
    d.typeCapture('Caught once');
    await key('enter');
    check(file().split('Caught once').length === 2, 'Enter in the capture box saves it once, in the inbox');
    check(!d.state().capture && !d.board().drawer && d.isOpen(), 'and opens nothing behind it');
    await shot('keys-board');

    // the lock screen, as when the computer locks itself
    if (Main.screenShield._shortLightbox) Main.screenShield._shortLightbox.lightOn = () => {};
    for (const [name, open] of [['dashboard', () => d.open()], ['capture box', () => d.quick(false)]]) {
        d.close();
        await wait(1000);
        open();
        await wait(1500);
        Main.screenShield.lock(false);
        await wait(4000);
        check(Main.screenShield.locked && !d.state().grabbed && !d.isOpen(), `locking closes the ${name}`);
        check(!within(global.stage.get_key_focus(), 'dashboard-space'), `the ${name} lets go of the keyboard: ${global.stage.get_key_focus()}`);
        const dialog = Main.screenShield._dialog;
        await key('a');
        await wait(800);
        check(!!dialog && dialog._activePage === dialog._promptBox, `typing reaches the lock screen (${name})`);
        await shot(`keys-lock-${name.split(' ')[0]}`);
        Main.screenShield.deactivate(false);
        await wait(5000);
        const again = globalThis.__deskwidgetsTest.dashboard;
        again.open();
        await wait(1500);
        const opened = again.isOpen();
        await key('esc');
        check(opened && !again.isOpen(), `after unlocking it opens and Esc closes it (${name})`);
        d.open = again.open; d.close = again.close; d.quick = again.quick; d.state = again.state; d.isOpen = again.isOpen;
    }
}
