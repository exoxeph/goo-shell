// SPDX-License-Identifier: GPL-3.0-or-later
// What the running add-ons cost: processor and graphics time as a share of one core or engine, frames, and memory, while
// nothing happens, while quick settings opens and closes, and with the dashboard open. tests/cost.sh runs it per add-on.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import System from 'system';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const read = path => {
    try {
        return new TextDecoder().decode(GLib.file_get_contents(path)[1]);
    } catch {
        return '';
    }
};
const names = path => {
    const list = [];
    const files = Gio.File.new_for_path(path).enumerate_children('standard::name', 0, null);
    for (let info; (info = files.next_file(null));)
        list.push(info.get_name());
    return list;
};
// nanoseconds on a processor, by every thread of the shell
const cpu = () => names('/proc/self/task').reduce((sum, t) => sum + Number(read(`/proc/self/task/${t}/schedstat`).split(' ')[0]), 0);
// nanoseconds on the graphics chip (Intel and AMD say so); the same client can be behind several files
export const gpuTime = () => {
    const clients = new Map();
    for (const f of names('/proc/self/fdinfo')) {
        const text = read(`/proc/self/fdinfo/${f}`);
        const id = text.match(/drm-client-id:\s*(\d+)/)?.[1];
        if (id)
            clients.set(id, Number(text.match(/drm-engine-(?:render|gfx):\s*(\d+)/)?.[1] ?? 0));
    }
    return [...clients.values()].reduce((a, b) => a + b, 0);
};

/** Megabytes. */
export const memory = () => Math.round(Number(read('/proc/self/smaps_rollup').match(/^Pss:\s+(\d+)/m)[1]) / 1024);

/** Megabytes the graphics chip holds for the shell, by what the driver calls them (total, resident, purgeable…). */
export const gpuMemory = () => {
    const clients = new Map();
    for (const f of names('/proc/self/fdinfo')) {
        const text = read(`/proc/self/fdinfo/${f}`), id = text.match(/drm-client-id:\s*(\d+)/)?.[1];
        if (id)
            clients.set(id, text);
    }
    const sum = {};
    for (const text of clients.values()) {
        for (const [, kind, n, unit] of text.matchAll(/drm-(\w+)-(?:system|local|stolen|vram|gtt)[\w-]*:\s*(\d+)\s*(\w*)/g))
            sum[kind] = (sum[kind] ?? 0) + n / ({KiB: 1024, MiB: 1}[unit] ?? 1048576);
    }
    return Object.fromEntries(Object.entries(sum).map(([kind, mb]) => [kind, Math.round(mb)]));
};

// A hidden desktop has no screen to wait for, and draws hundreds of frames a second whenever anything moves. This makes it
// wait as a 60 Hz screen would (sleeping, which costs no processor time), so that what is measured is what a laptop does.
const FRAME = 1e6 / 60;
export function pace() {
    let painted = 0, updates = 0, last = 0;
    const rest = since => {
        const left = since + FRAME - GLib.get_monotonic_time();
        if (left > 0)
            GLib.usleep(left);
        return GLib.get_monotonic_time();
    };
    global.stage.connect('after-paint', () => {
        painted = last = rest(painted);
        updates = 0;
    });
    global.stage.connect('before-update', () => {
        if (++updates > 2)
            last = rest(last);
    });
}

const sampler = note => {
    pace();
    let paints = 0;
    global.stage.connect('after-paint', () => paints++);
    return async (name, during) => {
        const [c, g, p, t] = [cpu(), gpuTime(), paints, GLib.get_monotonic_time()];
        await during();
        const ns = (GLib.get_monotonic_time() - t) * 1000;
        note(`COST ${name} cpu ${((cpu() - c) / ns * 100).toFixed(2)} gpu ${((gpuTime() - g) / ns * 100).toFixed(2)} frames ${((paints - p) / ns * 1e9).toFixed(1)}`);
    };
};
export const openBusy = (...how) => Gio.Subprocess.new(['gjs', '-m', Gio.File.new_for_uri(import.meta.url).get_parent().get_child('busy-window.js').get_path(), ...how], 0);

