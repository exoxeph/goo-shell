// SPDX-License-Identifier: GPL-3.0-or-later
// Venom's taskbar previews: pictures of them on the way, every way in and out checked in each frame, and what they cost.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {gpuTime, pace} from './cost.js';

const [FILES, TEXT, SUMS] = ['org.gnome.Nautilus', 'org.gnome.TextEditor', 'org.gnome.Calculator'];
const appOf = id => Shell.AppSystem.get_default().lookup_app(`${id}.desktop`);
const boxOf = actor => [...actor.get_transformed_position(), ...actor.get_transformed_size()];

async function start({wait, note, shot}, style = 'venom', windows = {[FILES]: 1, [TEXT]: 1, [SUMS]: 1}) {
    new Gio.Settings({schema_id: 'org.gnome.shell'}).set_strv('favorite-apps', [FILES, TEXT, SUMS].map(id => `${id}.desktop`));
    await wait(6000);
    Main.overview.hide();
    pace();     // as a real screen: drawn as fast as it goes, the graphics chip is flooded and all stands still for seconds
    const parasite = () => globalThis.__parasiteTest, part = () => parasite()?._parts.find(p => p.name === 'stretch');
    const [, pointer] = globalThis._shotTestDevices, now = () => GLib.get_monotonic_time();
    parasite()._settings.set_string('style', style);
    const skin = GLib.getenv('SHOT_FACES');     // a look of the wallpaper
    if (skin)
        globalThis.__deskwidgetsTest.looks.setLook({skin});
    for (const [id, n] of Object.entries(windows)) {
        for (let i = 0; i < n; i++) {
            if (i)
                appOf(id).open_new_window(-1);
            else
                appOf(id).activate();
            for (let k = 0; k < 300 && appOf(id).get_n_windows() <= i; k++)
                await wait(25);
        }
    }
    await wait(2500);
    // the taskbar starts afresh when an add-on before it is turned off
    const panel = () => global.zorinTaskbar?.panels?.[0], item = id => panel()?.taskbar._box.get_children().find(each => each.child?._delegate?.app === appOf(id));
    const it = {parasite, part, item, pointer,
        get menu() {
            return panel()?.taskbar.previewMenu;
        },
        pane: () => [...part()?._states ?? []][0],
        sheets: () => Main.layoutManager.uiGroup.get_children().filter(each => each.name === 'gooVenomPreview'),
        check: (ok, name) => note(`${ok ? 'PASS' : 'FAIL'} ${name}`),
        point: (x, y) => pointer.notify_absolute_motion(now(), x, y),
        at: id => {
            const [x, y, w, h] = boxOf(item(id));
            it.point(x + w / 2, y + h / 2);
        },
        away: () => it.point(1900, 1000),
        until: async (fn, ms = 4000) => {
            for (let i = 0; i < ms / 8 && !fn(); i++)
                await wait(8);
            return fn();
        },
        rests: async () => {
            for (let i = 0; i < 100 && (i < 4 || part()?._clock.is_playing()); i++)
                await wait(40);
            await wait(150);
        },
        gone: () => it.until(() => !it.menu?.opened && !it.pane()),
        click: async (x, y) => {
            it.point(x, y);
            await wait(60);
            pointer.notify_button(now(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
            await wait(40);
            pointer.notify_button(now(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
        }};
    it.away();
    await wait(400);
    it.shot = shot;
    return it;
}

async function held({wait, shot}, {part}, name, list) {
    for (const t of list) {
        part().freeze(t);
        await wait(120);
        await shot(`${name}-${t.toFixed(2)}`);
    }
    part().manual(false);
    part().unfreeze();
}

/** Held at points: opening, there, on to the next app, closing. */
const look = windows => async test => {
    const {wait, shot} = test, it = await start(test, 'venom', windows), {part, at, until, pane, rests, away, gone, check, sheets} = it;
    part().manual(true);
    at(FILES);
    await until(() => pane()?.sheet);
    await held(test, it, 'a-open', [0.05, 0.12, 0.17, 0.24, 0.3, 0.36, 0.44]);
    await rests();
    await shot('b-there');
    at(TEXT);
    await wait(260);
    await shot('c-on');
    await rests();
    await wait(300);
    await shot('d-next');
    away();
    part().manual(true);
    await until(() => pane() && !pane().pull.up);
    await wait(150);
    await held(test, it, 'e-close', [0.08, 0.12, 0.17, 0.22, 0.28, 0.32]);
    await gone();
    await shot('f-gone');
    check(!sheets().length && !pane(), 'nothing left');
};

/** From one window to five while it is open, which needs far more room. */
async function widen(test) {
    const {wait, shot} = test, it = await start(test, 'venom', {[FILES]: 5, [TEXT]: 1}), {at, until, pane, rests, away, gone, sheets, check: put} = it;
    for (const [name, first, next] of [['from one to five', TEXT, FILES], ['five at once', FILES, null]]) {
        const stop = watched(it);
        at(first);
        await until(() => pane());
        await rests();
        if (next) {
            at(next);
            await wait(200);
            await shot('widen');
            await wait(700);
            await rests();
        }
        const {frames, bad, made} = stop();
        put(!bad.length && sheets().length === 1, `${name}: ${bad} in ${frames} frames, sheets made ${made}, now ${sheets().length}`);
        away();
        await gone();
    }
}

// what has to be so in every frame that is drawn
function watched(it) {
    const {menu, pane, sheets} = it, bad = new Set();
    let frames = 0, blank = 0, last = null, sheet = null, made = 0, empty = 0;
    const id = global.stage.connect('after-paint', () => {
        const mine = pane();
        frames++;
        if (mine?.sheet && mine.sheet !== sheet) {
            sheet = mine.sheet;
            made++;
        }
        if (mine?.sheet && !mine.tile?.visible && !sheets().some(each => each.visible && each.has_allocation()))
            empty++;
        if (sheets().length > 2)
            bad.add(`${sheets().length} sheets`);
        if (!menu.visible || menu.menu.opacity < 24 || !mine?.sheet)
            return void (last = null);
        // at the edge of the screen the goo keeps 2 logical pixels off it
        const s = mine.scale, monitor = mine.page.monitor, [x, y, w, h] = (mine.pull.place ?? mine.pull.uniforms().panel).map(v => v * s), box = boxOf(menu.menu);
        const over = Math.max(x + monitor.x - box[0], y + monitor.y - box[1], box[0] + box[2] - x - monitor.x - w, box[1] + box[3] - y - monitor.y - h);
        if (over > 5 && mine.pull.up)
            bad.add(`pictures ${Math.round(over)} pixels outside at ${mine.pull.t.toFixed(2)}`);
        const [fx, fy, fw, fh] = boxOf(mine.sheet.frame);
        if (mine.sheet.frame.visible && (x + monitor.x < fx || y + monitor.y < fy || x + monitor.x + w > fx + fw || y + monitor.y + h > fy + fh))
            bad.add('goo outside its sheet');
        if (!mine.sheet.frame.visible && !mine.tile?.visible)
            blank++;
        last = menu.menu.opacity;
    });
    return () => {
        global.stage.disconnect(id);
        if (made > 2)
            bad.add(`its sheet made ${made} times`);
        return {frames, bad: [...bad, ...blank ? [`${blank} without goo`] : [], ...empty ? [`${empty} with nothing drawn`] : []], last, made};
    };
}

/** Every way in and out. */
async function check(test) {
    const {wait, note} = test, it = await start(test, 'venom', {[FILES]: 2, [TEXT]: 1, [SUMS]: 1});
    const {at, away, until, rests, gone, menu, pane, sheets, part, item, click, check: put} = it;
    let ended = 0;
    const hide = menu._resetHiddenState;
    menu._resetHiddenState = () => {
        ended++;
        hide.call(menu);
    };
    const say = async (name, act, fine = () => true) => {
        const stop = watched(it);
        await act();
        const {frames, bad} = stop();
        put(!bad.length && fine(), `${name}: ${bad} in ${frames} frames; opened ${menu.opened}, sheets ${sheets().length}, opacity ${menu.menu.opacity}`);
    };
    const there = () => menu.opened && menu.menu.opacity === 255 && sheets().length === 1 && pane()?.pull.contents === 1;
    const none = () => !menu.opened && !sheets().length && !pane() && !menu.visible;
    await say('pointed at', async () => {
        at(FILES);
        await until(() => pane());
        await rests();
    }, there);
    // at rest: no clock, and the goo is not drawn again
    let drawn = 0;
    const place = pane().place.bind(pane());
    pane().place = () => {
        drawn++;
        place();
    };
    await wait(1500);
    put(!part()._clock.is_playing() && !drawn, `still while open: clock ${part()._clock.is_playing()}, drawn ${drawn} times`);
    delete pane().place;
    await say('on to the next', async () => {
        at(TEXT);
        await wait(500);
        await rests();
    }, there);
    await say('and the next, and back', async () => {
        at(SUMS);
        await wait(220);
        at(FILES);
        await wait(700);
        await rests();
    }, there);
    ended = 0;
    await say('left', async () => {
        away();
        await gone();
    }, () => none() && ended === 1);
    for (const ms of [30, 90, 170, 260]) {
        await say(`left, and back ${ms} ms after it closed`, async () => {
            at(FILES);
            await until(() => pane());
            await rests();
            away();
            await until(() => pane() && !pane().pull.up);
            await wait(ms);
            menu.open(item(FILES).child._delegate);
            at(FILES);
            await wait(200);
            await rests();
        }, there);
        away();
        await gone();
    }
    for (const ms of [40, 160, 300]) {
        await say(`closed ${ms} ms after it opened`, async () => {
            at(FILES);
            await until(() => pane());
            await wait(ms);
            menu.close();
            away();
            await gone();
        }, none);
    }
    await say('closed at once', async () => {
        at(FILES);
        await until(() => pane());
        await rests();
        away();
        menu.close(true);
        await gone();
    }, none);
    await say('and open again', async () => {
        at(FILES);
        await until(() => pane());
        await rests();
    }, there);
    const wide = pane().pull.panel[2];
    await say('one of its windows closed', async () => {
        appOf(FILES).get_windows()[0].delete(global.get_current_time());
        await wait(1200);
        await rests();
    }, () => there() && pane().pull.panel[2] < wide - 50);
    const win = appOf(FILES).get_windows()[0];
    win.minimize();
    await wait(900);
    const [x, y, w, h] = boxOf(menu.menu);
    if (!menu.opened)
        note('info the preview had closed');
    await say('its picture clicked', async () => {
        at(FILES);
        await until(there);
        const box = menu.opened ? boxOf(menu.menu) : [x, y, w, h];
        for (let i = 1; i <= 8; i++) {
            const [ix, iy, iw] = boxOf(item(FILES));
            it.point(ix + iw / 2 + (box[0] + box[2] / 2 - ix - iw / 2) * i / 8, iy + (box[1] + box[3] * 0.6 - iy) * i / 8);
            await wait(20);
        }
        note(`info at the picture: opened ${menu.opened}, hover ${menu.menu.hover}, on ${global.stage.get_actor_at_pos(1, ...global.get_pointer().slice(0, 2))}`);
        await click(box[0] + box[2] / 2, box[1] + box[3] * 0.6);
        await wait(150);
        away();
        await gone();
    }, () => none() && !win.minimized);
    await say('the app clicked', async () => {
        at(FILES);
        await until(there);
        const [ix, iy, iw, ih] = boxOf(item(FILES));
        await click(ix + iw / 2, iy + ih / 2);
        await wait(700);
        away();
        await gone();
    }, none);
    await wait(500);
    menu._resetHiddenState = hide;
}

/** What can take the goo away while previews are open: they go on in Lite's, and are there. */
async function midway(test) {
    const {wait} = test, it = await start(test), {at, away, until, rests, gone, pane, sheets, parasite, check: put} = it;
    const face = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'}), text = value => new GLib.Variant('s', value);
    const bar = () => Main.extensionManager.lookup('blobbar@local').stateObj._bars?.values().next().value;
    const ways = [
        ['Lite chosen', () => parasite()._settings.set_value('style', text('lite')), () => parasite()._settings.set_value('style', text('venom'))],
        ['light speed', () => parasite()._settings.set_value('speed', text('light')), () => parasite()._settings.set_value('speed', text('normal'))],
        ['reduced animations', () => face.set_boolean('enable-animations', false), () => face.set_boolean('enable-animations', true)],
        ['parasite off', () => Main.extensionManager.disableExtension('parasite@local'), () => Main.extensionManager.enableExtension('parasite@local'), true],
        ['the overview', () => Main.overview.show(), () => Main.overview.hide(), true],
        ['blobbar off', () => Main.extensionManager.disableExtension('blobbar@local'), () => Main.extensionManager.enableExtension('blobbar@local'), true],
    ];
    for (const [name, off, on, other] of ways) {
        for (const ms of [120, 900]) {
            at(FILES);
            await until(() => pane());
            await wait(ms);
            const had = !!pane();
            off();
            const seen = [];
            for (let i = 0; i < 9; i++) {
                await wait(100);
                seen.push(`${it.menu?.menu.opacity}/${sheets().length}`);
            }
            const {menu} = it;
            if (other)
                put(had && !sheets().some(each => each.visible), `${name} after ${ms}: sheets ${sheets().length}`);
            else
                put(had && !sheets().length && !pane() && menu.opened && menu.menu.opacity === 255 && !bar().wet.on && bar().shown, `${name} after ${ms}: opened ${menu.opened} opacity ${menu.menu.opacity}, sheets ${sheets().length}; ${seen}`);
            away();
            await until(() => !it.menu?.opened);
            on();
            await wait(2500);
            await rests();
            at(FILES);
            const again = await until(() => pane()?.pull.contents === 1 && it.menu.menu.opacity === 255);
            put(again && sheets().length === 1, `${name}, and back: part ${!!it.part()} item ${!!it.item(FILES)?.mapped} opened ${it.menu?.opened} pane ${!!pane()} wet ${bar()?.wet.on} blobbar ${Main.extensionManager.lookup('blobbar@local').state}`);
            away();
            await gone();
            await wait(300);
        }
    }
}

/** Nothing of it in Lite. */
async function lite(test) {
    const {wait, shot} = test, it = await start(test, 'lite'), {at, away, menu, sheets, check: put, until} = it;
    at(FILES);
    await until(() => menu.opened);
    await wait(900);
    put(menu.menu.opacity === 255 && !sheets().length && !it.pane(), 'the previews are there on their tendrils');
    await shot('lite');
    away();
    await until(() => !menu.opened);
    await wait(700);
    await shot('lite-gone');
    put(menu.menu.opacity === 0 && !menu.visible, 'and gone');
}

/** Locked while they are open. */
const lock = (style, open = true) => async test => {
    const {wait, note} = test, it = await start(test, style), {at, away, until, rests, pane, sheets, gone, check: put} = it;
    if (open) {
        at(FILES);
        await until(() => it.menu.opened);
        await rests();
    }
    Main.screenShield.lock(false);
    await wait(2500);
    put(!sheets().length, 'nothing over the lock screen');
    away();
    note('info unlocking');
    Main.screenShield.deactivate(false);
    await until(() => global.zorinTaskbar?.panels?.[0] && it.item(FILES), 8000);
    await wait(6000);      // Zorin makes all of its icons anew two seconds after an unlock, which closes any preview
    note('info unlocked');
    at(FILES);
    await until(() => it.menu.opened);
    await rests();
    await wait(600);
    put(it.menu.opened && it.menu.menu.opacity > 245 && !!pane() === (style === 'venom') && sheets().length === (style === 'venom' ? 1 : 0), `there again once unlocked: opened ${it.menu.opened} opacity ${it.menu.menu.opacity} sheets ${sheets().length}`);
    away();
    await gone();
    await wait(400);
    put(!sheets().length, 'and gone');
};

/** A click on the picture of a minimised window brings it back. */
const picture = style => async test => {
    const {wait, note} = test, it = await start(test, style), {at, until, item, menu, click, away, check: put} = it, win = appOf(FILES).get_windows()[0];
    for (let n = 0; n < 10; n++) {
        win.minimize();
        await wait(1200);
        at(FILES);
        await until(() => menu.opened && menu.menu.opacity === 255);
        const [x, y, w, h] = boxOf(menu.menu), [ix, iy, iw] = boxOf(item(FILES));
        for (let i = 1; i <= 8; i++) {
            it.point(ix + iw / 2 + (x + w / 2 - ix - iw / 2) * i / 8, iy + (y + h * 0.6 - iy) * i / 8);
            await wait(20);
        }
        await click(x + w / 2, y + h * 0.6);
        await wait(900);
        put(!win.minimized && !menu.opened, `${n}: minimised ${win.minimized}, opened ${menu.opened}`);
        away();
        await wait(900);
    }
    note('info done');
};

/** Another add-on off and on again, which has GNOME start the taskbar afresh: the bar must be dressed again. */
async function again(test) {
    const {wait, note} = test, {check: put} = await start(test, 'lite'), blob = () => Main.extensionManager.lookup('blobbar@local').stateObj;
    for (let i = 0; i < 3; i++) {
        for (const act of ['disableExtension', 'enableExtension']) {
            Main.extensionManager[act]('parasite@local');
            const from = Date.now();
            for (let k = 0; k < 160 && (k < 20 || blob()._bars?.size !== 1); k++)
                await wait(50);
            const took = Date.now() - from;
            const {_bars: bars, _on: on, _watch: watch, _refused: refused} = blob(), panels = global.zorinTaskbar?.panels;
            put(bars?.size === 1, `${act}: bars ${bars?.size}, on ${on}, watching ${!!watch}, panels ${panels?.length}, refused ${!!refused && !!panels?.some(each => refused.has(each))}, mapped ${panels?.[0]?.panel?.mapped}, after ${took} ms`);
        }
    }
    note('info done');
}

/** From many windows to one: how wide Zorin's box is, and the goo around it. */
const narrow = style => async test => {
    const {wait, note, shot} = test, it = await start(test, style, {[FILES]: 5, [TEXT]: 1}), {at, until, menu, pane, rests, check: put} = it;
    at(FILES);
    await until(() => menu.opened);
    await wait(1200);
    at(TEXT);
    for (let i = 0; i < 12; i++) {
        await wait(150);
        const [x, , w] = boxOf(menu.menu), goo = pane()?.pull.panel;
        note(`info box ${Math.round(x)} ${Math.round(w)}, own ${Math.round(menu.menu.width)}, goo ${goo?.map(v => Math.round(v * 2))}`);
    }
    await rests();
    await shot('narrow');
    const [x, , w] = boxOf(menu.menu), goo = pane()?.pull.panel;
    put(w < 1000 && (!goo || Math.abs(goo[2] * 2 - w) < 40), `box ${x} ${w}`);
};

const cost = (style, windows) => async test => {
    const {wait, note} = test, it = await start(test, style, windows), {at, away, until, menu} = it;
    const count = async (name, ms, act) => {
        const times = [];
        let last = 0;
        const gpu = gpuTime(), id = global.stage.connect('after-paint', () => {
            const now = GLib.get_monotonic_time();
            if (last)
                times.push((now - last) / 1000);
            last = now;
        });
        await act();
        await wait(ms);
        global.stage.disconnect(id);
        const all = (gpuTime() - gpu) / 1e6;
        times.sort((a, b) => a - b);
        note(`info ${name}: ${times.length} frames, middle ${times[times.length >> 1]?.toFixed(1)}, worst ${times.at(-1)?.toFixed(1)}; graphics ${(all / Math.max(1, times.length)).toFixed(1)} ms a frame, ${(all / (ms / 1000)).toFixed(0)} ms a second`);
    };
    for (let i = 0; i < 3; i++) {
        at(FILES);
        await until(() => menu.opened);
        await count('opening', 650, () => {});
        await wait(600);
        await count('open and still', 2000, () => {});
        await count('to the next', 600, () => at(TEXT));
        await wait(300);
        await count('closing', 700, () => away());
        await until(() => !menu.opened);
        await wait(700);
    }
};

export {start};
export default {again, widen, narrow: narrow('venom'), litenarrow: narrow('lite'), look: look(), many: look({[FILES]: 5, [TEXT]: 1}), check, midway, picture: picture('venom'), litepicture: picture('lite'), lite, lock: lock('venom'), litelock: lock('lite'), shutlock: lock('venom', false), cost: cost('venom'), litecost: cost('lite'), manycost: cost('venom', {[FILES]: 5, [TEXT]: 1})};
