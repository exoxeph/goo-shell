// SPDX-License-Identifier: GPL-3.0-or-later
// The cat on the bar: its place, a real pointer on it, when it must not be seen, a lock, and what it costs at rest.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export const rectOf = actor => {
    const [x, y] = actor.get_transformed_position(), [w, h] = actor.get_transformed_size();
    return [x, y, x + w, y + h];
};
export function mouse(wait) {
    const seat = (Clutter.get_default_backend?.() ?? global.stage.get_context().get_backend()).get_default_seat();
    const pointer = seat.create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE), now = () => GLib.get_monotonic_time();
    const to = (x, y) => pointer.notify_absolute_motion(now(), x, y);
    const button = (down, which = Clutter.BUTTON_PRIMARY) => pointer.notify_button(now(), which, Clutter.ButtonState[down ? 'PRESSED' : 'RELEASED']);
    return {to, button, pointer, now, async click(x, y, which) {
        to(x, y);
        await wait(150);
        button(true, which);
        await wait(60);
        button(false, which);
        await wait(60);
    }};
}
export async function windows(wait, count) {
    const app = Shell.AppSystem.get_default().lookup_app('org.gnome.TextEditor.desktop');
    app.activate();
    for (let i = 0; i < 50 && !app.get_windows().length; i++)
        await wait(200);
    while (app.get_windows().length < count) {
        const had = app.get_windows().length;
        app.open_new_window(-1);
        for (let i = 0; i < 40 && app.get_windows().length === had; i++)
            await wait(200);
    }
    await wait(1200);
    return app.get_windows();
}
const maximize = win => win.set_maximize_flags ? win.maximize() : win.maximize(Meta.MaximizeFlags.BOTH);

// What every part starts with. `now()` is the cat of the moment: a lock makes a new one.
export async function begin({note, wait}) {
    const check = (ok, name) => note((ok ? 'PASS ' : 'FAIL ') + name);
    new Gio.Settings({schema_id: 'org.gnome.desktop.interface'}).set_boolean('enable-hot-corners', false);
    Main.overview.hide();
    const hand = mouse(wait);
    hand.to(600, 700);
    for (let i = 0; i < 40 && !globalThis.__goocatTest?.cat.available; i++)
        await wait(300);
    await wait(2500);
    if (!globalThis.__goocatTest)
        throw Error('the cat add-on does not run');
    const bar = () => globalThis.__goocatTest.cat._home.measure();
    const inGap = () => {
        const {hit} = globalThis.__goocatTest.cat, [a, y1, b, y2] = rectOf(hit), {taken, top, bottom} = bar();
        return hit.mapped && taken.every(([from, end]) => b <= from || a >= end) && y1 >= top - 2 && y2 <= bottom + 2;
    };
    return {...hand, check, bar, inGap, taskbar: global.zorinTaskbar?.panels?.[0]};
}

export async function cat({note, wait, shot}) {
    const {to, click, button, pointer, now, check, bar, inGap, taskbar} = await begin({note, wait}), T = globalThis.__goocatTest;
    check(T.cat.available && T.cat.perch.still, 'it sits there and has come to rest');
    check(inGap(), `it is in the gap, clear of everything (${rectOf(T.cat.hit).map(Math.round)}; taken ${JSON.stringify(bar().taken.map(t => t.map(Math.round)))})`);
    await shot('cat-1-sits');

    // a real pointer
    const middle = () => {
        const [a, b, c, d] = rectOf(T.cat.hit);
        return [(a + c) / 2, (b + d) / 2];
    };
    await click(...middle());
    check(T.cat.perch.move === 'purr', `click: purr (${T.cat.perch.move})`);
    await wait(900);
    await shot('cat-2-purr');
    await wait(3000);
    await click(...middle());
    await click(...middle());
    check(['left', 'right'].includes(T.cat.perch.move), `quick second click: swat (${T.cat.perch.move})`);
    await wait(3500);
    pointer.notify_discrete_scroll?.(now(), Clutter.ScrollDirection.UP, Clutter.ScrollSource.WHEEL);
    await wait(80);
    check(T.cat.perch.move === 'roll', `scroll: roll (${T.cat.perch.move})`);
    await wait(2000);
    button(true);
    await wait(450);
    check(T.cat.perch.move === 'both', `held down: both paws (${T.cat.perch.move})`);
    button(false);
    await wait(1500);
    await click(...middle(), Clutter.BUTTON_SECONDARY);
    await wait(700);
    check(T.menu?.isOpen, 'right click: its menu');
    await shot('cat-3-menu');
    T.menu.close();
    await wait(1200);
    to(600, 700);

    // what was there before still works
    if (taskbar)
        check(bar().row === taskbar.panel, 'it chose Zorin’s taskbar');
    const start = taskbar?.panel?.statusArea?.['zorin-menu'] ?? Main.panel.statusArea.quickSettings;
    const [x1, y1, x2, y2] = rectOf(start);
    await click((x1 + x2) / 2, (y1 + y2) / 2);
    await wait(900);
    const open = (start._menu ?? start.menu).isOpen;
    check(open, 'the bar’s own buttons still take a click');
    (start._menu ?? start.menu).close();
    await wait(1200);

    // windows
    const at = T.cat._x, had = JSON.stringify(bar().taken);
    const [win] = await windows(wait, 1);
    note(`info ${at} to ${T.cat._x}: ${had} ${JSON.stringify(bar().taken)}`);
    check(T.cat._x === at, 'opening an app does not move it');
    maximize(win);
    await wait(2500);
    check(T.cat.available && inGap(), 'still in the gap with a maximised window');
    await shot('cat-4-maximised');
}

