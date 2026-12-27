// SPDX-License-Identifier: GPL-3.0-or-later
// Venom mode's island: pictures of it on the way, that it leaves nothing behind, and what it costs.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import System from 'system';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {gpuMemory, gpuTime, memory, pace} from './cost.js';

const find = () => Main.layoutManager.uiGroup.get_children().find(a => a.name === 'isleIsland');

async function start({wait, note}, style = 'venom') {
    try {
        GLib.spawn_async(null, [GLib.get_home_dir() + '/.local/bin/isled'], null, GLib.SpawnFlags.DEFAULT, null);
    } catch {}
    await wait(9000);
    Main.overview.hide();
    await wait(2000);
    const parasite = globalThis.__parasiteTest, home = globalThis.__isleHomeTest;
    parasite._settings.set_string('style', style);
    await wait(300);
    const check = (ok, name) => note(`${ok ? 'PASS' : 'FAIL'} ${name}`);
    const part = () => parasite._parts.find(p => p.name === 'venom');
    const escape = () => {
        const kb = globalThis._shotTestDevices[0];
        for (const state of [Clutter.KeyState.PRESSED, Clutter.KeyState.RELEASED])
            kb.notify_keyval(GLib.get_monotonic_time(), Clutter.KEY_Escape, state);
    };
    const open = async () => {
        for (let i = 0; i < 10 && !home.openHome(); i++)
            await wait(300);
    };
    return {parasite, home, check, part, escape, open};
}

/** Held at points on the way, in both directions. */
export async function venomLook(test) {
    const {wait, note, shot} = test;
    const {part, open, escape, check} = await start(test);
    check(!!part(), 'the part is there');
    await shot('v-0-rest');
    part().manual(true);
    await open();
    for (const t of [0.0, 0.08, 0.16, 0.26, 0.38, 0.52, 0.68, 0.84]) {
        part().freeze(t);
        await wait(80);
        await shot(`v-1-open-${t.toFixed(2)}`);
    }
    const [state] = part()._items();
    note(`paint box ${JSON.stringify(find().get_paint_box())} at ${find().x} ${find().width}x${find().height}, resource scale ${state?.growth.canvas?.get_resource_scale()}, theme scale ${part()._scale}`);
    part().manual(false);
    part().unfreeze();
    await wait(2000);
    await shot('v-2-open');
    part().manual(true);
    escape();
    await wait(100);
    for (const t of [0.05, 0.2, 0.4, 0.6, 0.8]) {
        part().freeze(t);
        await wait(80);
        await shot(`v-3-close-${t.toFixed(2)}`);
    }
    part().manual(false);
    part().unfreeze();
    await wait(1500);
    await shot('v-4-closed');
    note('done');
}

/** Frame times and what the graphics chip does while it opens and closes, in both modes. */
export async function venomCost(test) {
    const {wait, note} = test;
    const {parasite, part, open, escape} = await start(test);
    pace();
    let marks = null;
    global.stage.connect('before-update', () => marks?.begin.push(GLib.get_monotonic_time()));
    global.stage.connect('after-paint', () => marks?.end.push(GLib.get_monotonic_time()));
    const sample = async (name, act, ms) => {
        marks = {begin: [], end: []};
        const g = gpuTime(), t = GLib.get_monotonic_time();
        await act();
        await wait(ms);
        const {end} = marks, spent = (gpuTime() - g) / 1e6;
        marks = null;
        const gaps = end.slice(1).map((e, i) => (e - end[i]) / 1000).sort((a, b) => a - b);
        const at = q => gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * q))]?.toFixed(1);
        note(`COST ${name}: ${end.length} frames, ${(spent / Math.max(1, end.length)).toFixed(1)} ms of graphics each, gaps middle ${at(0.5)} 95% ${at(0.95)} worst ${at(1)} ms (${((GLib.get_monotonic_time() - t) / 1000).toFixed(0)} ms)`);
    };
    for (const style of ['lite', 'venom']) {
        parasite._settings.set_string('style', style);
        await sample(`${style} switched on`, async () => {}, 1500);
        for (let i = 0; i < (style === 'lite' ? 2 : 3); i++) {
            const own = [];
            if (part()) {
                const step = part()._step;
                part()._step = function (...args) {
                    const t = GLib.get_monotonic_time(), r = step.apply(this, args);
                    own.push(GLib.get_monotonic_time() - t);
                    return r;
                };
            }
            await sample(`${style} open ${i + 1}`, open, 700);
            await wait(800);
            await sample(`${style} close ${i + 1}`, escape, 500);
            await wait(800);
            if (own.length) {
                note(`COST own code: ${own.length} frames, ${(own.reduce((a, b) => a + b, 0) / own.length / 1000).toFixed(2)} ms each, worst ${(Math.max(...own) / 1000).toFixed(1)}`);
                delete part()._step;
            }
        }
    }
    note('done');
}

