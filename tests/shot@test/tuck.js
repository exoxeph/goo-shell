// SPDX-License-Identifier: GPL-3.0-or-later
// The bezel's notch: it goes into the frame while a window is where it hangs, and comes down again when that is free.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

// GNOME 49 wants no flags any more
const maximise = win => win.maximize(...win.maximize.length ? [Meta.MaximizeFlags.BOTH] : []);
const restore = win => win.unmaximize(...win.unmaximize.length ? [Meta.MaximizeFlags.BOTH] : []);

export async function tuck({note, wait, shot}) {
    const check = (ok, name) => note(`${ok ? 'PASS' : 'FAIL'} ${name}`);
    try {
        GLib.spawn_async(null, [`${GLib.get_home_dir()}/.local/bin/isled`], null, GLib.SpawnFlags.DEFAULT, null);
    } catch {
        // the island does without it
    }
    await wait(9000);
    Main.overview.hide();
    const isle = () => Main.extensionManager.lookup('isle@zickrian.github.io').stateObj._controller, bar = globalThis.__barstylesTest;
    const deep = () => Math.round(isle()._island._height.value - Main.layoutManager.panelBox.height), [, pointer] = globalThis._shotTestDevices;
    // the numbers are for the laptop's 200%
    const u = St.ThemeContext.get_for_stage(global.stage).scale_factor / 2;
    const place = (x, y, width, height) => win.move_resize_frame(true, x * u, y, width * u, height * u);
    // the settings copied from this desktop may have the bezel on already
    bar.setMode('grouped');
    await wait(1500);
    const before = isle()._settings.get_boolean('island-in-top-bar');
    bar.setMode('bezel');
    await wait(3500);
    // an alert hangs deeper, and the last pixels take a moment: it is measured when it is still
    const still = async () => {
        for (let i = 0, calm = 0; i < 150 && calm < 5; i++) {
            await wait(100);
            calm = isle()._presentation === 'compact' && isle()._island._height.value === isle()._island._height.target ? calm + 1 : 0;
        }
    };
    await still();
    const out = deep(), {y: top} = Main.layoutManager.getWorkAreaForMonitor(0);
    check(out > 20 * u, `on the desktop it hangs ${out} pixels out of the bar`);
    // under a taskbar at the top no window is where it hangs: then it stays
    const reached = top < Main.layoutManager.panelBox.height + out, tucked = () => reached ? deep() <= 0 : deep() === out;
    Shell.AppSystem.get_default().lookup_app('org.gnome.TextEditor.desktop').open_new_window(-1);
    const mine = () => global.get_window_actors().map(a => a.meta_window).find(w => w.get_window_type() === 0 && !w.skip_taskbar);
    for (let i = 0; i < 80 && !mine(); i++)
        await wait(100);
    const win = mine();
    await wait(1500);
    place(900, 700 * u, 1600, 1200);
    await wait(1500);
    // at every frame: how deep it hangs, so that it neither jumps nor swings
    const watch = async (fn, name, shots) => {
        const seen = [], id = global.stage.connect('after-paint', () => seen.push(deep()));
        // the island is laid out again for it, 25 ms: not while the window is on its way, and the bar not at all
        const from = GLib.get_monotonic_time(), island = isle()._island, rests = island._height.target;
        let told = 0, bars = 0;
        const look = global.stage.connect('before-update', () => island._height.target !== rests && (told ||= Math.round((GLib.get_monotonic_time() - from) / 1000)));
        const styled = Main.panel.connect('style-changed', () => bars++);
        fn();
        for (let i = 0; i < 10; i++) {
            await wait(50);
            if (shots && i < 7)
                await shot(`${name}-${i}`);
        }
        for (let i = 0; i < 60 && !told; i++)          // an app may take its time to change its size
            await wait(100);
        await wait(1200);
        global.stage.disconnect(id);
        global.stage.disconnect(look);
        Main.panel.disconnect(styled);
        check(!bars, `${name}: the bar is not dressed anew for it (${bars})`);
        check(told > 400, `${name}: it waits until the window is there (${told} ms)`);
        note(`info ${name}: ${seen.filter((d, i) => d !== seen[i - 1])}`);
        await shot(`${name}-rest`);
    };
    for (const style of ['venom', 'lite']) {
        globalThis.__parasiteTest._settings.set_string('style', style);
        await wait(2500);
        await still();
        check(deep() === out, `${style}: a window below it leaves it be (${deep()})`);
        await watch(() => maximise(win), `${style}-in`, true);
        check(tucked() && bar.mode() === 'bezel', `${style}: a maximised window sends it into the frame (${deep()})`);
        check(Main.layoutManager.getWorkAreaForMonitor(0).y === top, `${style}: and no window has to move for it`);
        pointer.notify_absolute_motion(GLib.get_monotonic_time(), Main.layoutManager.primaryMonitor.x + Main.layoutManager.primaryMonitor.width / 2, 20 * u);
        await wait(1800);
        check(deep() > out, `${style}: pointed at, it still opens (${deep()})`);
        pointer.notify_absolute_motion(GLib.get_monotonic_time(), 300 * u, 1200 * u);
        await wait(2200);
        await still();
        check(tucked(), `${style}: and goes back into the frame (${deep()})`);
        await watch(() => win.minimize(), `${style}-out`, true);
        check(deep() === out, `${style}: minimised, the notch is back (${deep()})`);
        win.unminimize();
        await wait(1500);
        await still();
        check(tucked(), `${style}: and in again with the window (${deep()})`);
        await watch(() => restore(win), `${style}-window`);
        check(deep() === out, `${style}: a window again, it is down (${deep()})`);
        place(1100, top, 1600, 1200);
        await wait(1800);
        await still();
        check(tucked(), `${style}: a window put under it sends it in too (${deep()})`);
        place(40, top, 900, 1200);
        await wait(1800);
        await still();
        check(deep() === out, `${style}: one beside it does not (${deep()})`);
        place(900, 700 * u, 1600, 1200);
        await wait(1500);
    }
    maximise(win);
    await wait(1200);
    const prefs = Main.extensionManager.lookup('isle@zickrian.github.io').stateObj.getSettings(), written = [], writes = prefs.connect('changed', (_, key) => written.push(key));
    Main.screenShield.lock(false);
    await wait(5000);
    Main.screenShield.deactivate(false);
    await wait(9000);
    await still();
    check(globalThis.__barstylesTest.mode() === 'bezel' && tucked(), `after an unlock too (${globalThis.__barstylesTest.mode()}, ${deep()})`);
    prefs.disconnect(writes);
    check(!written.length, `and the island's settings were left alone for it (${written})`);
    globalThis.__barstylesTest.setMode('grouped');
    await wait(2500);
    const backup = Gio.File.new_for_path(`${GLib.get_user_config_dir()}/barstyle-bezel.json`);
    check(isle()._settings.get_boolean('island-in-top-bar') === before && !backup.query_exists(null), 'and the island has its own settings back');
}

/** Held on its way into the frame, to look at. */
export async function held({wait, shot}) {
    await wait(9000);
    Main.overview.hide();
    globalThis.__barstylesTest.setMode('bezel');
    await wait(3500);
    const island = Main.extensionManager.lookup('isle@zickrian.github.io').stateObj._controller._island, bar = Main.layoutManager.panelBox.height;
    for (const style of ['venom', 'lite']) {
        globalThis.__parasiteTest._settings.set_string('style', style);
        await wait(3000);
        for (const deep of [60, 44, 30, 18, 8]) {
            island._height.reset(bar + deep);
            island._sync();
            await wait(80);
            await shot(`held-${style}-${deep}`);
        }
        island._height.reset(bar + 60);
        island._sync();
    }
}