// What a day leaves behind: the same measured before and after locking, other wallpapers, menus, windows and the dashboard, each many times.
export async function day({wait, note}) {
    const sample = sampler(note), manager = Main.extensionManager, {menu} = Main.panel.statusArea.quickSettings;
    const background = new Gio.Settings({schema_id: 'org.gnome.desktop.background'}), dash = () => manager.lookup('deskwidgets@local')?.stateObj?.dashboard;
    const mine = background.get_string('picture-uri-dark'), folder = Gio.File.new_for_uri(mine).get_parent();
    const walls = names(folder.get_path()).filter(name => /\.(jpe?g|png)$/i.test(name)).slice(0, 6).map(name => folder.get_child(name).get_uri());
    const look = async when => {
        for (let i = 0; i < 3; i++) {
            System.gc();
            await wait(300);
        }
        note(`COST memory ${when} ${memory()} graphics ${JSON.stringify(gpuMemory())}`);
        await sample(`${when}-idle`, () => wait(7000));
        const app = openBusy('floating');
        await wait(3500);
        await sample(`${when}-app`, () => wait(5000));
        app.force_exit();
        await wait(1500);
    };
    const rounds = {
        locks: async () => {
            for (let i = 0; i < 4; i++) {
                Main.screenShield.lock(false);
                await wait(3000);
                Main.screenShield.deactivate(false);
                await wait(4500);
            }
        },
        walls: async () => {
            for (const uri of [...walls, mine]) {
                ['picture-uri', 'picture-uri-dark'].forEach(key => background.set_string(key, uri));
                await wait(3500);
            }
        },
        use: async () => {
            for (let i = 0; i < 8; i++) {
                menu.open();
                await wait(700);
                menu.close();
                await wait(500);
                dash()?.open();
                await wait(900);
                dash()?.close();
                await wait(700);
                if (i % 2) {
                    const app = openBusy('maximized');
                    await wait(1500);
                    app.force_exit();
                    await wait(700);
                }
            }
        },
    };
    await wait(11000);
    Main.overview.hide();
    await wait(3000);
    await look('fresh');
    for (const [name, round] of Object.entries(rounds)) {
        await round();
        await wait(4000);
        await look(name);
    }
    note('COST done');
}

export async function cost({wait, note}) {
    const sample = sampler(note);
    await wait(11000);
    Main.overview.hide();
    await wait(4000);
    await sample('idle', () => wait(16000));
    System.gc();
    await wait(300);
    note(`info the cat is on the ${globalThis.__goocatTest?.cat.on ?? '-'}`);
    note(`COST memory ${memory()}`);
    for (const size of ['floating', 'maximized', 'video']) {
        const app = openBusy(...size === 'video' ? ['maximized', 'whole'] : [size]);
        await wait(5000);
        await sample(size, () => wait(8000));
        app.force_exit();
        await wait(1500);
    }
    const {menu} = Main.panel.statusArea.quickSettings;
    await sample('menus', async () => {
        for (let i = 0; i < 5; i++) {
            menu.open();
            await wait(1100);
            menu.close();
            await wait(900);
        }
    });
    const dash = Main.extensionManager.lookup('deskwidgets@local')?.stateObj?.dashboard;
    if (dash) {
        dash.open();
        await wait(2000);
        await sample('dashboard', () => wait(6000));
        dash.close();
    }
    note('COST done');
}

// How long the goo of a menu goes on moving, at each speed, and that nothing of it is left after closing.
export async function speeds({wait, note}) {
    pace();
    const check = (ok, name) => note(`${ok ? 'PASS' : 'FAIL'} ${name}`);
    await wait(11000);
    Main.overview.hide();
    await wait(3000);
    const parasite = globalThis.__parasiteTest;
    const part = parasite._parts.find(p => p.name === 'menus');
    const {menu} = Main.panel.statusArea.quickSettings;
    const time = async act => {
        const start = GLib.get_monotonic_time();
        let last = start, near = start, box = null;
        const id = global.stage.connect('after-paint', () => {
            const g = part._states.get(menu)?.growth;
            if (!g?.shown)
                return;
            last = GLib.get_monotonic_time();
            const now = g.rect.map(s => s.value);
            if (box && now.some((v, i) => Math.abs(v - box[i]) > 1) || g.life.value > 0.05)
                near = last;
            box = now;
            if (!part._clock.is_playing())
                last = near;
        });
        act();
        await wait(2500);
        global.stage.disconnect(id);
        return Math.round((near - start) / 1000);
    };
    for (const speed of ['calm', 'normal', 'fast', 'light']) {
        parasite._settings.set_string('speed', speed);
        await wait(300);
        const open = [], close = [];
        for (let i = 0; i < 3; i++) {
            open.push(await time(() => menu.open()));
            close.push(await time(() => menu.close()));
        }
        const middle = list => [...list].sort((a, b) => a - b)[1];
        note(`SPEED ${speed}: opening ${middle(open)} ms, closing ${middle(close)} ms`);
        check(!part.shownCount && !part._clock.is_playing(), `${speed}: nothing left after closing`);
    }
    for (const p of ['blobbar@local', 'deskwidgets@local', 'lockrice@local', 'notchlaunch@local', 'parasite@local'])
        check(Main.extensionManager.lookup(p)?.state === 1, `${p} is running ${Main.extensionManager.lookup(p)?.error ?? ''}`);
    check(Main.extensionManager.lookup('blobbar@local').stateObj._strength.speed === 'light', 'the taskbar hears the setting too');
    note('done');
}

