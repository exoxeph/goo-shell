// SPDX-License-Identifier: GPL-3.0-or-later
// Venom mode's GitHub panel: pictures of it on the way, that it leaves nothing behind, and what it costs.
import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Mtk from 'gi://Mtk';
import System from 'system';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {gpuTime, pace} from './cost.js';

const button = () => Main.panel.statusArea['codepulse@local'];
const menu = () => button().menu;

async function start({wait, note}, style = 'venom') {
    try {
        GLib.spawn_async(null, [GLib.get_home_dir() + '/.local/bin/isled'], null, GLib.SpawnFlags.DEFAULT, null);
    } catch {}
    await wait(9000);
    Main.overview.hide();
    await wait(2000);
    const parasite = globalThis.__parasiteTest, code = globalThis.__codepulseTest, now = () => GLib.get_monotonic_time();
    parasite._settings.set_string('style', style);
    code.setIdentity('Goo Demo', 'demo@example.com');
    code.setProjects([]);
    await code.fixtures();
    await wait(1500);
    const [keys, pointer] = globalThis._shotTestDevices;
    const click = async (x, y) => {
        pointer.notify_absolute_motion(now(), x, y);
        await wait(40);
        for (const state of [Clutter.ButtonState.PRESSED, Clutter.ButtonState.RELEASED])
            pointer.notify_button(now(), Clutter.BUTTON_PRIMARY, state);
        await wait(20);
    };
    const press = async actor => {
        let [x, y] = actor.get_transformed_position(), [w, h] = actor.get_transformed_size();
        // not laid out yet, just after an unlock: a pointer sent nowhere takes Mutter down with the next window
        for (let i = 0; i < 100 && ![x, y, w, h].every(Number.isFinite); i++) {
            if (!i)
                note(`no place yet: ${[x, y, w, h]}`);
            await wait(50);
            [x, y] = actor.get_transformed_position();
            [w, h] = actor.get_transformed_size();
        }
        note(`pointer to ${[x + w / 2, y + h / 2]}`);
        await click(x + w / 2, y + h / 2);
    };
    const escape = () => {
        for (const state of [Clutter.KeyState.PRESSED, Clutter.KeyState.RELEASED])
            keys.notify_keyval(now(), Clutter.KEY_Escape, state);
    };
    const part = () => parasite._parts.find(p => p.name === 'github');
    // clicked, and again when a busy computer missed it
    const open = async () => {
        for (let i = 0, was = menu().isOpen; i < 5 && menu().isOpen === was; i++) {
            await press(button());
            for (let n = 0; n < 20 && menu().isOpen === was; n++)
                await wait(20);
        }
    };
    return {parasite, code, part, click, press, escape, open,
        check: (ok, name) => note(`${ok ? 'PASS' : 'FAIL'} ${name}`)};
}

async function hold(test, {part, open, escape}, name, there, back) {
    const {wait, shot} = test;
    part().manual(true);
    await open();
    await wait(900);
    for (const t of there) {
        part().freeze(t);
        await wait(80);
        await shot(`${name}-open-${t.toFixed(2)}`);
    }
    part().manual(false);
    part().unfreeze();
    await wait(1500);
    await shot(`${name}-open`);
    part().manual(true);
    escape();
    await wait(400);
    for (const t of back) {
        part().freeze(t);
        await wait(80);
        await shot(`${name}-shut-${t.toFixed(2)}`);
    }
    part().manual(false);
    part().unfreeze();
    await wait(1200);
    await shot(`${name}-shut`);
}

/** Held at points on the way, in both directions. */
async function look(test) {
    const it = await start(test);
    it.check(!!it.part(), 'the part is there');
    await hold(test, it, 'g', [0.03, 0.10, 0.18, 0.28, 0.38, 0.50, 0.62, 0.76, 0.9], [0.02, 0.2, 0.45, 0.7, 0.9]);
}

/** The same in the light theme. */
async function light(test) {
    await hold(test, await start(test), 'l', [0.18, 0.38, 0.55, 0.76], [0.1, 0.5]);
}

