// SPDX-License-Identifier: GPL-3.0-or-later
// Venom's app windows: pictures of one coming up and going down, that the real window is always left as it should be, and
// what it costs.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {gpuTime, pace} from './cost.js';

const [FILES, SUMS, TEXT] = ['org.gnome.Nautilus', 'org.gnome.Calculator', 'org.gnome.TextEditor'];
const appOf = id => Shell.AppSystem.get_default().lookup_app(`${id}.desktop`);

/** That a window keeps its place among the others in every frame, going down, coming up and closing. */
async function order(test) {
    const {wait, shot, note} = test, it = await start(test), {open, rests, states, check} = it, group = global.window_group;
    const back = await open(FILES), front = await open(TEXT), last = await open(SUMS);
    await rests();
    for (const [win, box] of [[back, [500, 300, 2000, 1300]], [front, [900, 500, 2000, 1300]], [last, [2500, 900, 720, 1000]]])
        await place(test, win, ...box);
    const say = async (name, win, act, over, under) => {
        await rests();
        let frames = 0;
        const bad = new Set(), order_ = () => group.get_children();
        const id = global.stage.connect('after-paint', () => {
            const state = states().find(each => each.win === win && each.growth.shown);
            if (!state)
                return;
            frames++;
            const list = order_(), at = list.indexOf(state.layer), place_ = each => list.indexOf(each);
            const cards = list.find(each => each.name === 'deskwidgets');
            if (cards && place_(cards) > at)
                bad.add('under the cards');
            over.forEach(each => place_(each.get_compositor_private()) > at && bad.add(`under ${each.get_title()}`));
            under.forEach(each => place_(each.get_compositor_private()) < at && bad.add(`over ${each.get_title()}`));
        });
        act();
        await wait(150);
        await shot(name.replaceAll(' ', '-'));
        await rests();
        global.stage.disconnect(id);
        check(frames > 3 && !bad.size, `${name}: ${[...bad]} in ${frames} frames`);
    };
    const front_ = win => win.activate(time());
    front_(front);
    await say('the front one down', front, () => front.minimize(), [back, last], []);
    await say('and up from the taskbar', front, () => front_(front), [back, last], []);
    await say('one from the middle down', last, () => last.minimize(), [back], [front]);
    await say('and up', last, () => front_(last), [back, front], []);
    await say('the front one closed', last, () => last.delete(time()), [back, front], []);
    await say('the back one closed', back, () => back.delete(time()), [], [front]);
    note(`info ${group.get_children().filter(each => each.name).map(each => each.name)}`);
}

/** Several large ones at once, as the show desktop button does. */
async function crowd(test) {
    const {wait, note} = test, it = await start(test), {open, part} = it, all = [];
    for (let i = 0; i < 4; i++) {
        all.push(await open(i % 2 ? TEXT : FILES));
        await place(test, all[i], 300 + i * 200, 250 + i * 120, 2300, 1500);
    }
    pace();
    for (const n of [1, 2, 3, 4]) {
        for (const act of ['minimize', 'unminimize']) {
            const times = [];
            let last = 0, most = 0;
            const gpu = gpuTime(), id = global.stage.connect('after-paint', () => {
                const at = GLib.get_monotonic_time();
                if (last)
                    times.push((at - last) / 1000);
                last = at;
            });
            all.slice(0, n).forEach(win => win[act]());
            for (let i = 0; i < 90 && (i < 6 || part()._states.size); i++) {
                await wait(16);
                most = Math.max(most, part()._states.size);
            }
            global.stage.disconnect(id);
            const cost_ = (gpuTime() - gpu) / 1e6 / Math.max(1, times.length);
            times.sort((a, b) => a - b);
            note(`info ${n} ${act}, ${most} in goo: ${times.length} frames, middle ${times[times.length >> 1]?.toFixed(1)}, 95% ${times[Math.floor(times.length * 0.95)]?.toFixed(1)}, worst ${times.at(-1)?.toFixed(1)}; graphics ${cost_.toFixed(1)} ms`);
            await wait(700);
        }
    }
}