// Frames drawn in a second of a plain GNOME animation, of an empty timeline, and by each part of the goo.
export async function frames({wait, note}) {
    pace();
    await wait(11000);
    Main.overview.hide();
    await wait(3000);
    let paints = 0, before = 0;
    global.stage.connect('after-paint', () => paints++);
    global.stage.connect('before-update', () => before++);
    const count = async (name, act, stop) => {
        const [p, b, c] = [paints, before, cpu()];
        act();
        await wait(1000);
        const ms = (cpu() - c) / 1e6;
        note(`FRAMES ${name}: ${paints - p} painted, ${before - b} updates, ${ms.toFixed(0)} ms of processor, ${(ms / Math.max(1, paints - p)).toFixed(2)} a frame`);
        stop?.();
        await wait(1500);
    };
    const box = new St.Widget({style: 'background-color: red;', width: 100, height: 100, x: 600, y: 600});
    Main.layoutManager.uiGroup.add_child(box);
    await count('ease', () => box.ease({x: 1200, duration: 1000, mode: Clutter.AnimationMode.LINEAR}));
    const run = async (name, actor, each) => {
        const clock = new Clutter.Timeline({actor, duration: 1000, repeat_count: -1});
        clock.connect('new-frame', each);
        await count(name, () => clock.start(), () => clock.stop());
    };
    let i = 0;
    await run('stage timeline, moving', global.stage, () => (box.x = 600 + i++ % 300));
    await run('own timeline, moving', box, () => (box.x = 600 + i++ % 300));
    await run('stage timeline, redraw', global.stage, () => box.queue_redraw());
    await run('stage timeline, idle', global.stage, () => {});
    const {menu} = Main.panel.statusArea.quickSettings;
    await count('menu open', () => menu.open(), null);
    await count('menu close', () => menu.close(), null);
    const part = globalThis.__parasiteTest?._parts.find(p => p.name === 'menus');
    // who asks for the desktop to be laid out again
    const asked = new Map();
    const watch = actor => {
        actor.connect('queue-relayout', a => {
            const name = `${a.name ?? ''}:${a.constructor.name}:${a.get_style_class_name?.() ?? ''}`;
            asked.set(name, (asked.get(name) ?? 0) + 1);
        });
        actor.get_children().forEach(watch);
    };
    if (part) {
        watch(Main.layoutManager.uiGroup);
        let own = 0, n = 0, seen = [];
        const frame = part._frame;
        part._frame = function (...args) {
            const t = GLib.get_monotonic_time();
            const r = frame.apply(this, args);
            own += GLib.get_monotonic_time() - t;
            n++;
            const g = part._states.get(menu)?.growth;
            seen.push(`${g?.life.value.toFixed(3)}/${Math.max(...g.rect.map(v => Math.abs(v.value - v.target))).toFixed(1)}`);
            return r;
        };
        await count('menu open, timed', () => menu.open(), null);
        note(`FRAMES own code ${(own / n / 1000).toFixed(2)} ms a frame over ${n}: ${seen.filter((_, i) => i % 4 === 0).join(' ')}`);
        note(`FRAMES layouts asked by ${[...asked].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([n, c]) => `${n} ${c}`).join(', ')}`);
        await run('menu open, small thing moving', box, () => (box.x = 600 + i++ % 300));
        const {growth} = part._states.get(menu);
        await run('menu open, goo redrawn', box, () => growth.canvas.queue_redraw());
        await run('menu open, goo resized', box, () => growth.canvas.set_width(growth.canvas.width + (i++ % 2 ? 1 : -1)));
        await run('menu open, menu half clear', box, () => (menu.box.opacity = 100 + i++ % 50));
        menu.box.opacity = 255;
        menu.close();
    }
    note('COST done');
}