// `clean` checks that it is open or shut, and that nothing else is left of the way there
async function checks(test) {
    const {wait} = test, it = await start(test), {part} = it;
    const seen = () => Main.layoutManager.uiGroup.get_children().filter(each => each.visible && each.name !== 'gooVenomBar'), first = seen(), count = () => seen().length;
    const parts = isOpen => count() - rest - (isOpen ? 1 : 0);        // the menu itself
    const rest = count(), own = Object.getPrototypeOf(menu()).close;
    const clean = async (name, isOpen) => {
        for (let i = 0; i < 80 && (i < 4 || part()?.shownCount); i++)
            await wait(50);
        await wait(300);
        const {box, _boxPointer: bp} = menu();
        it.check(menu().isOpen === isOpen && box.mapped === isOpen && !part()?.shownCount && box.get_effects().length === 0 && parts(isOpen) === 0 &&
            bp._border.opacity === 255 && (!isOpen || box.opacity === 255 && bp.opacity === 255) && (isOpen || menu().close === own),
        `${name}: ${isOpen ? 'open' : 'shut'} and nothing left (open ${menu().isOpen}, ${box.get_effects().length} effects, ${parts(isOpen)} more actors)`);
        if (parts(isOpen))
            test.note(seen().filter(each => !first.includes(each)).map(each => `more: ${each} ${each.get_effects()} ${each.width}x${each.height}`).join('\n'));
    };
    const shows = async name => {
        for (let i = 0; i < 20 && !part().shownCount; i++)
            await wait(10);
        it.check(part().shownCount === 1, name);
    };
    return {...it, clean, shows};
}

/** Every way to open and close it, and turned round midway. */
async function check(test) {
    const {wait, shot, note} = test, {code, click, press, escape, open, clean, shows, check: say} = await checks(test);
    await open();
    await wait(60);
    await shows('the very first opening');
    await wait(150);
    await shot('c-first');
    await clean('first opening', true);
    escape();
    await wait(80);
    await shows('Esc: on the way back');
    await shot('c-esc');
    await clean('Esc', false);
    for (const [name, act] of [['the button again', open], ['a click outside', () => click(200, 1900)], ['its own close', () => code.close()]]) {
        await open();
        await clean(`before ${name}`, true);
        await act();
        await wait(60);
        await shows(`${name}: on the way back`);
        await clean(name, false);
    }
    await open();
    await wait(300);
    escape();
    await wait(60);
    await open();
    await clean('turned round twice', true);
    escape();
    await wait(120);
    await open();
    await wait(120);
    escape();
    await clean('and three times', false);
    await open();
    await wait(60);
    escape();
    await clean('shut at once', false);
    await open();
    await wait(1500);
    const other = Main.panel.statusArea.quickSettings;
    await press(other);
    await shows('on to another menu');
    await wait(900);
    note(`quick settings ${other.mapped} ${other.get_transformed_position()} ${other.width}, open ${other.menu.isOpen}`);
    say(!menu().isOpen, 'the panel is shut');
    other.menu.close();
    await wait(900);
    await clean('another menu', false);
    note('done');
}

/** Switched to Lite and back, other settings, and its own add-on switched off, all midway. */
async function midway(test) {
    const {wait, note} = test, it = await checks(test), {parasite, code, part, escape, open, clean, shows} = it;
    const settings = parasite._settings, desk = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
    await open();
    await wait(250);
    settings.set_string('style', 'lite');
    await clean('to Lite midway', true);
    escape();
    await clean('shut in Lite', false);
    // Lite's own goo takes its time to drain
    const gone = async () => {
        const t = GLib.get_monotonic_time();
        for (let i = 0; i < 100 && parasite._parts.find(p => p.name === 'menus').shownCount; i++)
            await wait(50);
        return Math.round((GLib.get_monotonic_time() - t) / 1000);
    };
    await open();
    await wait(1200);
    escape();
    await wait(80);
    note(`only Lite: goo gone after ${await gone()} ms`);
    await open();
    await wait(200);
    it.check(parasite._parts.find(p => p.name === 'menus').shownCount === 1, 'Lite has it as before');
    await wait(900);
    settings.set_string('style', 'venom');
    await wait(100);
    escape();
    await wait(80);
    it.check(!part().shownCount && parasite._parts.find(p => p.name === 'menus').shownCount === 1, 'opened in Lite, shut in Lite');
    note(`Lite's goo gone after ${await gone()} ms`);
    await clean('to Venom while open', false);
    settings.set_boolean('menus', false);
    it.check(!part(), 'the menus switch turns it off');
    settings.set_boolean('menus', true);
    await wait(300);

    settings.set_string('speed', 'light');
    await open();
    await wait(80);
    it.check(!part().shownCount, 'speed Light: Lite has it');
    await wait(700);
    escape();
    await wait(700);
    settings.set_string('speed', 'normal');
    desk.set_boolean('enable-animations', false);
    await wait(200);
    await open();
    await wait(80);
    it.check(!part().shownCount && menu().isOpen, 'reduced animations: there at once');
    escape();
    await wait(300);
    desk.set_boolean('enable-animations', true);
    await wait(300);

    // another tab on the way, and gone altogether
    await open();
    await wait(200);
    code.show('actions');
    await clean('another tab midway', true);
    escape();
    await wait(80);
    const {extensionManager} = Main;
    extensionManager.disableExtension('codepulse@local');
    // the picture of it still drains
    for (let i = 0; i < 60 && (i < 15 || part()?.shownCount); i++)
        await wait(100);
    it.check(!part()?.shownCount && part(), 'its add-on switched off midway');
    extensionManager.enableExtension('codepulse@local');
    await wait(3500);
    await open();
    await wait(200);
    await shows('and on again');
    note('done');
}