/** Whether what is typed at once arrives: in Lite too, or it is the app that is not ready. */
const type = style => async test => {
    const {wait} = test, {open, check} = await start(test, style), [keys] = globalThis._shotTestDevices;
    for (const ms of [0, 120, 250]) {
        const win = await open(TEXT);
        for (let i = 0; i < 100 && global.display.focus_window !== win; i++)
            await wait(8);
        await wait(ms);
        for (const value of [Clutter.KEY_g, Clutter.KEY_o]) {
            for (const state of [Clutter.KeyState.PRESSED, Clutter.KeyState.RELEASED]) {
                keys.notify_keyval(GLib.get_monotonic_time(), value, state);
                await wait(8);
            }
        }
        await wait(1500);
        check(/go/.test(win.get_title()), `typed ${ms} ms after it has the keys: ${win.get_title()}`);
    }
};

async function start({wait, note}, style = 'venom', pinned = [FILES, TEXT, SUMS]) {
    new Gio.Settings({schema_id: 'org.gnome.shell'}).set_strv('favorite-apps', pinned.map(id => `${id}.desktop`));
    await wait(6000);
    Main.overview.hide();
    const parasite = () => globalThis.__parasiteTest, part = () => parasite()?._parts.find(p => p.name === 'apps');
    parasite()._settings.set_string('style', style);
    const skin = GLib.getenv('SHOT_FACES');     // a look of the wallpaper
    if (skin)
        globalThis.__deskwidgetsTest.looks.setLook({skin});
    await wait(1500);
    const layers = () => global.window_group.get_children().filter(each => each.name === 'gooVenomApp').length;
    const it = {parasite, part, layers, check: (ok, name) => note(`${ok ? 'PASS' : 'FAIL'} ${name}`),
        states: () => [...part()?._states.values() ?? []],
        open: async id => {
            const app = appOf(id), had = app.get_n_windows();
            if (had)
                app.open_new_window(-1);
            else
                app.activate();
            for (let i = 0; i < 400 && app.get_n_windows() <= had; i++)
                await wait(16);
            return app.get_windows().reduce((a, b) => a.get_id() > b.get_id() ? a : b);
        },
        rests: async () => {
            for (let i = 0; i < 160 && (i < 3 || part()?._states.size); i++)
                await wait(50);
            await wait(250);
        },
        // the real windows, each as GNOME would have it
        wrong: () => global.get_window_actors().filter(a => a.meta_window.get_window_type() === Meta.WindowType.NORMAL && a.meta_window.get_title() !== 'Desk Pods').flatMap(a => {
            const w = a.meta_window, b = w.get_buffer_rect();
            const ok = (a.visible === !w.minimized || !w.located_on_workspace(global.workspace_manager.get_active_workspace())) && a.opacity === 255 && a.scale_x === 1 && a.scale_y === 1 && a.translation_x === 0 && a.translation_y === 0 && !a.has_clip && a.x === b.x && a.y === b.y;
            return ok ? [] : [`${w.get_title()} visible ${a.visible} minimised ${w.minimized} opacity ${a.opacity} scale ${a.scale_x} at ${a.x},${a.y} not ${b.x},${b.y} clip ${a.has_clip}`];
        }),
        clean: () => layers() === 0 && !part()?._states.size && !it.wrong().length};
    it.say = (name, more = true) => it.check(it.clean() && more, `${name}: ${it.clean() ? '' : `${it.wrong()} sheets ${layers()} states ${part()?._states.size}`}`);
    return it;
}
const place = async ({wait}, win, x, y, w, h) => {
    if (win.set_unmaximize_flags)
        win.unmaximize();
    else
        win.unmaximize(Meta.MaximizeFlags.BOTH);
    await wait(400);
    win.move_resize_frame(true, x, y, w, h);
    await wait(500);
};
const maximise = win => (win.set_maximize_flags ? win.maximize() : win.maximize(Meta.MaximizeFlags.BOTH));
const time = () => global.display.get_current_time_roundtrip();