// What every repeating job of ours takes by itself: ms a second, while nothing happens.
export async function timers({wait, note}) {
    await wait(9000);
    Main.overview.hide();
    await wait(3000);
    const jobs = [['blobbar@local', '_poll'], ['blobbar@local', '_underneath'], ['blobbar@local', '_frame'],
        ['barstyles@local', '_apply'], ['barstyles@local', '_syncBezel'], ['barstyles@local', '_paintTiles'], ['barstyles@local', '_island'],
        ['barstyles@local', '_balance'], ['barstyles@local', '_cover'], ['barstyles@local', '_shift'], ['barstyles@local', '_tuck']];
    const spent = new Map();
    for (const [uuid, name] of jobs) {
        const ext = Main.extensionManager.lookup(uuid)?.stateObj;
        const old = ext?.[name];
        if (!old)
            continue;
        const key = `${uuid.split('@')[0]}.${name}`;
        spent.set(key, [0, 0]);
        ext[name] = function (...args) {
            const t = GLib.get_monotonic_time();
            const r = old.apply(this, args);
            const s = spent.get(key);
            s[0] += GLib.get_monotonic_time() - t;
            s[1]++;
            return r;
        };
    }
    await wait(10000);
    for (const [key, [us, n]] of spent)
        note(`TIMER ${key}: ${(us / 10000).toFixed(2)} ms a second, ${(n / 10).toFixed(1)} times, ${(us / 1000 / Math.max(1, n)).toFixed(3)} ms each`);
    note('COST done');
}

// How long the bar's icons take to come to rest beside the island after unlocking.
export async function unlockbar({wait, note}) {
    await wait(9000);
    Main.overview.hide();
    await wait(2000);
    if (Main.screenShield._shortLightbox)
        Main.screenShield._shortLightbox.lightOn = () => {};
    for (let round = 1; round <= 2; round++) {
        Main.screenShield.lock(false);
        await wait(4000);
        Main.screenShield.deactivate(false);
        for (let i = 0; i < 100 && Main.screenShield.locked; i++)
            await wait(50);
        const start = GLib.get_monotonic_time();
        let was = '', last = 0, under = 0;
        for (let i = 0; i < 80; i++) {
            const {_leftBox: left, _centerBox: center, _rightBox: right} = Main.panel;
            const island = Main.layoutManager.uiGroup.get_children().find(a => a.name === 'isleIsland');
            const [ix] = island?.get_transformed_position() ?? [0];
            const spot = a => a.get_transformed_position()[0];
            const ends = left.get_children().filter(a => a.visible && a.width > 1).map(a => spot(a) + a.width);
            const now = [left, right].map(b => b._barstylesShift).concat(center.x, center.width, Math.round(ix), Math.round(island?.width ?? 0)).join(' ');
            const ms = Math.round((GLib.get_monotonic_time() - start) / 1000);
            if (now !== was) {
                note(`BAR ${round} ${ms} ms: shifts, middle, island ${now}`);
                last = ms;
            }
            if (island?.visible && Math.max(...ends) > ix + (island._shoulder?.value ?? 0) + 1)
                under = ms;
            was = now;
            await wait(100);
        }
        note(`UNLOCK ${round}: at rest after ${last} ms, icons under the island until ${under} ms`);
    }
    note('COST done');
}

