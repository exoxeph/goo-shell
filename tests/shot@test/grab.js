// SPDX-License-Identifier: GPL-3.0-or-later
// Venom's Alt+Tab: pictures of it on the way, every way to use it, that nothing is left behind, and what it costs.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {gpuTime, pace} from './cost.js';

const windows = () => global.display.get_tab_list(Meta.TabList.NORMAL, null);
const focused = () => global.display.focus_window?.get_title();

async function start(test, apps = ['org.gnome.Nautilus', 'org.gnome.Calculator', 'org.gnome.TextEditor']) {
    const {wait, note} = test, parasite = globalThis.__parasiteTest, now = () => GLib.get_monotonic_time();
    await wait(6000);
    Main.overview.hide();
    parasite._settings.set_string('style', 'venom');
    const binds = new Gio.Settings({schema_id: 'org.gnome.desktop.wm.keybindings'});
    binds.set_strv('switch-applications', ['<Super>Tab']);
    binds.set_strv('switch-windows', ['<Alt>Tab']);
    for (const [i, id] of apps.entries()) {
        const app = Shell.AppSystem.get_default().lookup_app(`${id}.desktop`);
        if (app?.get_n_windows())
            app.open_new_window(-1);
        else
            app?.activate();
        for (let n = 0; n < 100 && windows().length <= i; n++)
            await wait(100);
    }
    await wait(1500);
    const at = [[840, 220], [2580, 840], [340, 880], [1500, 500], [200, 200], [2200, 300]], {x, y} = Main.layoutManager.primaryMonitor;
    windows().reverse().forEach((window, i) => window.move_frame(true, x + at[i % 6][0] + i * 11, y + at[i % 6][1] + i * 9));
    await wait(600);
    const [keys, pointer] = globalThis._shotTestDevices, {PRESSED, RELEASED} = Clutter.KeyState;
    const key = (value, state) => keys.notify_keyval(now(), value, state);
    const tap = async value => {
        key(value, PRESSED);
        await wait(15);
        key(value, RELEASED);
        await wait(15);
    };
    const it = {parasite, key, tap, pointer, now,
        part: () => parasite._parts.find(p => p.name === 'grab'),
        hold: async () => {
            key(Clutter.KEY_Alt_L, PRESSED);
            await wait(20);
            await tap(Clutter.KEY_Tab);
        },
        settled: async () => {
            for (let i = 0; i < 100 && !it.part()?._held?.held?.every(({at}, k) => at.every((v, n) => v === it.part()._held.last?.[k]?.at[n])); i++) {
                if (it.part()?._held)
                    it.part()._held.last = it.part()._held.held;
                await wait(60);
            }
        },
        letGo: () => {
            const state = it.part()?._held;
            note(`let go: ${focused()} in front, chosen ${state?.popup?._selectedIndex} of ${state?.list.map(({window}) => window.get_title())}, modal ${Main.modalCount}`);
            key(Clutter.KEY_Alt_L, RELEASED);
        },
        shown: async () => {
            for (let i = 0; i < 60 && !it.part()?.shownCount; i++)
                await wait(10);
            return it.part()?.shownCount === 1;
        },
        check: (ok, name) => note(`${ok ? 'PASS' : 'FAIL'} ${name}`)};
    pace();         // or it is as slow as the computer is busy
    note(`windows: ${windows().map(w => w.get_title())}`);
    return it;
}

const frames = async ({shot, wait}, part, name, list) => {
    for (const t of list) {
        part().freeze(t);
        await wait(80);
        await shot(`${name}-${t.toFixed(2)}`);
    }
};

/** Held at points on the way, in both directions. */
async function look(test) {
    const {wait, shot} = test, {part, hold, letGo, shown, tap, check} = await start(test);
    await shot('a-before');
    part().manual(true);
    await hold();
    check(await shown(), 'it took Alt+Tab');
    await frames(test, part, 'b-open', [0.08, 0.16, 0.24, 0.34, 0.5]);
    part().manual(false);
    part().unfreeze();
    await wait(1200);
    await shot('c-held');
    await tap(Clutter.KEY_Tab);
    await wait(700);
    await shot('c-next');
    part().manual(true);
    letGo();
    await wait(200);
    await frames(test, part, 'd-shut', [0.06, 0.14, 0.24, 0.4]);
    part().manual(false);
    part().unfreeze();
    await wait(1200);
    await shot('e-after');
}

