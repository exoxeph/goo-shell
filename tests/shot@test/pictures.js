// Screenshots pasted with real keys into a note, a note in a folder and a card, and the one gear.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export async function pictures({wait, note, shot, check, until, lookup, walk, notes, read, list, png, isle}) {
    const seat = (Clutter.get_default_backend?.() ?? global.stage.get_context().get_backend()).get_default_seat();
    const keyboard = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
    const chord = async (...keys) => {
        for (const key of keys)
            keyboard.notify_keyval(GLib.get_monotonic_time(), key, Clutter.KeyState.PRESSED);
        for (const key of [...keys].reverse())
            keyboard.notify_keyval(GLib.get_monotonic_time(), key, Clutter.KeyState.RELEASED);
        await wait(900);
    };
    keyboard.notify_keyval(GLib.get_monotonic_time(), Clutter.KEY_Shift_L, Clutter.KeyState.PRESSED);
    await wait(50);
    keyboard.notify_keyval(GLib.get_monotonic_time(), Clutter.KEY_Shift_L, Clutter.KeyState.RELEASED);
    await wait(2500); // GNOME 51 ignores a new device at first
    const paste = () => chord(Clutter.KEY_Control_L, Clutter.KEY_v);
    const clipboard = St.Clipboard.get_default();
    const copyPicture = () => clipboard.set_content(St.ClipboardType.CLIPBOARD, 'image/png', GLib.Bytes.new(png));
    const copyText = text => clipboard.set_text(St.ClipboardType.CLIPBOARD, text);
    const shown = (root = Main.layoutManager.uiGroup) => walk(root, a => a.has_style_class_name?.('md-picture') && a.mapped);
    const host = lookup('deskwidgets@local').stateObj.dashboard;

    GLib.mkdir_with_parents(`${notes}/notes/trips`, 0o700);
    GLib.file_set_contents(`${notes}/notes/shots.md`, '# Screenshots\n\nBefore\n');
    GLib.file_set_contents(`${notes}/notes/trips/day.md`, 'Day one\n');
    host.open();
    host.page(0);
    await wait(2500);
    const screen = host.active;
    for (const [path, link] of [['notes/shots.md', '](attachments/picture-'], ['notes/trips/day.md', '](../attachments/picture-']]) {
        screen.notes.select(path);
        await wait(1500);
        const sheet = screen.notes.sheet;
        sheet.draw(sheet.blocks.length - 1, 0);
        await wait(600);
        copyPicture();
        await wait(400);
        await paste();
        check(await until(() => read(`${notes}/${path}`).includes(link)), `${path}: the screenshot is linked`);
        check(await until(() => shown(screen.notes.sheet.content).length === 1), `${path}: and shown`);
        const [picture] = shown(screen.notes.sheet.content);
        check(!walk(screen.notes.sheet.content, a => a instanceof St.Label && a.text === 'picture').length, `${path}: no stray word above it`);
        const ratio = picture && picture.width / picture.height;
        check(picture?.width > 400 && Math.abs(ratio - 1.6) < 0.05, `${path}: large and in shape (${picture?.width}x${picture?.height})`);
        if (path === 'notes/shots.md') {
            await shot('note-picture');
            // The test pointer starts at 0,0, in the hot corner
            new Gio.Settings({schema_id: 'org.gnome.desktop.interface'}).set_boolean('enable-hot-corners', false);
            const pointer = seat.create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
            pointer.notify_absolute_motion(GLib.get_monotonic_time(), global.stage.width - 4, 1200);
            await wait(2500); // GNOME 51 ignores a new device at first
            const click = async (actor) => {
                const [x, y] = actor.get_transformed_position();
                const [w, h] = actor.get_transformed_size();
                pointer.notify_absolute_motion(GLib.get_monotonic_time(), x + w / 2, y + h / 2);
                await wait(300);
                pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
                await wait(50);
                pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
                await wait(900);
            };
            const full = () => walk(Main.layoutManager.uiGroup, a => a.has_style_class_name?.('md-full') && a.mapped);
            const [opener] = walk(screen.notes.sheet.content, a => a instanceof St.Button && a.label === '⤢ Open full picture');
            await click(opener);
            check(full().length === 1, 'the button opens the picture full size');
            await shot('full-picture');
            await chord(Clutter.KEY_Escape);
            check(!full().length && host.active, 'Escape closes only the picture');
            await click(shown(screen.notes.sheet.content)[0]);
            check(full().length === 1, 'clicking the picture opens it too');
            await click(full()[0]);
            check(!full().length && !!host.active, 'clicking closes it');
            const before = read(`${notes}/${path}`);
            await chord(Clutter.KEY_Control_L, Clutter.KEY_z);
            check(await until(() => !read(`${notes}/${path}`).includes(link)), 'undo takes it out');
            await chord(Clutter.KEY_Control_L, Clutter.KEY_Shift_L, Clutter.KEY_Z);
            check(await until(() => read(`${notes}/${path}`) === before), 'redo puts it back');
            copyText('plain words still paste');
            await wait(400);
            await paste();
            check(await until(() => read(`${notes}/${path}`).includes('plain words still paste')), 'text pastes as before');
        }
        screen.notes.select(null);
        await wait(600);
        screen.notes.select(path);
        await wait(1500);
        check(shown(screen.notes.sheet.content).length === 1, `${path}: still shown when reopened`);
    }

    screen.notes.select(null);
    await wait(600);
    GLib.file_set_contents(`${notes}/boards/shots.md`, '## Todo\n\n- [ ] Broken layout\n');
    screen.board.select('shots');
    await wait(1500);
    const {cards} = await import(`${lookup('deskwidgets@local').dir.get_uri()}/board/model.js`);
    const card = screen.board.model.columns.flatMap(cards)[0];
    check(!!card, 'a card to paste into');
    screen.board.details(card);
    await wait(1500);
    const sheet = screen.board.drawer.sheet;
    sheet.draw(sheet.blocks.length - 1, 0);
    await wait(600);
    copyPicture();
    await wait(400);
    await paste();
    check(await until(() => read(`${notes}/boards/shots.md`).includes('](../notes/attachments/picture-')), 'card: the screenshot is linked');
    check(await until(() => shown(sheet.content).length === 1), 'card: and shown');
    await shot('card-open-picture');
    screen.board.closeCard();
    await wait(1500);
    check(await until(() => shown().length === 1), 'a thumbnail on the card face');
    check(!walk(Main.layoutManager.uiGroup, a => a instanceof St.Label && a.mapped && a.text.includes('![')).length, 'no raw picture code on show');
    await shot('card-thumbnail');
    host.close();
    await wait(1200);

    // one gear in Isle Home, with a choice
    isle().expand('home');
    isle()._holdOpen?.();
    await wait(1800);
    const buttons = name => walk(Main.layoutManager.uiGroup, a => a instanceof St.Button && a.accessible_name === name && a.mapped);
    check(buttons('Settings').length === 1 && !buttons('Goo Shell settings').length, 'one gear in Isle Home');
    await shot('isle-home');
    buttons('Settings')[0]?.emit('clicked', 1);
    await wait(700);
    check(buttons('Isle settings').length === 1 && buttons('Goo Shell settings').length === 1, 'the gear offers both');
    await shot('gear-choice');
    const windows = () => global.get_window_actors().map(a => a.meta_window)
        .filter(w => w.get_wm_class()?.includes('org.gnome.Shell.Extensions'));
    buttons('Goo Shell settings')[0]?.emit('clicked', 1);
    check(await until(() => windows().some(w => w.title === 'Goo Shell'), 20000), 'Goo Shell settings open');
    await wait(2000);
    isle().expand('home');
    isle()._holdOpen?.();
    await wait(1500);
    check(buttons('Settings').length === 1, 'the gear is back after closing');
    buttons('Settings')[0]?.emit('clicked', 1);
    await wait(500);
    buttons('Isle settings')[0]?.emit('clicked', 1);
    check(await until(() => windows().length === 1 && windows()[0].title !== 'Goo Shell', 20000), 'Isle settings open over it');
    windows().forEach(w => w.delete(global.get_current_time()));
    await wait(1500);
    Main.extensionManager.disableExtension('goo-shell@local');
    await wait(1500);
    isle().expand('home');
    isle()._holdOpen?.();
    await wait(1500);
    buttons('Settings')[0]?.emit('clicked', 1);
    check(!buttons('Goo Shell settings').length, 'without Goo Shell the gear does not ask');
    check(await until(() => windows().length === 1, 20000), 'it opens Isle settings directly');
    windows().forEach(w => w.delete(global.get_current_time()));
    Main.extensionManager.enableExtension('goo-shell@local');
    await wait(3000);
    note('pictures done');
}