// What the mode costs beyond its animations: at rest, while a small thing elsewhere goes on redrawing (an app with a spinner), while
// the pointer crosses the bars, and what memory is left with after everything was opened a few times.
// usage: KEYFILE_SET="org/gnome/shell/extensions/parasite:style='venom'" bash tests/cats.sh <results> toll
export async function toll({wait, note}) {
    pace();
    let paints = 0;
    global.stage.connect('after-paint', () => paints++);
    const sample = async (name, during) => {
        const [c, g, p, t] = [cpu(), gpuTime(), paints, GLib.get_monotonic_time()];
        await during();
        const ns = (GLib.get_monotonic_time() - t) * 1000, n = Math.max(1, paints - p);
        note(`TOLL ${name}: processor ${((cpu() - c) / ns * 100).toFixed(1)}%, graphics ${((gpuTime() - g) / ns * 100).toFixed(1)}%, ${(n / ns * 1e9).toFixed(1)} frames/s, a frame ${((cpu() - c) / 1e6 / n).toFixed(2)} + ${((gpuTime() - g) / 1e6 / n).toFixed(2)} ms`);
    };
    const hold = name => {
        System.gc();
        note(`TOLL memory ${name}: ${memory()} MB, graphics ${JSON.stringify(gpuMemory())}`);
    };
    await wait(11000);
    Main.overview.hide();
    await wait(4000);
    note(`TOLL style ${globalThis.__parasiteTest?._settings.get_string('style')}`);
    hold('at first');
    await sample('rest', () => wait(8000));
    const box = new St.Widget({style: 'background-color: red;', width: 60, height: 60, x: 900, y: 700}), clock = new Clutter.Timeline({actor: box, duration: 1000, repeat_count: -1});
    Main.layoutManager.uiGroup.add_child(box);
    let i = 0;
    clock.connect('new-frame', () => (box.opacity = 100 + i++ % 100));
    const spin = async (name, during) => {
        clock.start();
        await wait(300);
        await sample(name, during);
        clock.stop();
    };
    await spin('something redraws', () => wait(5000));
    const pointer = (Clutter.get_default_backend?.() ?? global.stage.get_context().get_backend()).get_default_seat().create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const {width, height} = Main.layoutManager.primaryMonitor;
    for (const [name, y] of [['the top bar', 16], ['the taskbar', height - 30], ['the desktop', height / 2]]) {
        await sample(`pointer over ${name}`, async () => {
            for (let k = 0; k < 150; k++) {
                pointer.notify_absolute_motion(GLib.get_monotonic_time(), width * (0.05 + 0.9 * k / 150), y);
                await wait(16);
            }
        });
        await wait(1500);
    }
    hold('before use');
    const {menu} = Main.panel.statusArea.quickSettings, dash = Main.extensionManager.lookup('deskwidgets@local')?.stateObj?.dashboard;
    for (let round = 1; round <= 4; round++) {
        for (let k = 0; k < 3; k++) {
            for (const thing of [menu, ...dash ? [dash] : []]) {
                thing.open();
                await wait(1000);
                thing.close();
                await wait(700);
            }
        }
        await wait(600);
        hold(`after round ${round}`);
    }
    await wait(2000);
    await sample('rest after use', () => wait(6000));
    await spin('something redraws after use', () => wait(4000));
    note('done');
}