const [RISE, SINK] = [[0.05, 0.09, 0.13, 0.17, 0.22, 0.28, 0.36, 0.44, 0.5], [0.03, 0.07, 0.12, 0.17, 0.22, 0.27, 0.32]];
async function held(test, {part, states}, name, list) {
    const {wait, shot} = test;
    for (let i = 0; i < 100 && !states().some(each => each.growth.shown); i++)
        await wait(16);
    for (const t of list) {
        part().freeze(t);
        await wait(120);
        await shot(`${name}-${t.toFixed(2)}`);
    }
    part().manual(false);
    part().unfreeze();
}

/** Held at points on the way: a new window, one going down and coming back, one that closes. */
const look = (id, size, points) => async test => {
    const {wait, shot} = test, it = await start(test), {part, open, rests, say} = it, [up, down] = points ?? [RISE, SINK];
    const before = await open(TEXT);
    await place(test, before, 1900, 500, 1500, 1100);
    await rests();
    part().manual(true);
    const win = await open(id);
    await held(test, it, 'a-open', up);
    await rests();
    await shot('b-there');
    if (size === 'max')
        maximise(win);
    else
        await place(test, win, ...size);
    await wait(900);
    for (const [name, act, list] of [['c-down', () => win.minimize(), down], ['d-back', () => win.unminimize(), up], ['e-close', () => win.delete(time()), down]]) {
        part().manual(true);
        act();
        await held(test, it, name, list);
        await rests();
    }
    await shot('f-gone');
    say('nothing left');
};

// counts what the goo takes
async function counted(test) {
    const {wait, note} = test, it = await start(test), {part, rests, say} = it;
    let taken = 0;
    const lay = part()._start.bind(part());
    part()._start = state => {
        taken++;
        const got = lay(state);
        note(`info ${Date.now() % 1000000} ${state.web.up ? 'up' : 'down'} from ${state.web.t.toFixed(2)}, icon ${state.web.icon?.map(Math.round) ?? 'none'}, ${state.win.get_title()}`);
        return got;
    };
    it.took = async (n, name, more) => {
        for (let i = 0; i < 500 && taken < n; i++)      // an app may take its time to close
            await wait(50);
        await rests();
        say(`${name}, taken ${taken} times`, taken === n && (more?.() ?? true));
        taken = 0;
    };
    it.afresh = () => (taken = 0);
    return it;
}

/** Every way in and out, and every turn midway. */
async function check(test) {
    const {wait} = test, it = await counted(test), {open, rests, took, afresh} = it;
    const first = await open(FILES);
    await wait(150);
    await took(1, 'a new window, in front', () => global.display.focus_window === first);
    const win = await open(TEXT);
    await took(1, 'another app');
    win.minimize();
    await took(1, 'down', () => win.minimized);
    win.unminimize();
    await took(1, 'and back', () => !win.minimized);
    for (const ms of [60, 180, 300]) {
        win.minimize();
        await wait(ms);
        win.unminimize();
        await took(2, `down, and back after ${ms} ms`, () => !win.minimized);
        win.minimize();
        await rests();
        win.unminimize();
        await wait(ms);
        win.minimize();
        await took(3, `up, and down after ${ms} ms`, () => win.minimized);
        win.unminimize();
        await took(1, 'up');
    }
    maximise(win);
    await wait(900);
    afresh();
    win.minimize();
    await took(1, 'a maximised one down');
    win.unminimize();
    await took(1, 'and back');
    win.make_fullscreen();
    await wait(1200);
    afresh();
    win.minimize();
    await wait(700);       // GNOME's own fade
    await took(0, 'a full screen is left to GNOME');
    win.unminimize();
    await wait(600);
    win.unmake_fullscreen();
    await wait(1200);
}

