// SPDX-License-Identifier: GPL-3.0-or-later
// Lite's goo around windows, in each look of the wallpaper: held while one opens, while it drains into the taskbar and while it closes.
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {papers} from './faces.js';
import {start} from './sacs.js';

const APP = 'org.gnome.Calculator.desktop';

export async function liteLooks(test) {
    const {note, wait, shot} = test, it = await start(test, 'lite'), {looks, widgets: host, dashboard} = globalThis.__deskwidgetsTest;
    const {ready} = await import(Main.extensionManager.lookup('parasite@local').dir.get_child('paint.js').get_uri());
    const windows = globalThis.__parasiteTest._parts.find(part => part.name === 'windows'), {_drains: drains} = Main.extensionManager.lookup('blobbar@local').stateObj;
    const near = (a, b) => a?.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 0.01);
    papers(dashboard);
    const step = drains._step.bind(drains);
    for (const skin of (GLib.getenv('SHOT_FACES') || 'original,stealth,smoke,terminal').split(',')) {
        looks.setLook({skin});
        await wait(1500);
        await it.until(() => host.ready && !host.changing && !host.building, 8000);
        await wait(800);
        const colors = looks.dress.now.colors, ink = colors ? ready(colors.solid) : [0, 0, 0, 1];
        const check = (effect, what) => note(`${near(effect?._values.ink, ink) ? 'PASS' : 'FAIL'} ${skin}: ${what} (${effect?._values.ink})`);
        windows.freeze(0.35);
        Shell.AppSystem.get_default().lookup_app(APP).open_new_window(-1);
        await it.until(() => windows._states.size, 8000);
        await wait(900);
        check([...windows._states][0]?.effect, 'a window opens in its goo');
        await shot(`${skin}-1-opens`);
        windows.unfreeze();
        await wait(1500);
        const {meta_window: win} = global.get_window_actors().findLast(a => a.meta_window.get_wm_class()?.includes('alculator'));
        // the drain is held where it is well on its way
        let held = null;
        drains._step = drain => drain.t > 0.12 ? (held = drain) : step(drain);
        win.minimize();
        await it.until(() => held, 3000);
        await wait(700);
        check(held?.effect, 'and drains into its icon');
        await shot(`${skin}-2-drains`);
        drains._step = step;
        await wait(1500);
        win.unminimize();
        await wait(1500);
        windows.freeze(0.5);
        win.delete(global.get_current_time());
        await it.until(() => windows._states.size, 4000);
        await wait(700);
        check([...windows._states][0]?.effect, 'and closes');
        await shot(`${skin}-3-closes`);
        windows.unfreeze();
        await wait(1200);
        note(`${windows._states.size || drains.list.size ? 'FAIL' : 'PASS'} ${skin}: nothing is left of it`);
    }
}