// What memory does over ordinary use, as it is and without tidying it up first, and whether a clock goes on when nothing moves.
export async function hoard({wait, note}) {
    pace();
    let paints = 0;
    global.stage.connect('after-paint', () => paints++);
    await wait(11000);
    Main.overview.hide();
    await wait(3000);
    const parasite = globalThis.__parasiteTest, seat = (Clutter.get_default_backend?.() ?? global.stage.get_context().get_backend()).get_default_seat();
    const keys = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE), pointer = seat.create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const key = (k, down) => keys.notify_keyval(GLib.get_monotonic_time(), k, down ? Clutter.KeyState.PRESSED : Clutter.KeyState.RELEASED);
    const windows = () => global.get_window_actors().map(a => a.meta_window).filter(w => w.get_window_type() === 0 && !w.skip_taskbar);
    const say = name => note(`HOARD ${name}: ${memory()} MB, graphics ${gpuMemory().total}, of it purgeable ${gpuMemory().purgeable}`);
    const skin = GLib.getenv('SHOT_FACES');
    if (skin)
        globalThis.__deskwidgetsTest.looks.setLook({skin});
    note(`HOARD style ${parasite._settings.get_string('style')} ${skin}`);
    for (const app of ['org.gnome.Nautilus', 'org.gnome.Calculator', 'org.gnome.TextEditor'])
        Gio.DesktopAppInfo.new(`${app}.desktop`).launch([], null);
    await wait(5000);
    say(`${windows().length} windows open`);
    const {menu} = Main.panel.statusArea.quickSettings, dash = Main.extensionManager.lookup('deskwidgets@local')?.stateObj?.dashboard;
    let from = null;
    const begin = () => (from = [cpu(), gpuTime(), paints, GLib.get_monotonic_time()]);
    // where our own time goes: every method of a part and what it draws with
    const spent = new Map(), stack = [];
    const time = (object, name, tag) => {
        const real = object?.[name];
        if (typeof real !== 'function' || Object.hasOwn(object, `timed ${name}`))
            return;
        object[`timed ${name}`] = true;
        object[name] = function (...args) {
            const t = GLib.get_monotonic_time();
            stack.push(0);
            try {
                return real.apply(this, args);
            } finally {
                const all = GLib.get_monotonic_time() - t, inner = stack.pop(), sum = spent.get(tag) ?? [0, 0];
                spent.set(tag, [sum[0] + all - inner, sum[1] + 1]);
                if (stack.length)
                    stack[stack.length - 1] += all;
            }
        };
    };
    if (GLib.getenv('GOO_PODS_DEBUG')) {
        for (const each of parasite._parts) {
            for (const name of ['_frame', '_place', '_step', '_lay', '_wide', '_sharp', '_light', '_state', '_stack', '_fill', '_start', '_choices', '_clear', '_forget', 'step'])
                time(each, name, `${each.name}.${name}`);
            for (const Kind of each._kinds ?? [])
                time(Object.getPrototypeOf(Kind.prototype).setUniforms ? Object.getPrototypeOf(Kind.prototype) : Kind.prototype, 'setUniforms', 'setUniforms');
        }
    }
    const still = async name => {
        if (spent.size)
            note(`HOARD own ${name}: ${[...spent].sort((a, b) => b[1][0] - a[1][0]).slice(0, 12).map(([tag, [us, n]]) => `${tag} ${(us / 1000).toFixed(0)} ms/${n}`).join(', ')}`);
        spent.clear();
        const [c, g, p0] = from;
        note(`HOARD during ${name}: ${((cpu() - c) / 1e6).toFixed(0)} ms of processor, ${((gpuTime() - g) / 1e6).toFixed(0)} of graphics, ${paints - p0} frames in ${((GLib.get_monotonic_time() - from[3]) / 1e6).toFixed(1)} s`);
        await wait(1500);
        const p = paints;
        await wait(1000);
        const busy = parasite._parts.filter(each => each._clock?.is_playing()).map(each => each.name);
        note(`HOARD ${busy.length || paints - p > 8 ? 'BUSY' : 'still'} after ${name}: ${paints - p} frames in a second, clocks ${busy.join() || 'none'}`);
        say(name);
        begin();
    };
    const {width, height} = Main.layoutManager.primaryMonitor;
    begin();
    for (let round = 1; round <= (Number(GLib.getenv('CARD_BOARD')) || 2); round++) {
        for (let k = 0; k < 4; k++) {
            for (const w of windows()) {
                w.minimize();
                await wait(500);
                w.unminimize();
                await wait(600);
            }
        }
        await still(`windows ${round}`);
        for (let k = 0; k < 5; k++) {
            key(Clutter.KEY_Alt_L, true);
            for (let i = 0; i < 2; i++) {
                key(Clutter.KEY_Tab, true);
                key(Clutter.KEY_Tab, false);
                await wait(300);
            }
            key(Clutter.KEY_Alt_L, false);
            await wait(700);
        }
        await still(`alt tab ${round}`);
        for (let k = 0; k < 40; k++) {
            pointer.notify_absolute_motion(GLib.get_monotonic_time(), width * (0.01 + 0.12 * (k % 20) / 20), height - 40);
            await wait(150);
        }
        pointer.notify_absolute_motion(GLib.get_monotonic_time(), width / 2, height / 2);
        await still(`taskbar ${round}`);
        for (let k = 0; k < 5; k++) {
            dash.open();
            await wait(1000);
            dash.close();
            await wait(600);
        }
        await still(`dashboard ${round}`);
        for (let k = 0; k < 5; k++) {
            menu.open();
            await wait(600);
            menu.close();
            await wait(500);
        }
        await still(`menus ${round}`);
        for (let k = 0; k < 60; k++) {
            pointer.notify_absolute_motion(GLib.get_monotonic_time(), width * (0.05 + 0.9 * (k % 30) / 30), 16);
            await wait(50);
        }
        pointer.notify_absolute_motion(GLib.get_monotonic_time(), width / 2, height / 2);
        await still(`top bar ${round}`);
    }
    System.gc();
    await wait(1500);
    say('tidied');
    note('done');
}