/** Closing, several at once, and the overview. */
async function more(test) {
    const {wait, note} = test, it = await counted(test), {open, rests, say, states, took, afresh} = it;
    // closing while it is still coming up: its picture must have something in it
    const sum = await open(SUMS);
    for (let i = 0; i < 400 && !states().some(each => each.web.t > 0.28); i++)
        await wait(8);
    sum.delete(time());
    for (let i = 0; i < 60 && !states().some(each => each.gone); i++)
        await wait(8);
    await test.shot('closing-midway');
    await took(2, 'closed on its way up');
    const many = [await open(FILES), await open(FILES), await open(FILES)];
    await rests();
    afresh();
    many.forEach(each => each.minimize());
    await took(3, 'three at once');
    many.forEach(each => each.unminimize());
    await took(3, 'and back');
    many.forEach(each => each.delete(time()));
    await took(3, 'all closed');
    Main.overview.show();
    await wait(1200);
    const late = await open(SUMS);
    Main.overview.hide();
    await wait(1500);
    await rests();
    note(`info ${Date.now() % 1000000} ${states().map(({waits, web, growth}) => `waits ${waits} t ${web.t} shown ${growth.shown}`)} mapping ${Main.wm._mapping.size} overview ${Main.overview.visible} clock ${it.part()._clock.is_playing()}`);
    say('opened in the overview');
    late.minimize();
    await wait(100);
    Main.overview.show();
    await wait(1200);
    say('the overview, while one goes down');
    Main.overview.hide();
    await wait(900);
    late.unminimize();
    await wait(120);
    maximise(late);
    await rests();
    await wait(600);
    say('maximised on its way up');
}

/** Everything that can take the goo away midway. */
async function midway(test) {
    const {wait} = test, it = await start(test), {open, rests, parasite, say, part, layers, wrong, check: put} = it, win = await open(TEXT);
    const face = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'}), set = (key, value) => parasite()._settings.set_value(key, value);
    const text = value => new GLib.Variant('s', value);
    await rests();
    const ways = [
        ['Lite chosen', () => set('style', text('lite')), () => set('style', text('venom'))],
        ['app windows off', () => set('windows', new GLib.Variant('b', false)), () => set('windows', new GLib.Variant('b', true))],
        ['reduced animations', () => face.set_boolean('enable-animations', false), () => face.set_boolean('enable-animations', true)],
        ['another workspace', () => Main.wm.actionMoveWorkspace(global.workspace_manager.get_workspace_by_index(1)), () => Main.wm.actionMoveWorkspace(global.workspace_manager.get_workspace_by_index(0))],
        ['parasite off', () => Main.extensionManager.disableExtension('parasite@local'), () => Main.extensionManager.enableExtension('parasite@local')],
    ];
    for (const [name, off, on] of ways) {
        for (const up of [true, false]) {
            if (up) {
                win.minimize();
                await rests();
                win.unminimize();
            } else {
                win.minimize();
            }
            await wait(130);
            const shown = part()._states.size;
            off();
            await wait(name === 'reduced animations' ? 900 : 60);
            put(shown === 1 && layers() === 0 && !wrong().length, `${name} while it goes ${up ? 'up' : 'down'}: at once ${wrong()} sheets ${layers()}, had ${shown}`);
            await wait(600);
            on();
            await wait(900);
            if (win.minimized)
                win.unminimize();
            await rests();
            say('and on again', !win.minimized && !!part());
        }
    }
    parasite()._settings.set_string('style', 'lite');
    win.minimize();
    await wait(100);
    put(layers() === 0, 'Lite: none of it');
    await wait(700);
    win.unminimize();
    await wait(700);
    say('Lite: the window is there');
    parasite()._settings.set_string('style', 'venom');
    parasite()._settings.set_string('speed', 'light');
    win.minimize();
    await wait(100);
    put(layers() === 0, 'speed Light: none of it');
}

async function lock(test) {
    const {wait} = test, it = await start(test), {open, rests, say, part, layers, check: put} = it, win = await open(TEXT);
    await rests();
    for (const up of [false, true]) {
        if (up)
            win.unminimize();
        else
            win.minimize();
        await wait(120);
        Main.screenShield.lock(false);
        await wait(2500);
        put(layers() === 0, 'locked midway: no goo left');
        Main.screenShield.deactivate(false);
        for (let i = 0; i < 160 && !part(); i++)
            await wait(50);
        await wait(2500);
        say('unlocked', !!part() && win.minimized === !up);
    }
    win.minimize();
    await wait(120);
    put(part()._states.size === 1, 'and it works again');
}