export async function catroom({note, wait, shot}) {
    const {check, bar, inGap, taskbar} = await begin({note, wait}), T = globalThis.__goocatTest;
    const at = T.cat._x, [win] = await windows(wait, 1);
    win.make_fullscreen();
    await wait(1500);
    check(!T.cat.hit.mapped, 'gone in full screen');
    win.unmake_fullscreen();
    await wait(1500);
    check(T.cat.hit.mapped, 'back after full screen');
    Main.overview.show();
    await wait(1500);
    note(`info overview ${Main.overview.visible} why ${[...T.cat._why]}`);
    check(!T.cat.hit.mapped, 'gone in the overview');
    Main.overview.hide();
    await wait(1500);

    // the room fills up, and empties again
    const box = taskbar?._rightBox ?? Main.panel._rightBox;
    const block = new St.Widget({reactive: false, width: bar().to - bar().from, height: 4});
    const free = bar().to - Math.max(...bar().taken.map(t => t[0]).filter(x => x < T.cat._x), bar().from);
    block.width = Math.max(10, free * 0.3);
    const wide = new St.Bin({child: block, width: block.width});
    box.insert_child_at_index(wide, 0);
    await wait(3500);
    check(T.cat.available && inGap(), `the right side grew: it moved over (${Math.round(at)} to ${Math.round(T.cat._x ?? -1)})`);
    await shot('cat-5-pushed');
    wide.width = block.width = bar().to - bar().from;
    await wait(3500);
    check(!T.cat.available, 'no room: it is gone');
    wide.destroy();
    await wait(3500);
    check(T.cat.available && inGap(), 'room again: it is back');

    // pictures of the screen, the way other programs take them
    T._settings.set_boolean('in-pictures', false);
    const dark = async () => {
        const stream = Gio.MemoryOutputStream.new_resizable();
        let seen = false;
        const look = global.stage.connect('before-paint', () => (seen ||= T.cat._stage.mapped));
        await new Promise(done => new Shell.Screenshot().screenshot(false, stream, () => done()));
        seen ||= T.cat._stage.mapped;
        global.stage.disconnect(look);
        return seen;
    };
    check(await dark() === false, 'not there while a program takes a picture');
    await wait(1000);
    check(T.cat._stage.mapped, 'back a moment later');
    let during = true;
    const real = Main.screenshotUI._shooter?.constructor;
    Main.screenshotUI.open().catch(e => note('ui ' + e));
    during = T.cat._stage.mapped;
    await wait(1500);
    check(!T.cat._stage.mapped, `not there in GNOME’s screenshot tool (${during}, ${real?.name})`);
    Main.screenshotUI.close(true);
    await wait(1500);
    check(T.cat._stage.mapped, 'back when the tool is closed');
    T._settings.set_boolean('in-pictures', true);

}

export async function catlock({note, wait, shot}) {
    const {check, inGap} = await begin({note, wait});
    let T;
    if (Main.screenShield._shortLightbox)
        Main.screenShield._shortLightbox.lightOn = () => {};
    Main.screenShield.lock(false);
    await wait(4500);
    check(!globalThis.__goocatTest && !Main.layoutManager.uiGroup.get_children().some(a => a.name === 'gooCat'), 'nothing left on the lock screen');
    await shot('cat-6-lock');
    Main.screenShield.deactivate(false);
    await wait(7000);
    T = globalThis.__goocatTest;
    note(`why ${[...T?.cat._why ?? []]} x ${T?.cat._x} held ${T?.cat.perch.held}`);
    check(T?.cat.available && inGap(), 'back after unlocking');
    check(Main.layoutManager.uiGroup.get_children().filter(a => a.name === 'gooCat').length === 1, 'and only one of it');

    // at rest
    await wait(3000);
    GLib.source_remove(T.cat._blink);
    T.cat._blink = 0;
    const before = T.cat.drawn;
    await wait(15000);
    check(T.cat.drawn === before && !T.cat._ticker, `nothing drawn in 15 s of sitting (${T.cat.drawn - before})`);
    const ext = Main.extensionManager;
    ext.disableExtension('goocat@local');
    await wait(1200);
    check(!Main.layoutManager.uiGroup.get_children().some(a => a.name === 'gooCat'), 'switched off: melted away');
    ext.enableExtension('goocat@local');
    await wait(4000);
    check(globalThis.__goocatTest?.cat.available, 'switched on again');
}