/** Eight windows of four kinds. */
async function many(test) {
    const {wait, shot} = test, {hold, letGo, parasite} = await start(test, ['org.gnome.Nautilus', 'org.gnome.Calculator', 'org.gnome.TextEditor',
        'org.gnome.Nautilus', 'org.gnome.TextEditor', 'org.gnome.Nautilus', 'org.gnome.TextEditor', 'org.gnome.Nautilus']);
    windows()[3].minimize();
    windows()[5].maximize(Meta.MaximizeFlags.BOTH);
    await wait(1000);
    await shot('m-before');
    await hold();
    await wait(1500);
    await shot('m-held');
    const {held, list, holds} = parasite._parts.find(p => p.name === 'grab')._held;
    list.forEach(({id, window}, i) => {
        const {box} = holds.get(id), [clone] = box.get_children();
        test.note(`${window.get_title()} ${window.minimized} at ${held[i].at.map(Math.round)}, box ${box.get_transformed_position().map(Math.round)}, clone ${clone.get_transformed_position().map(Math.round)} ${clone.get_transformed_size().map(Math.round)} scale ${box.scale_x.toFixed(2)}, source ${clone.source.width}x${clone.source.height} at ${clone.source.x},${clone.source.y}, frame ${Object.values(window.get_frame_rect())}`);
    });
    letGo();
    await wait(1200);
    await shot('m-after');
}

