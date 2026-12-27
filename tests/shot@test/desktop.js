// The desktop icons switch, both ways, across a lock, and when a side will not start.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const ZORIN = 'zorin-desktop-icons@zorinos.com', PODS = 'deskpods@local';

export async function desktop({note, wait, shot}) {
    const check = (ok, name) => note((ok ? 'PASS ' : 'FAIL ') + name);
    const state = id => Main.extensionManager.lookup(id)?.state;
    const windows = () => global.get_window_actors().filter(a => a.meta_window.get_title() === 'Desk Pods').length;
    const lists = key => global.settings.get_strv(key).filter(id => [ZORIN, PODS].includes(id)).map(id => id.split('@')[0]).join('+') || '-';
    const say = when => note(`${when}: icons ${state(ZORIN)} pods ${state(PODS)} pod windows ${windows()} enabled ${lists('enabled-extensions')} disabled ${lists('disabled-extensions')}`);
    let empty = 0;
    Main.extensionManager.connect('extension-state-changed', (_, ext) => {
        if ([ZORIN, PODS].includes(ext.uuid)) say(`  ${ext.uuid.split('@')[0]} changed`);
    });
    // the settings, not the states: the lock screen stops every extension and starts it again
    global.settings.connect('changed', () => {
        if (lists('enabled-extensions') === '-') empty++;
    });
    const icons = `${Main.extensionManager.lookup(PODS).path}/icons.js`;
    // as the settings and the pods do it: from another program, over D-Bus
    const turn = want => new Promise(done => {
        const code = `import Gio from 'gi://Gio'; import GLib from 'gi://GLib';
            const {connect, switchTo} = await import('file://${icons}');
            try { await switchTo('${want}', connect(Gio, GLib)); print('ok'); } catch (e) { print(e.message); }`;
        const path = `${GLib.get_home_dir()}/turn-${want}.js`;
        GLib.file_set_contents(path, code);
        const p = Gio.Subprocess.new(['gjs', '-m', path], Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_MERGE);
        p.communicate_utf8_async(null, null, (_, res) => done(p.communicate_utf8_finish(res)[1].trim()));
    });
    const lock = async () => {
        Main.screenShield.lock(false);
        await wait(5000);
        say('locked');
        Main.screenShield.deactivate(false);
        await wait(7000);
        say('unlocked');
    };
    // a window GNOME could not clean up stays as a dead picture
    const ghosts = () => global.window_group.get_children()
        .filter(c => c.meta_window?.get_title() === 'Desk Pods').length - windows();
    const only = (id, name) => {
        say(name);
        const pods = id === PODS;
        check(state(id) === 1 && state(pods ? ZORIN : PODS) !== 1 && windows() === Number(pods) && ghosts() === 0, name);
    };
    const seat = (Clutter.get_default_backend?.() ?? global.stage.get_context().get_backend()).get_default_seat();
    const keyboard = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
    const key = async (sym, held) => {
        const at = GLib.get_monotonic_time();
        if (held) keyboard.notify_keyval(at, held, Clutter.KeyState.PRESSED);
        keyboard.notify_keyval(at, sym, Clutter.KeyState.PRESSED);
        keyboard.notify_keyval(at + 1000, sym, Clutter.KeyState.RELEASED);
        if (held) keyboard.notify_keyval(at + 2000, held, Clutter.KeyState.RELEASED);
        await wait(80);
    };
    // a desktop without icons of its own: the row is the switch for the pods
    async function alone() {
        check(state(PODS) !== 1 && windows() === 0, 'pods are off after installing');
        Main.extensionManager.lookup('goo-shell@local').stateObj.tools.openSettings('home');
        await wait(9000);
        await key(Clutter.KEY_f, Clutter.KEY_Control_L);
        await wait(600);
        for (const c of 'desk pods') await key(c.charCodeAt(0));
        await wait(1500);
        await shot('sw-4-search');
        await key(Clutter.KEY_Tab);
        await key(Clutter.KEY_Return);
        await key(Clutter.KEY_space);
        await wait(1500);
        await shot('sw-5-row');
        // with the mouse: GNOME 51's search marks the row but leaves the keyboard elsewhere
        const pointer = seat.create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        const click = async () => {
            const box = global.get_window_actors().map(a => a.meta_window)
                .find(w => w.get_title() === 'Goo Shell').get_frame_rect();
            pointer.notify_absolute_motion(GLib.get_monotonic_time(), box.x + box.width * 0.776, box.y + box.height * 0.905);
            await wait(300);
            for (const press of [Clutter.ButtonState.PRESSED, Clutter.ButtonState.RELEASED]) {
                pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, press);
                await wait(80);
            }
        };
        for (const [on, name] of [[true, 'on'], [false, 'off again']]) {
            await click();
            await wait(7000);
            check((state(PODS) === 1) === on && windows() === Number(on), `the row switches the pods ${name}`);
            await shot(`sw-6-${on}`);
        }
    }
    GLib.mkdir_with_parents(`${GLib.get_home_dir()}/Desktop`, 0o755);
    GLib.file_set_contents(`${GLib.get_home_dir()}/Desktop/fixture.txt`, 'fixture');
    await wait(4000);
    if (!state(ZORIN))
        return alone();
    only(PODS, 'starts with pods');
    await shot('sw-1-pods');
    note('to icons: ' + await turn('icons'));
    await wait(6000);
    only(ZORIN, 'icons on, pods off');
    await shot('sw-2-icons');
    await lock();
    only(ZORIN, 'icons after unlock');
    note('to pods: ' + await turn('pods'));
    await wait(6000);
    only(PODS, 'pods on, icons off');
    await lock();
    only(PODS, 'pods after unlock');
    await shot('sw-3-pods-again');
    check(empty === 0, `never neither (${empty})`);

    // the switch itself, in Goo Shell's settings
    Main.extensionManager.lookup('goo-shell@local').stateObj.tools.openSettings('home');
    await wait(9000);
    await key(Clutter.KEY_f, Clutter.KEY_Control_L);
    await wait(600);
    for (const c of 'desktop icons') await key(c.charCodeAt(0));
    await wait(1500);
    await shot('sw-4-search');
    await key(Clutter.KEY_Tab);
    await key(Clutter.KEY_Return);
    await key(Clutter.KEY_space); // the search result: shows the row
    await wait(1500);
    await shot('sw-5-row');
    await key(Clutter.KEY_space);
    await wait(9000);
    only(ZORIN, 'the settings row switches to icons');
    await shot('sw-6-row-on');
    await key(Clutter.KEY_space);
    await wait(9000);
    only(PODS, 'and back to pods');

    // pods that cannot start: a broken pods.json
    GLib.file_set_contents(`${GLib.get_user_config_dir()}/goo-shell/pods.json`, '{broken');
    note('to icons: ' + await turn('icons'));
    await wait(3000);
    note('to broken pods: ' + await turn('pods'));
    await wait(15000);
    only(ZORIN, 'pods that cannot start give the icons back');
    check(empty === 0, `never neither, all in all (${empty})`);
    await shot('sw-7-gave-up');
}