/** Turned round midway, switched off midway, with reduced animations, after a lock: Isle is always left as it was. */
export async function venomCheck(test) {
    const {wait, note, shot} = test;
    const {parasite, home, part, open, escape, check} = await start(test);
    const settings = parasite._settings, island = find();
    const plain = () => island.get_effects().length === effects && !Object.hasOwn(island, 'opacity');
    const effects = island.get_effects().length, sheets = () => Main.layoutManager.uiGroup.get_children().filter(each => each.name !== 'gooVenomBar');
    const before = new Set(sheets()), more = () => sheets().filter(each => !before.has(each) && each.style_class !== 'dash-label');        // Zorin's taskbar makes its labels anew when it likes
    const clean = async (name, height) => {
        for (let i = 0; i < 80 && (i < 5 || island.moving || part()?.shownCount); i++)
            await wait(100);
        check(plain() && !more().length && !part()?.shownCount, `${name}: nothing left (${island.get_effects().length} effects, more: ${more()})`);
        check(height > 0 === island.height > 600, `${name}: Isle has the right size (${island.height})`);
    };
    const parts = () => parasite.partNames.join(' ');
    check(parts().endsWith('venom barbs') && parts().includes('island'), `Venom has its parts, and Lite's for the rest: ${parts()}`);
    await open();
    await wait(120);
    check(part().shownCount === 1, 'it shows on the way');
    await shot('c-1-opening-live');
    await clean('open', 1);
    escape();
    await wait(60);
    check(part().shownCount === 1, 'and on the way back');
    await clean('closed', 0);

    await open();
    await wait(250);
    escape();
    await wait(100);
    await open();
    await clean('closed and opened again midway', 1);
    escape();
    await wait(130);
    await open();
    await wait(130);
    escape();
    await clean('opened and closed again midway', 0);

    await open();
    await wait(200);
    settings.set_string('style', 'lite');
    await wait(50);
    check(plain() && !Object.hasOwn(island, 'morph'), 'to Lite midway: Isle has its own methods and effects');
    check(!parts().includes('venom'), `Lite is what it was: ${parts()}`);
    await clean('to Lite midway', 1);
    settings.set_string('style', 'venom');
    await wait(300);
    escape();
    await wait(60);
    check(part().shownCount === 1, 'switched on with the panel open, it closes it');
    await clean('switched on while open', 0);
    settings.set_boolean('island', false);
    check(!parts().includes('venom') && !parts().includes('barbs'), 'the island switch turns it off');
    settings.set_boolean('island', true);

    const look = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
    look.set_boolean('enable-animations', false);
    await wait(200);
    await open();
    await wait(60);
    check(!part().shownCount && island.height > 600, 'reduced animations: there at once, without goo');
    escape();
    look.set_boolean('enable-animations', true);
    settings.set_string('speed', 'light');
    await wait(500);
    await open();
    await wait(100);
    check(!part().shownCount, 'goo speed Light: Isle moves by itself');
    escape();
    settings.set_string('speed', 'normal');
    await wait(1200);

    // the pointer over the island and away again
    const pointer = globalThis._shotTestDevices[1], [x, y] = [island.x + island.width / 2, island.y + island.height / 2];
    const to = (px, py) => pointer.notify_absolute_motion(GLib.get_monotonic_time(), px, py);
    const barbs = () => parasite._parts.find(p => p.name === 'barbs');
    to(x, y + 400);
    await wait(100);
    // brushed past: resting on it opens it
    for (let n = 0; n < 5 && !barbs().shownCount; n++) {
        to(x, y);
        for (let i = 0; i < 100 && !island.hovered; i++)
            await wait(2);
        to(x + 60, y + 130);
        for (let i = 0; i < 25 && !(barbs()._items().next().value?.reach?.t > 0.3 && barbs().shownCount); i++)
            await wait(20);
    }
    note(`hovered ${island.hovered}, pointer ${global.get_pointer()}, island ${island.x} ${island.width}x${island.height}`);
    check(barbs().shownCount === 1, 'barbs reach after the pointer');
    await shot('c-2-barbs');
    for (let i = 0; i < 40 && barbs().shownCount; i++)
        await wait(100);
    check(!barbs().shownCount && !barbs()._clock.is_playing(), 'and are gone, with their clock');

    await open();
    await wait(150);
    Main.screenShield.lock(false);
    await wait(2500);
    Main.screenShield.deactivate(false);
    for (let i = 0; i < 100 && !(find()?.mapped && globalThis.__parasiteTest && globalThis.__isleHomeTest); i++)
        await wait(100);
    await wait(1000);
    const now = globalThis.__parasiteTest;
    check(now?.partNames.includes('venom'), 'there after an unlock');
    escape();
    await wait(1500);
    const again = find();
    for (let i = 0; i < 10 && !globalThis.__isleHomeTest.openHome(); i++)
        await wait(300);
    await wait(150);
    check(now._parts.find(p => p.name === 'venom').shownCount === 1, 'and it works');
    await wait(1500);
    check(again.height > 600 && home !== undefined, 'the panel is open');
    await shot('c-3-after-unlock');
    note('done');
}