/** Every way to use it. */
async function check(test) {
    const {wait, shot, note} = test, it = await start(test), {part, hold, letGo, shown, tap, pointer, now, parasite, check: say} = it;
    // the cat comes and goes as it likes
    const first = Main.layoutManager.uiGroup.get_children(), more = () => Main.layoutManager.uiGroup.get_children().filter(each => !first.includes(each) && each.name !== 'gooVenomBar');
    const names = () => more().filter(each => each.style_class !== 'dash-label').map(each => `${each.constructor.name} ${each.name ?? ''} ${each.style_class ?? ''} ${each.width}x${each.height} ${each.visible}`);
    const clean = async (name, title) => {
        for (let i = 0; i < 60 && (i < 4 || part()?.shownCount); i++)
            await wait(50);
        await wait(200);
        say(!part()?.shownCount && names().length === 0 && Main.modalCount === 0 && (title === undefined || focused() === title),
            `${name}: nothing left, ${title ?? 'any'} in front (${focused()}, more: ${names()}, modal ${Main.modalCount})`);
    };
    const titles = () => windows().map(w => w.get_title());
    const middle = i => {
        const {held, monitor} = part()._held, [x, y, w, h] = held[i].at, s = part()._scale;
        return [monitor.x + (x + w / 2) * s, monitor.y + (y + h / 2) * s];
    };
    const click = async (x, y) => {
        pointer.notify_absolute_motion(now(), x, y);
        await wait(40);
        for (const state of [Clutter.ButtonState.PRESSED, Clutter.ButtonState.RELEASED]) {
            pointer.notify_button(now(), Clutter.BUTTON_PRIMARY, state);
            await wait(20);
        }
    };
    await hold();
    say(await shown(), 'Alt+Tab');
    let list = titles();        // only now: a window that took its time may have come to the front meanwhile
    say(!parasite._parts.find(p => p.name === 'switcher').shownCount, "Lite's goo stays away");
    await wait(700);
    letGo();
    await clean('the next one', list[1]);
    list = titles();
    await hold();
    await wait(400);
    await tap(Clutter.KEY_Tab);
    await wait(300);
    letGo();
    await clean('the one after', list[2]);
    list = titles();
    await hold();
    letGo();
    await wait(60);
    say(!part().shownCount, 'a quick Alt+Tab shows nothing');
    await clean('quick', list[1]);
    list = titles();
    await hold();
    await wait(260);
    letGo();
    await clean('let go midway', list[1]);
    list = titles();
    await hold();
    await wait(500);
    await tap(Clutter.KEY_Escape);
    letGo();
    await clean('Esc', list[0]);
    await hold();
    await wait(600);
    await it.settled();
    await click(...middle(2));
    letGo();
    await clean('a click on the third', list[2]);
    list = titles();
    await hold();
    await wait(600);
    await it.settled();
    const at = middle(2);
    pointer.notify_absolute_motion(now(), at[0] - 9, at[1]);
    await wait(40);
    pointer.notify_absolute_motion(now(), ...at);
    await wait(400);
    letGo();
    await clean('pointing at the third', list[2]);
    list = titles();
    await hold();
    await wait(700);
    await click(60, 1300);
    letGo();
    await clean('a click beside them', list[0]);
    // again before the last has let go
    await hold();
    await wait(500);
    letGo();
    await wait(60);
    await hold();
    await wait(400);
    say(part().shownCount === 1, 'twice in a row');
    letGo();
    await clean('twice in a row');
    // a minimised one
    list = titles();
    windows()[1].minimize();
    await wait(900);
    const small = windows().find(w => w.minimized), order = titles();
    await hold();
    await wait(400);
    for (let i = 1; i < order.indexOf(small.get_title()); i++)
        await tap(Clutter.KEY_Tab);
    await wait(400);
    await shot('k-minimised');
    letGo();
    await clean('a minimised one', small.get_title());
    say(!small.minimized, 'and it is back');
    // Lite and back while it is up, and reduced animations
    await hold();
    await wait(500);
    parasite._settings.set_string('style', 'lite');
    await wait(200);
    await shot('k-to-lite');
    say(!part(), 'to Lite while it is up');
    letGo();
    await wait(1500);
    await clean('to Lite');
    parasite._settings.set_string('style', 'venom');
    await wait(300);
    const desk = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
    desk.set_boolean('enable-animations', false);
    await wait(200);
    await hold();
    await wait(400);
    say(!part().shownCount, 'reduced animations: not this');
    letGo();
    await wait(300);
    desk.set_boolean('enable-animations', true);
    await clean('reduced animations');
    // Super+Tab: apps, and one that is closed there
    it.key(Clutter.KEY_Super_L, Clutter.KeyState.PRESSED);
    await wait(20);
    await tap(Clutter.KEY_Tab);
    say(await shown(), 'Super+Tab');
    await wait(700);
    await shot('k-apps');
    const before = part()._held.list.length;
    await tap(Clutter.KEY_q);
    await wait(1500);
    await shot('k-one-closed');
    say(part().shownCount === 1 && part()._held.list.length === before - 1, `one closed with Q: ${before} to ${part()._held?.list.length}`);
    it.key(Clutter.KEY_Super_L, Clutter.KeyState.RELEASED);
    await clean('Super+Tab');
    // from another workspace
    const other = windows()[1];
    other.change_workspace_by_index(1, true);
    await wait(500);
    it.key(Clutter.KEY_Super_L, Clutter.KeyState.PRESSED);
    await wait(20);
    await tap(Clutter.KEY_Tab);
    await wait(700);
    it.key(Clutter.KEY_Super_L, Clutter.KeyState.RELEASED);
    await clean('from another workspace');
    note('done');
}

/** The screen locked just after it was let go, and unlocked. */
async function lock(test) {
    const {wait, shot, note} = test, {hold, letGo, check: say} = await start(test);
    await hold();
    await wait(400);
    letGo();
    await wait(60);
    Main.screenShield.lock(false);
    await wait(2500);
    Main.screenShield.deactivate(false);
    await wait(6000);
    note(`mode ${Main.sessionMode.currentMode}, modal ${Main.modalCount}`);
    say(globalThis.__parasiteTest?.partNames.includes('grab'), 'there after an unlock');
    await hold();
    await wait(500);
    say(globalThis.__parasiteTest._parts.find(p => p.name === 'grab').shownCount === 1, 'and it works');
    letGo();
    await wait(1200);
    await shot('k-last');
    note('done');
}