/** The screen locked midway, and unlocked. */
async function lock(test) {
    const {wait, note, shot} = test, it = await checks(test), {escape, open, parasite} = it;
    if (GLib.getenv('CARD_BOARD'))
        parasite._settings.set_string('style', GLib.getenv('CARD_BOARD'));
    await open();
    await wait(1200);
    escape();
    await wait(60);
    Main.screenShield.lock(false);
    await wait(2500);
    await shot('c-locked');
    Main.screenShield.deactivate(false);
    await wait(6000);
    const now = globalThis.__parasiteTest;
    it.check(now?.partNames.includes('github'), 'there after an unlock');
    note(`mapped ${button().mapped}, mode ${Main.sessionMode.currentMode}, modal ${Main.modalCount}`);
    await open();
    await wait(250);
    note(`open ${menu().isOpen}`);
    it.check(now?._parts.find(p => p.name === 'github').shownCount === 1, 'and it works');
    await wait(1500);
    await shot('c-after-unlock');
    escape();
    await wait(3500);
    await shot('c-later');
    note('done');
}

/** Which piece of it costs how much: held somewhere, the desktop drawn off the screen, timed until the graphics chip is done.
 * (What the driver calls busy says 96% with any menu open, and a hidden desktop without a frame limit stalls with one.) */
async function pieces(test) {
    const {wait, note} = test, {part, open, escape, parasite} = await start(test);
    const measure = (name, dirty = []) => {
        const times = [], {width, height} = global.stage;
        for (let i = 0; i < 11; i++) {
            dirty.forEach(each => each.queue_redraw());
            const t = GLib.get_monotonic_time();
            const content = global.stage.paint_to_content(new Mtk.Rectangle({x: 0, y: 0, width, height}), 1, ...global.stage.paint_to_content.length > 3 ? [null] : [], Clutter.PaintFlag.NO_CURSORS);
            const buffer = Cogl.Offscreen.new_with_texture(content.get_texture());
            buffer.allocate();
            buffer.finish();
            times.push((GLib.get_monotonic_time() - t) / 1000);
        }
        times.sort((a, b) => a - b);
        note(`COST ${name}: ${times[5].toFixed(1)} ms, from ${times[1].toFixed(1)} to ${times[9].toFixed(1)}`);
        System.gc();        // pictures as large as the screen
    };
    measure('the desktop');
    parasite._settings.set_string('style', 'lite');
    await open();
    await wait(2500);
    const lite = [...parasite._parts.find(p => p.name === 'menus')._items()].find(each => each.menu === menu()).growth.canvas;
    measure('Lite, open', [lite, menu().box]);
    escape();
    await wait(3500);
    parasite._settings.set_string('style', 'venom');
    await wait(1000);
    await open();
    await wait(2500);
    measure('Venom, open and at rest', [menu().box]);
    escape();
    await wait(1500);
    part().manual(true);
    await open();
    await wait(500);
    for (const t of [0.1, 0.25, 0.45, 0.6, 0.9]) {
        part().freeze(t);
        await wait(100);
        const [state] = part()._items(), {canvas} = state.growth, [[box, dried]] = state.cuts, all = [canvas, box];
        measure(`${t} all`, all);
        dried.enabled = false;
        measure(`${t} without the cut`, all);
        canvas.hide();
        measure(`${t} without cut and goo`, all);
        dried.enabled = true;
        canvas.show();
        await wait(50);
    }
    note('done');
}

/** Frame times and what the graphics chip does, in both modes; then its heaviest moments, drawn again and again. */
async function cost(test) {
    const {wait, note} = test, {parasite, open, escape} = await start(test);
    pace();
    let marks = null;
    global.stage.connect('after-paint', () => marks?.push(GLib.get_monotonic_time()));
    for (const style of ['lite', 'venom']) {
        parasite._settings.set_string('style', style);
        await wait(1500);
        for (const [name, act, ms] of [['open', open, 900], ['shut', escape, 500], ['open', open, 900], ['shut', escape, 500], ['open', open, 900], ['shut', escape, 500]]) {
            marks = [];
            const g = gpuTime();
            await act();
            await wait(ms);
            const gaps = marks.slice(1).map((e, i) => (e - marks[i]) / 1000).sort((a, b) => a - b), at = q => gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * q))]?.toFixed(1);
            note(`COST ${style} ${name}: ${marks.length} frames, ${((gpuTime() - g) / 1e6 / marks.length).toFixed(1)} ms of graphics each, gaps middle ${at(0.5)} 95% ${at(0.95)} worst ${at(1)}`);
            marks = null;
            await wait(900);
        }
    }
    note('done');
}

export default {look, light, check, midway, lock, cost, pieces};
