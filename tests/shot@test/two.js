// SPDX-License-Identifier: GPL-3.0-or-later
// Venom with a second screen (SECOND=2560x1440 for shell-shot.sh): used there, and taken away in the middle of everything.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {pace} from './cost.js';
import {start as board} from './flood.js';
import {start as tabs} from './grab.js';
import {start as sacs} from './sacs.js';
import {start as previews} from './pull.js';
import {start as bar} from './strip.js';
import {start as apps} from './web.js';

const FILES = 'org.gnome.Nautilus';
const NAME = 'org.gnome.Mutter.DisplayConfig';
const ask = (method, args) => new Promise((resolve, reject) => Gio.DBus.session.call(NAME, '/org/gnome/Mutter/DisplayConfig', NAME, method, args, null, 0, -1, null,
    (bus, result) => {
        try {
            resolve(bus.call_finish(result));
        } catch (e) {
            reject(e);
        }
    }));

/** Pulls the second screen out, or plugs it in again. */
async function plug(on) {
    const [serial, monitors] = (await ask('GetCurrentState', null)).recursiveUnpack();
    let x = 0;
    const list = monitors.slice(0, on ? 2 : 1).map(([[connector], modes], i) => {
        const [id, width] = modes.find(mode => mode[6]['is-current']) ?? modes[0], at = x;
        x += width;
        return [at, 0, 2, 0, i === 0, [[connector, id, {}]]];
    });
    await ask('ApplyMonitorsConfig', new GLib.Variant('(uua(iiduba(ssa{sv}))a{sv})', [serial, 1, list, {}]));
}
const screens = () => Main.layoutManager.monitors;
const inside = ([x, y, w, h], m) => x >= m.x - 2 && y >= m.y - 2 && x + w <= m.x + m.width + 2 && y + h <= m.y + m.height + 2;
const boxOf = actor => [...actor.get_transformed_position(), ...actor.get_transformed_size()];
/** Out while `act` is on its way, and in again. */
async function pulled({wait}, act, ms) {
    act();
    await wait(ms);
    await plug(false);
    await wait(1500);
}

async function web(test) {
    const {wait, shot, note} = test, it = await apps(test), {open, rests, part, states, say, check} = it;
    pace();
    note(`info screens ${screens().map(m => [m.x, m.y, m.width, m.height])}`);
    check(screens().length === 2, 'two screens');
    const win = await open(FILES);
    await rests();
    const there = async () => {
        win.unmaximize(Meta.MaximizeFlags.BOTH);
        win.move_resize_frame(true, screens()[1].x + 400, 260, 1500, 900);
        await wait(700);
    };
    await there();
    check(win.get_monitor() === 1, 'a window on the second screen');
    for (const [name, act, t] of [['down', () => win.minimize(), 0.12], ['up', () => win.activate(0), 0.22]]) {
        part().manual(true);
        act();
        for (let i = 0; i < 100 && !states().some(each => each.growth.shown); i++)
            await wait(16);
        part().freeze(t);
        await wait(150);
        const layer = states()[0]?.layer;
        note(`info ${name}: layer ${layer && boxOf(layer).map(Math.round)}, window ${Object.values(win.get_frame_rect())}`);
        await shot(`web-${name}`);
        part().manual(false);
        part().unfreeze();
        await rests();
        say(`${name} on the second screen`, win.minimized === (name === 'down'));
    }
    for (const ms of [60, 200]) {
        await pulled(test, () => win.minimize(), ms);
        await rests();
        say(`unplugged ${ms} ms into going down`, screens().length === 1 && win.minimized);
        await plug(true);
        await wait(1500);
        await there();
        win.minimize();
        await rests();
        await pulled(test, () => win.activate(0), ms);
        await rests();
        say(`unplugged ${ms} ms into coming up`, !win.minimized && win.get_monitor() === 0);
        await plug(true);
        await wait(1500);
        await there();
    }
    await pulled(test, () => win.delete(0), 80);
    await rests();
    say('unplugged as it closed');
}

async function pull(test) {
    const taskbar = new Gio.Settings({schema_id: 'org.gnome.shell.extensions.zorin-taskbar'});
    taskbar.set_boolean('multi-monitors', true);
    const {wait, shot, note} = test, it = await previews(test), {pane, rests, away, gone, sheets, until, check} = it, bars = () => global.zorinTaskbar?.panels ?? [];
    note(`info taskbars ${bars().map(p => p.monitor?.index)}`);
    const over = panel => {
        const icon = panel.taskbar._box.get_children().find(each => each.child?._delegate?.app?.get_id() === `${FILES}.desktop`), [x, y, w, h] = boxOf(icon);
        it.point(x + w / 2, y + h / 2);
    };
    const second = () => bars().find(p => p.monitor?.index === 1);
    check(second(), 'a taskbar on the second screen');
    if (!second())
        return;
    const box = () => boxOf(second().taskbar.previewMenu.menu ?? second().taskbar.previewMenu);
    over(second());
    check(await until(() => pane()), 'a preview there is Venom’s');
    await wait(160);
    await shot('pull-opening');
    await rests();
    await shot('pull-there');
    const sheet = sheets()[0];
    note(`info sheet ${sheet && boxOf(sheet).map(Math.round)}, box ${box().map(Math.round)}`);
    check(sheet && inside(box(), screens()[1]) && sheets().every(each => boxOf(each)[0] >= screens()[1].x - 60), 'and stays on that screen');
    away();
    await gone();
    check(!sheets().length && !pane(), 'gone again');
    for (const ms of [120, 1500]) {
        over(second());
        await until(() => pane());
        await wait(ms);
        await plug(false);
        it.point(1900, 1000);
        await wait(3000);
        check(!sheets().length && !pane(), `unplugged after ${ms} ms: ${sheets().length} sheets, state ${!!pane()}`);
        over(bars()[0]);
        check(await until(() => pane()), 'and the first screen’s works on');
        away();
        await gone();
        await plug(true);
        await wait(3500);
    }
}

