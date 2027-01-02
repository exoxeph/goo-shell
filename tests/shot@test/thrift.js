// SPDX-License-Identifier: GPL-3.0-or-later
// That Venom does no work nobody can see. It counts things, as times differ from run to run: clocks that go on, sheets larger than
// they need be, what is covered but still drawn, what is loaded or measured over and over, and what is left after use.
// usage: bash tests/cats.sh <results> thrift venomaside
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import System from 'system';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {gpuMemory, memory, pace} from './cost.js';

const ROUNDS = 3;
const FRAMES = 1.05;        // sheets lit at more than one pixel to each logical one of the monitor are too fine

async function venom(wait) {
    const parasite = globalThis.__parasiteTest;
    parasite._settings.set_string('style', 'venom');
    await wait(1500);
    return parasite;
}

export async function thrift({wait, note}) {
    const check = (ok, name, why = '') => note(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` ${why}`}`);
    pace();
    await wait(11000);
    Main.overview.hide();
    await wait(3000);
    const parasite = await venom(wait), parts = parasite._parts, group = Main.layoutManager.uiGroup;
    const dash = Main.extensionManager.lookup('deskwidgets@local')?.stateObj?.dashboard, {menu} = Main.panel.statusArea.quickSettings;
    const back = Main.layoutManager._backgroundGroup, monitor = Main.layoutManager.primaryMonitor;
    const flood = parts.find(({name}) => name === 'flood');
    let paints = 0;
    global.stage.connect('after-paint', () => paints++);
    const quiet = async when => {
        await wait(1500);
        const busy = parts.filter(part => part._clock?.is_playing()).map(part => part.name), before = paints;
        await wait(2000);
        check(!busy.length, `no clock goes on ${when}`, busy.join());
        note(`info ${paints - before} frames in two seconds ${when}`);
    };
    await quiet('at rest');

    const skies = new Set(parts.map(part => part._sky).filter(sky => sky));
    check(skies.size === 1, 'the wallpaper is read once for all parts', `${skies.size} times`);
    const bar = group.get_children().find(actor => actor.name === 'gooVenomBar');
    if (bar) {
        const deep = bar.height * bar.scale_y / parts[0]._scale, tall = Main.layoutManager.panelBox.height / parts[0]._scale;
        const {strip} = [...parts.find(({name}) => name === 'bar')._states][0];
        check(strip.hangs || deep < tall + 32, 'the sheet of the top bar is no deeper than the bar needs', `${deep} for a bar of ${tall}`);
    }

    // every sheet that is made from now on
    let widest = 0;
    for (const part of parts.filter(({_wide}) => _wide)) {
        const wide = part._wide;
        part._wide = function (...args) {
            const sheet = wide.apply(this, args), {frame} = sheet;
            widest = Math.max(widest, frame.width * frame.height * global.stage.get_resource_scale() ** 2 / (monitor.width * monitor.height / this._scale ** 2));
            return sheet;
        };
    }

    // Alt+Tab, held
    for (const app of ['org.gnome.Calculator', 'org.gnome.TextEditor', 'org.gnome.Nautilus'])
        Gio.DesktopAppInfo.new(`${app}.desktop`)?.launch([], null);
    const windows = () => global.get_window_actors().map(({meta_window: win}) => win).filter(win => win.get_window_type() === 0 && !win.skip_taskbar);
    for (let i = 0; i < 60 && windows().length < 2; i++)
        await wait(250);
    await wait(1500);
    const keys = (Clutter.get_default_backend?.() ?? global.stage.get_context().get_backend()).get_default_seat().create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
    const key = (name, down) => keys.notify_keyval(GLib.get_monotonic_time(), Clutter[`KEY_${name}`], down ? Clutter.KeyState.PRESSED : Clutter.KeyState.RELEASED);
    const tab = async held => {
        key('Alt_L', true);
        key('Tab', true);
        key('Tab', false);
        await wait(600);
        await held?.();
        key('Alt_L', false);
        await wait(900);
    };
    await tab(() => check(back.opacity === 0, 'the wallpaper is not drawn twice during Alt+Tab', `opacity ${back.opacity}`));
    check(back.opacity === 255, 'and is there again after it', `opacity ${back.opacity}`);
    // one on its way out while the dashboard has covered all, and the other way round
    if (dash) {
        dash.open();
        await wait(1200);
        await tab();
        dash.close();
        await wait(1200);
        check(back.opacity === 255, 'the wallpaper is there after both of them', `opacity ${back.opacity}`);
        let looks = 0;
        const pool = flood.pool;
        flood.pool = function (page) {
            const {shape} = page;
            return pool.call(this, {...page, shape: () => (looks++, shape())});
        };
        dash.open();
        await wait(1000);
        flood.pool = pool;
        const [opening] = [looks];
        dash.close();
        await wait(1000);
        check(opening > 0 && opening <= 16, 'the dashboard is not measured at every frame of its opening', `${opening} times`);
    }

    // used a few times: as much is left as there was after the first
    const use = async () => {
        for (const win of windows()) {
            win.minimize();
            await wait(500);
            win.unminimize();
            await wait(600);
        }
        await tab();
        for (const thing of [menu, dash].filter(each => each)) {
            thing.open();
            await wait(800);
            thing.close();
            await wait(700);
        }
    };
    // how many of each kind, by who has them; without GNOME's own list of running apps
    const kinds = (actor, all = new Map(), above = '') => {
        const name = `${actor.name || actor.get_style_class_name?.() || actor.constructor.name}`, id = `${above} > ${name}`;
        if (actor === Main.layoutManager.overviewGroup || name === 'dash-label')
            return all;
        all.set(id, (all.get(id) ?? 0) + 1);
        actor.get_children().forEach(child => kinds(child, all, name));
        return all;
    };
    const left = async () => {
        System.gc();
        await wait(1500);
        System.gc();
        return {kinds: kinds(global.stage), here: memory(), there: gpuMemory().total ?? 0};
    };
    await use();
    const first = await left();
    for (let i = 0; i < ROUNDS; i++)
        await use();
    const last = await left();
    for (const each of [first, last])
        each.actors = [...each.kinds.values()].reduce((sum, n) => sum + n, 0);
    const more = [...last.kinds].map(([id, n]) => [id, n - (first.kinds.get(id) ?? 0)]).filter(([, n]) => n > 0).map(each => each.join(' ')).join(', ');
    note(`info memory ${first.here} then ${last.here} MB, graphics ${first.there} then ${last.there} MB, actors ${first.actors} then ${last.actors}`);
    check(last.actors <= first.actors + 10, 'nothing piles up on the stage', `${first.actors} then ${last.actors}: ${more}`);
    check(last.here <= first.here + 25, 'memory is back', `${first.here} then ${last.here} MB`);
    check(last.there <= first.there + 150, 'so is that of the graphics chip', `${first.there} then ${last.there} MB`);
    check(widest > 0 && widest <= FRAMES, 'no sheet is finer than one pixel to each logical one', `${widest.toFixed(2)} of the monitor`);
    await quiet('after use');
}

// When something of Venom goes wrong, or is not for it, there is Lite, and nobody has to log out.
export async function venomaside({wait, note}) {
    const check = (ok, name, why = '') => note(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` ${why}`}`);
    await wait(11000);
    Main.overview.hide();
    await wait(3000);
    const parasite = await venom(wait), part = name => parasite._parts.find(each => each.name === name);
    const dash = Main.extensionManager.lookup('deskwidgets@local').stateObj.dashboard;
    const [flood] = [part('flood')], fresh = [];
    const pool = flood.pool;
    flood.pool = function (page) {
        const {shape} = page;
        // as after a login: at first nothing has its place
        let asked = 0;
        return pool.call(this, {...page, shape: () => (asked++ ? shape() : null)});
    };
    dash.open();
    for (let i = 0; i < 12; i++) {
        await wait(40);
        fresh.push([...flood._states][0]?.panels.size ?? 0);
    }
    check(fresh.at(-1) > 0, 'the panels are known while the web moves, also when nothing had its place at first', fresh.join());
    delete flood.pool;
    await wait(1200);

    // two of these: Ubuntu's clean system has no calculator
    ['org.gnome.Calculator', 'org.gnome.TextEditor', 'org.gnome.Nautilus'].map(app => Gio.DesktopAppInfo.new(`${app}.desktop`)).filter(Boolean).slice(0, 2)
        .forEach(app => app.launch([], null));
    await wait(4000);
    if (!dash.screens.some(screen => screen.progress || screen.wet?.opening || screen.wet)) {
        dash.open();
        await wait(1500);
    }
    const keys = (Clutter.get_default_backend?.() ?? global.stage.get_context().get_backend()).get_default_seat().create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
    const key = (name, down) => keys.notify_keyval(GLib.get_monotonic_time(), Clutter[`KEY_${name}`], down ? Clutter.KeyState.PRESSED : Clutter.KeyState.RELEASED);
    key('Alt_L', true);
    key('Tab', true);
    key('Tab', false);
    await wait(700);
    const popup = Main.layoutManager.uiGroup.get_children().find(each => each._switcherList);
    check(popup?.opacity === 255 && !part('grab')._held, 'Alt+Tab can be seen with the dashboard open', `${popup ? `opacity ${popup.opacity}` : 'no popup'}`);
    key('Alt_L', false);
    await wait(800);
    dash.close();
    await wait(1500);

    const bar = part('bar'), [pane] = [...bar._states];
    pane.text = null;
    pane.strip.set = () => {
        throw new Error('on purpose');
    };
    await wait(1500);
    check(!parasite._parts.includes(bar), 'the top bar steps aside when it fails');
    const styles = Main.extensionManager.lookup('barstyles@local').stateObj, apply = styles._apply;
    let ticks = 0;
    styles._apply = function (...args) {
        ticks++;
        return apply.apply(this, args);
    };
    await wait(2000);
    delete styles._apply;
    check(ticks > 0, 'and the bar styles go on', `${ticks} looks in two seconds`);

    // as the pods call it, for each line their program writes
    const pods = part('pods'), [sacs] = [...pods?._panes ?? []];
    if (sacs) {
        sacs.boxes.set = () => {
            throw new Error('on purpose');
        };
        let heard = true;
        try {
            sacs.place('none', [0, 0, 10, 10]);
        } catch {
            heard = false;
        }
        await wait(1500);
        check(heard && !part('pods'), 'the desktop pods go on without it when it fails', `${heard} ${!!part('pods')}`);
    } else {
        note('info no pods here');
    }

    part('flood')._wide = () => {
        throw new Error('on purpose');
    };
    dash.open();
    await wait(1500);
    check(!part('flood') && dash.screens.every(({content, wet}) => content.opacity === 255 && !wet), 'the dashboard opens all the same when the web fails',
        dash.screens.map(({content, wet}) => `${content.opacity} ${!!wet}`).join());
    dash.close();
    await wait(1200);
    check(Main.layoutManager._backgroundGroup.opacity === 255 && dash.screens.every(({actor}) => !actor.visible || !actor.mapped), 'and closes');
    dash.open();
    await wait(1500);
    check(dash.screens.every(({content}) => content.opacity === 255 && content.mapped), 'and opens again as in Lite');
    note('done');
}