/** What it costs, as a 60 Hz screen would see it, that nothing is drawn after it, and that no memory is kept. */
const cost = style => async test => {
    const {wait, note} = test, it = await start(test, style), {open, rests, part, say} = it;
    const win = await open(FILES);
    await rests();
    pace();
    const measure = async (name, act) => {
        const times = [];
        let last = 0, gpu = gpuTime();
        const id = global.stage.connect('after-paint', () => {
            const at = GLib.get_monotonic_time();
            if (last)
                times.push((at - last) / 1000);
            last = at;
        });
        act();
        await wait(style === 'lite' ? 420 : 100);
        for (let i = 0; i < 60 && part()?._states.size; i++)
            await wait(16);
        global.stage.disconnect(id);
        gpu = (gpuTime() - gpu) / 1e6 / Math.max(1, times.length);
        times.sort((a, b) => a - b);
        note(`info ${name}: ${times.length} frames, middle ${times[times.length >> 1]?.toFixed(1)} ms, 95% ${times[Math.floor(times.length * 0.95)]?.toFixed(1)}, worst ${times.at(-1)?.toFixed(1)}; graphics ${gpu.toFixed(1)} ms a frame`);
        await wait(700);
    };
    for (const size of ['small', 'maximised']) {
        if (size === 'small')
            await place(test, win, 700, 300, 2000, 1300);
        else
            maximise(win);
        await wait(1200);
        for (let i = 0; i < 2; i++) {
            await measure(`${size} down`, () => win.minimize());
            await measure(`${size} up`, () => win.unminimize());
        }
    }
    if (style === 'lite')
        return;
    let steps = 0;
    const step = part()._frame;
    part()._frame = function (...args) {
        steps++;
        return step.apply(this, args);
    };
    await wait(2500);
    delete part()._frame;
    say(`at rest nothing is worked out: ${steps} steps`, steps === 0);
};

/** Which half costs what: all of it, without the goo, without the window. */
async function halves(test) {
    const {wait, note} = test, it = await start(test), {open, rests, part} = it, win = await open(FILES), place_ = part()._place;
    await rests();
    pace();
    const ways = {all: () => {}, 'no goo': state => state.sheet.frame.hide(), 'no window': state => state.pane.hide(), neither: state => state.layer.hide()};
    for (let i = 0; i < 2; i++) {
        for (const [name, off] of Object.entries(ways)) {
            part()._place = function (state) {
                place_.call(this, state);
                off(state);
            };
            let frames = 0;
            const id = global.stage.connect('after-paint', () => frames++), gpu = gpuTime();
            for (const act of ['minimize', 'unminimize']) {
                win[act]();
                await wait(100);
                for (let n = 0; n < 60 && part()._states.size; n++)
                    await wait(16);
            }
            global.stage.disconnect(id);
            note(`info ${name}: ${((gpuTime() - gpu) / 1e6 / frames).toFixed(1)} ms a frame, ${frames}`);
            await wait(500);
        }
    }
}

/** That no memory is kept: every window that closes was a picture. */
async function keep(test) {
    const {wait, note} = test, {open} = await start(test);
    const memory = () => Number(/VmRSS:\s+(\d+)/.exec(new TextDecoder().decode(GLib.file_get_contents('/proc/self/status')[1]))[1]) / 1024;
    const round = async n => {
        for (let i = 0; i < n; i++) {
            const each = await open(TEXT);
            await wait(500);
            each.delete(time());
            await wait(600);
        }
        imports.system.gc();
        await wait(1000);
        return memory();
    };
    const first = await round(8), then = await round(12);
    note(`info memory after 8 windows ${first.toFixed(0)} MB, after 20 ${then.toFixed(0)} MB`);
}

const FEW = [[0.09, 0.13, 0.17, 0.25, 0.36], [0.07, 0.17, 0.27]];
export {start};
export default {look: look(FILES, [500, 300, 2200, 1280]), light: look(SUMS, [500, 300, 1400, 1280], FEW), max: look(FILES, 'max', FEW), check, more, midway, lock, halves, order, crowd, type: type('venom'), litetype: type('lite'),
    cost: cost('venom'), litecost: cost('lite'), keep};