/** The next window, twelve times, in one mode: whether the one that was chosen always comes to the front. */
async function choose(test, style) {
    const {wait, note} = test, it = await start(test);
    it.parasite._settings.set_string('style', style);
    await wait(300);
    for (let i = 0; i < 12; i++) {
        const list = windows().map(w => w.get_title());
        await it.hold();
        await wait(400);
        await it.tap(Clutter.KEY_Tab);
        await wait(300);
        it.key(Clutter.KEY_Alt_L, Clutter.KeyState.RELEASED);
        const seen = [];
        for (const ms of [50, 300, 900]) {
            await wait(ms);
            seen.push(focused());
        }
        note(`${seen.at(-1) === list[2] ? 'OK' : 'MISSED'} ${style} ${i}: wanted ${list[2]}, had ${seen}`);
    }
}
/** With the mouse: a click on each, and pointing at each, a few times. */
async function mouse(test) {
    const {wait} = test, it = await start(test), {part, hold, letGo, pointer, now} = it;
    for (let i = 0; i < 12; i++) {
        const list = windows().map(w => w.get_title()), k = 2 - i % 3, clicked = i % 2;
        await hold();
        await wait(600);
        await it.settled();
        const state = part()._held, {popup, monitor} = state, [x, y, w, h] = state.held[k].at, s = part()._scale;
        const to = [monitor.x + (x + w / 2) * s, monitor.y + (y + h / 2) * s];
        pointer.notify_absolute_motion(now(), to[0] - 9, to[1]);
        await wait(40);
        pointer.notify_absolute_motion(now(), ...to);
        await wait(40);
        const said = `active ${popup.mouseActive}, at ${global.get_pointer().slice(0, 2)} for ${to.map(Math.round)}, chosen ${popup._selectedIndex}, held ${state.held.map(({at}) => at.map(Math.round).join(' '))}`;
        if (clicked) {
            for (const each of [Clutter.ButtonState.PRESSED, Clutter.ButtonState.RELEASED]) {
                pointer.notify_button(now(), Clutter.BUTTON_PRIMARY, each);
                await wait(20);
            }
        }
        await wait(300);
        const chosen = popup._selectedIndex;
        letGo();
        await wait(900);
        it.check(focused() === list[k], `${i} ${clicked ? 'click' : 'point'} ${k}: ${list[k]}, had ${focused()}; ${said}, then ${chosen}`);
    }
}
const chooseLite = test => choose(test, 'lite'), chooseVenom = test => choose(test, 'venom');

/** Frame times and what the graphics chip does, in both modes. */
async function cost(test) {
    const {wait, note} = test, {parasite, hold, letGo, tap} = await start(test);
    let marks = null;
    global.stage.connect('after-paint', () => marks?.push(GLib.get_monotonic_time()));
    for (const style of ['lite', 'venom']) {
        parasite._settings.set_string('style', style);
        await wait(1500);
        for (let round = 0; round < 3; round++) {
            for (const [name, act, ms] of [['open', hold, 800], ['next', () => tap(Clutter.KEY_Tab), 500], ['shut', letGo, 600]]) {
                marks = [];
                const g = gpuTime();
                await act();
                await wait(ms);
                const gaps = marks.slice(1).map((e, i) => (e - marks[i]) / 1000).filter(gap => name !== 'open' || gap < 140).sort((a, b) => a - b);
                const at = q => gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * q))]?.toFixed(1);
                note(`COST ${style} ${name}: ${marks.length} frames, ${((gpuTime() - g) / 1e6 / marks.length).toFixed(1)} ms of graphics each, gaps middle ${at(0.5)} 95% ${at(0.95)} worst ${at(1)}`);
                marks = null;
            }
            await wait(900);
        }
    }
    note('done');
}

/** How long the keys of many openings wait, in both modes: a stall shows as one far longer than the rest. */
async function stall(test) {
    const {wait, note} = test, {hold, letGo, parasite} = await start(test);
    for (const style of ['lite', 'venom', 'lite', 'venom']) {
        parasite._settings.set_string('style', style);
        await wait(900);
        const took = [];
        for (let i = 0; i < 8; i++) {
            const t = Date.now();
            await hold();
            took.push(Date.now() - t);
            await wait(350);
            letGo();
            await wait(700);
        }
        note(`COST ${style}: ${took} ms`);
    }
}

export {start};
export default {stall, look, many, check, lock, mouse, cost, chooseLite, chooseVenom};