async function grab(test) {
    const {wait, shot} = test, it = await tabs(test), {part, hold, letGo, shown, check} = it;
    const list = global.display.get_tab_list(Meta.TabList.NORMAL, null);
    list[0].move_frame(true, screens()[1].x + 300, 200);
    await wait(700);
    await hold();
    check(await shown(), 'held');
    await wait(1200);
    await shot('grab-held');
    letGo();
    await wait(1200);
    const left = () => part()?.shownCount || Main.modalCount;
    check(!left(), 'let go: nothing left');
    await shot('grab-after');
    for (const ms of [80, 900]) {
        await hold();
        await wait(ms);
        await plug(false);
        await wait(900);
        letGo();
        await wait(1500);
        const wrong = global.get_window_actors().filter(a => a.meta_window.get_window_type() === Meta.WindowType.NORMAL && (!a.visible || a.opacity !== 255 || a.scale_x !== 1));
        check(!left() && !wrong.length, `unplugged after ${ms} ms: shown ${part()?.shownCount}, modal ${Main.modalCount}, wrong ${wrong.length}`);
        await plug(true);
        await wait(1500);
        list[0].move_frame(true, screens()[1].x + 300, 200);
        await wait(500);
    }
}

async function flood(test) {
    const {wait, shot} = test, it = await board(test), {d, rest, page, part, check} = it;
    await it.welcome();
    d.open();
    await rest();
    await shot('flood-open');
    d.close();
    await rest();
    const shut = () => !page()?.visible && !part()?.shownCount && Main.modalCount === 0 && Main.layoutManager._backgroundGroup.opacity === 255;
    check(shut(), 'opened and shut');
    for (const [name, act, ms] of [['opening', () => d.open(), 200], ['open', () => d.open(), 1500], ['shutting', () => d.close(), 150]]) {
        if (name === 'shutting') {
            d.open();
            await rest();
        }
        await pulled(test, act, ms);
        await rest();
        await shot(`flood-unplugged-${name}`);
        d.close();
        await rest();
        await wait(900);
        check(shut(), `unplugged ${name}: page ${page()?.visible}, shown ${part()?.shownCount}, modal ${Main.modalCount}, wallpaper ${Main.layoutManager._backgroundGroup.opacity}`);
        await plug(true);
        await wait(1800);
        d.open();
        await rest();
        check(page()?.visible && content(it), `${name}: opens again with both`);
        d.close();
        await rest();
    }
}
const content = ({content: c}) => c()?.opacity === 255;

async function strip(test) {
    const {wait, shot, note} = test, it = await bar(test), {rests, pane, check} = it;
    pace();
    for (const [a, b] of [['spread', 'grouped'], ['grouped', 'capsule'], ['capsule', 'bezel']]) {
        it.bar.setMode(a);
        await rests();
        await pulled(test, () => it.bar.setMode(b), 200);
        await rests();
        check(pane() && screens().length === 1, `unplugged from ${a} to ${b}`);
        await shot(`strip-${b}`);
        await plug(true);
        await wait(1500);
        await rests();
        check(!it.part()._clock.is_playing(), `still again in ${b}`);
        await shot(`strip-${b}-both`);
    }
    note(`info ${screens().length} screens`);
}

/** The pods are on the first screen, whichever that is. */
async function pods(test) {
    const {wait, shot} = test, it = await sacs(test, 'venom', all => all.map(p => (p.id === 'pictures' ? {...p, at: [1500, 900]} : p))), {box, check, rests, click, lobe, layers, wins} = it;
    const there = () => Math.hypot(box('pictures')[0] - 1500, box('pictures')[1] - 900) < 3;
    check(screens().length === 2 && there(), `on the first of two: ${box('pictures')}`);
    await click(lobe('papers'));
    await wait(120);
    await plug(false);
    await wait(2500);
    await rests();
    check(there() && !layers().length, `unplugged while one opens: ${box('pictures')}, ${wins()}`);
    await plug(true);
    await wait(2500);
    await click(it.empty);
    await rests();
    check(there() && wins().length === 1 && !layers().length, `plugged in again: ${box('pictures')}, ${wins()}`);
    await it.drag([1600, 918], [2300, 300]);        // onto the second screen: not there
    await rests();
    const [x, , w] = box('pictures');
    check(x + w <= it.pods().area().width / it.s, `kept on its screen: ${box('pictures')}`);
    await shot('pods-both');
}

/** Locked and unlocked over and over, the mouse in another place each time, the add-ons starting their windows afresh. */
async function unlocks(test) {
    const {wait, note} = test, it = await apps(test), [, pointer] = globalThis._shotTestDevices;
    await it.open(FILES);
    const spots = [[1900, 1000], [3839, 2399], [0, 0], [9000, 9000], [-50, -50], [60, 2370]];
    for (let i = 0; i < 12; i++) {
        Main.screenShield.lock(false);
        await wait(900);
        pointer.notify_absolute_motion(GLib.get_monotonic_time(), ...spots[i % spots.length]);
        await wait(300);
        Main.screenShield.deactivate(false);
        await wait(i % 2 ? 900 : 3300);
        note(`info ${i}: mouse ${global.get_pointer().slice(0, 2)}`);
    }
    note('PASS twelve unlocks');
}

export default {web, pull, grab, flood, strip, unlocks, pods};