/** The light theme. */
export async function venomLight(test) {
    const {wait, shot} = test;
    const {part, open, escape, check} = await start(test);
    check(!!part(), 'the part is there');
    part().manual(true);
    await open();
    await wait(700);
    for (const t of [0.16, 0.6]) {
        part().freeze(t);
        await wait(80);
        await shot(`l-${t}`);
    }
    part().manual(false);
    part().unfreeze();
    await wait(1500);
    part().manual(true);
    escape();
    await wait(700);
    for (const t of [0.15, 0.4, 0.65]) {
        part().freeze(t);
        await wait(80);
        await shot(`l-close-${t}`);
    }
}

/** Memory over 24 times. */
export async function venomMemory(test) {
    const {wait, note} = test;
    const {parasite, part, open, escape} = await start(test);
    let frames = 0;
    global.stage.connect('after-paint', () => frames++);
    const say = name => note(`COST ${name}: ${memory()} MB, graphics ${JSON.stringify(gpuMemory())}`);
    parasite._settings.set_string('style', GLib.getenv('CARD_BOARD') || 'venom');
    await wait(1500);
    say('before');
    for (let i = 1; i <= 24; i++) {
        await open();
        await wait(850);
        escape();
        await wait(100);
        if (i === 12)
            say('closing');
        await wait(700);
        if (i % 6 === 0)
            say(`after ${i} times`);
    }
    frames = 0;
    await wait(12000);
    say(`12 seconds later, ${frames} frames in them, clock ${part()?._clock.is_playing() ?? 'none'}`);
    System.gc();
    await wait(2000);
    say('tidied');
    note('done');
}

/** The heaviest moment: held at points on the way and drawn again and again, on an empty desktop and over a window; and
 * how long the desktop stands still when the mode is switched on. */
export async function venomPeak(test) {
    const {wait, note} = test;
    const {parasite, part, open, escape} = await start(test, 'lite');
    pace();
    let last = 0, worst = 0, count = 0;
    global.stage.connect('after-paint', () => {
        const now = GLib.get_monotonic_time();
        worst = Math.max(worst, now - last);
        last = now;
        count++;
    });
    const ticks = new Clutter.Timeline({actor: global.stage, duration: 1000, repeat_count: -1});
    let draw = () => {};
    ticks.connect('new-frame', () => {
        global.stage.queue_redraw();
        draw();
    });
    ticks.start();
    await wait(500);
    worst = 0;
    parasite._settings.set_string('style', 'venom');
    await wait(3000);
    note(`COST switched on: the longest frame ${(worst / 1000).toFixed(0)} ms`);
    const points = async (name, list) => {
        for (const t of list) {
            part().freeze(t);
            await wait(150);
            const [g, n] = [gpuTime(), count];
            await wait(700);
            note(`COST ${name} ${t}: ${((gpuTime() - g) / 1e6 / (count - n)).toFixed(1)} ms of graphics a frame, ${count - n} frames`);
        }
    };
    for (const over of ['desktop', 'window']) {
        if (over === 'window') {
            GLib.spawn_async(null, ['gnome-text-editor', '--standalone'], null, GLib.SpawnFlags.SEARCH_PATH, null);
            await wait(4000);
            global.display.focus_window?.maximize(3);
            await wait(1000);
        }
        part().manual(true);
        const base = [gpuTime(), count];
        await wait(700);
        note(`COST ${over}, nothing moving: ${((gpuTime() - base[0]) / 1e6 / (count - base[1])).toFixed(1)} ms`);
        draw = () => {
            for (const state of part()?._items() ?? []) {
                state.growth.canvas?.queue_redraw();
                for (const on of state.cuts.keys())
                    on.queue_redraw();
            }
        };
        await open();
        await wait(900);
        await points(`${over}, opening`, [0.1, 0.25, 0.4, 0.55, 0.7, 0.85]);
        part().manual(false);
        part().unfreeze();
        await wait(1200);
        part().manual(true);
        escape();
        await wait(900);
        await points(`${over}, closing`, [0.15, 0.4, 0.65]);
        part().manual(false);
        part().unfreeze();
        await wait(1000);
        draw = () => {};
    }
    note('done');
}

/** One of Isle's own, smaller pages. */
export async function venomSmall(test) {
    const {wait, shot} = test;
    const {part, escape, check} = await start(test);
    const {_controller} = Main.extensionManager.lookup('isle@zickrian.github.io').stateObj;
    part().manual(true);
    _controller._toggleFromKeyboard('focus');
    await wait(1200);
    for (const t of [0.1, 0.3, 0.45, 0.65]) {
        part().freeze(t);
        await wait(80);
        await shot(`s-open-${t}`);
    }
    check(part().shownCount === 1 && find().height > 200, `it opens with the web: ${find().width}x${find().height}`);
    part().manual(false);
    part().unfreeze();
    await wait(1200);
    check(!part().shownCount && find().get_effects().length === 0, 'open, nothing left');
    escape();
    await wait(1500);
    check(!part().shownCount && find().height < 100, 'closed');
}
