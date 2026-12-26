// SPDX-License-Identifier: GPL-3.0-or-later
// The cat on the bar: its place, a real pointer on it, when it must not be seen, a lock, and what it costs at rest.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {PACKAGE_VERSION} from 'resource:///org/gnome/shell/misc/config.js';

export const rectOf = actor => {
    const [x, y] = actor.get_transformed_position(), [w, h] = actor.get_transformed_size();
    return [x, y, x + w, y + h];
};
export function mouse(wait) {
    const seat = (Clutter.get_default_backend?.() ?? global.stage.get_context().get_backend()).get_default_seat();
    const pointer = seat.create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE), now = () => GLib.get_monotonic_time();
    const to = (x, y) => pointer.notify_absolute_motion(now(), x, y);
    const button = (down, which = Clutter.BUTTON_PRIMARY) => pointer.notify_button(now(), which, Clutter.ButtonState[down ? 'PRESSED' : 'RELEASED']);
    return {to, button, pointer, now, async click(x, y, which) {
        to(x, y);
        await wait(150);
        button(true, which);
        await wait(60);
        button(false, which);
        await wait(60);
    }};
}
export async function windows(wait, count) {
    const app = Shell.AppSystem.get_default().lookup_app('org.gnome.TextEditor.desktop');
    app.activate();
    for (let i = 0; i < 50 && !app.get_windows().length; i++)
        await wait(200);
    while (app.get_windows().length < count) {
        const had = app.get_windows().length;
        app.open_new_window(-1);
        for (let i = 0; i < 40 && app.get_windows().length === had; i++)
            await wait(200);
    }
    await wait(1200);
    return app.get_windows();
}
const maximize = win => win.set_maximize_flags ? win.maximize() : win.maximize(Meta.MaximizeFlags.BOTH);

// What every part starts with. `now()` is the cat of the moment: a lock makes a new one.
export async function begin({note, wait}) {
    const check = (ok, name) => note((ok ? 'PASS ' : 'FAIL ') + name);
    new Gio.Settings({schema_id: 'org.gnome.desktop.interface'}).set_boolean('enable-hot-corners', false);
    Main.overview.hide();
    const hand = mouse(wait);
    hand.to(600, 700);
    for (let i = 0; i < 40 && !globalThis.__goocatTest?.cat.available; i++)
        await wait(300);
    await wait(2500);
    if (!globalThis.__goocatTest)
        throw Error('the cat add-on does not run');
    const bar = () => globalThis.__goocatTest.cat._home.measure();
    const inGap = () => {
        const {hit} = globalThis.__goocatTest.cat, [a, y1, b, y2] = rectOf(hit), {taken, top, bottom} = bar();
        return hit.mapped && taken.every(([from, end]) => b <= from || a >= end) && y1 >= top - 2 && y2 <= bottom + 2;
    };
    return {...hand, check, bar, inGap, taskbar: global.zorinTaskbar?.panels?.[0]};
}

export async function cat({note, wait, shot}) {
    const {to, click, button, pointer, now, check, bar, inGap, taskbar} = await begin({note, wait}), T = globalThis.__goocatTest;
    check(T.cat.available && T.cat.perch.still, 'it sits there and has come to rest');
    check(inGap(), `it is in the gap, clear of everything (${rectOf(T.cat.hit).map(Math.round)}; taken ${JSON.stringify(bar().taken.map(t => t.map(Math.round)))})`);
    await shot('cat-1-sits');

    // a real pointer
    const middle = () => {
        const [a, b, c, d] = rectOf(T.cat.hit);
        return [(a + c) / 2, (b + d) / 2];
    };
    await click(...middle());
    check(T.cat.perch.move === 'rub', `click: it rubs up (${T.cat.perch.move})`);
    await wait(900);
    await shot('cat-2-rub');
    await wait(3000);
    await click(...middle());
    await click(...middle());
    check(T.cat.perch.move.startsWith('dab'), `quick second click: a paw (${T.cat.perch.move})`);
    await wait(3500);
    pointer.notify_discrete_scroll?.(now(), Clutter.ScrollDirection.UP, Clutter.ScrollSource.WHEEL);
    await wait(80);
    check(T.cat.perch.move === 'tumble', `scroll: it rolls over (${T.cat.perch.move})`);
    await wait(1300);
    await shot('cat-2-roll');
    await wait(2200);
    button(true);
    await wait(450);
    check(T.cat.perch.move === 'pounce', `held down: it pounces (${T.cat.perch.move})`);
    button(false);
    await wait(2500);
    T.cat.play('limber');
    await wait(1500);
    await shot('cat-2-stretch');
    await wait(2800);
    await click(...middle(), Clutter.BUTTON_SECONDARY);
    await wait(700);
    check(T.menu?.isOpen, 'right click: its menu');
    await shot('cat-3-menu');
    T.menu.close();
    await wait(1200);
    to(600, 700);

    // what was there before still works
    if (taskbar)
        check(bar().row === taskbar.panel, 'it chose Zorin’s taskbar');
    const start = taskbar?.panel?.statusArea?.['zorin-menu'] ?? Main.panel.statusArea.quickSettings;
    const [x1, y1, x2, y2] = rectOf(start);
    await click((x1 + x2) / 2, (y1 + y2) / 2);
    await wait(900);
    // with Isle Home, that button opens the island instead
    const island = Main.layoutManager.uiGroup.get_children().find(a => a.name === 'isleIsland');
    const open = (start._menu ?? start.menu).isOpen || island?.width > 600;
    check(open, 'the bar’s own buttons still take a click');
    (start._menu ?? start.menu).close();
    await wait(1200);

    // windows
    const at = T.cat._x, had = JSON.stringify(bar().taken);
    const [win] = await windows(wait, 1);
    note(`info ${at} to ${T.cat._x}: ${had} ${JSON.stringify(bar().taken)}`);
    check(T.cat._x === at, 'opening an app does not move it');
    maximize(win);
    await wait(2500);
    check(T.cat.available && inGap(), 'still in the gap with a maximised window');
    await shot('cat-4-maximised');
}

export async function cateyes({note, wait, shot}) {
    const {check} = await begin({note, wait}), T = globalThis.__goocatTest;
    const settings = T._settings, desk = Main.extensionManager.lookup('deskwidgets@local').stateObj, white = T.cat.look.eye;
    settings.set_boolean('wallpaper-eyes', true);
    await wait(1500);
    const first = T.cat.look.eye;
    check(first !== white && first === await desk.looks.accent(), `eyes like the wallpaper (${white} to ${first})`);
    await shot('cat-eyes');
    const back = new Gio.Settings({schema_id: 'org.gnome.desktop.background'}), dir = Gio.File.new_for_path('/usr/share/backgrounds');
    const all = dir.enumerate_children('standard::name', 0, null), names = [];
    for (let info; (info = all.next_file(null));)
        if (/\.jpe?g$/.test(info.get_name()))
            names.push(info.get_name());
    let other = first;
    for (const name of names.slice(0, 4)) {
        for (const key of ['picture-uri', 'picture-uri-dark'])
            back.set_string(key, dir.get_child(name).get_uri());
        await wait(4500);
        other = await desk.looks.accent();
        check(T.cat.look.eye === other, `they follow another wallpaper (${T.cat.look.eye}, ${other})`);
        if (other !== first)
            break;
    }
    check(other !== first, 'which has another colour');
    settings.set_boolean('wallpaper-eyes', false);
    await wait(500);
    check(T.cat.look.eye === white, 'white again');
}

export async function catroom({note, wait, shot}) {
    const {check, bar, inGap, taskbar} = await begin({note, wait}), T = globalThis.__goocatTest;
    const at = T.cat._x, [win] = await windows(wait, 1);
    win.make_fullscreen();
    await wait(1500);
    check(!T.cat.hit.mapped, 'gone in full screen');
    win.unmake_fullscreen();
    await wait(1500);
    check(T.cat.hit.mapped, 'back after full screen');
    Main.overview.show();
    await wait(1500);
    note(`info overview ${Main.overview.visible} why ${[...T.cat._why]}`);
    check(!T.cat.hit.mapped, 'gone in the overview');
    Main.overview.hide();
    await wait(1500);

    // the room fills up, and empties again
    const box = taskbar?._rightBox ?? Main.panel._rightBox;
    const block = new St.Widget({reactive: false, width: bar().to - bar().from, height: 4});
    const free = bar().to - Math.max(...bar().taken.map(t => t[0]).filter(x => x < T.cat._x), bar().from);
    block.width = Math.max(10, free * 0.3);
    const wide = new St.Bin({child: block, width: block.width});
    box.insert_child_at_index(wide, 0);
    await wait(3500);
    check(T.cat.available && inGap(), `the right side grew: it moved over (${Math.round(at)} to ${Math.round(T.cat._x ?? -1)})`);
    await shot('cat-5-pushed');
    wide.width = block.width = bar().to - bar().from;
    await wait(3500);
    check(!T.cat.available, 'no room: it is gone');
    wide.destroy();
    await wait(3500);
    check(T.cat.available && inGap(), 'room again: it is back');

    // pictures of the screen, the way other programs take them
    T._settings.set_boolean('in-pictures', false);
    const dark = async () => {
        const stream = Gio.MemoryOutputStream.new_resizable();
        let seen = false;
        const look = global.stage.connect('before-paint', () => (seen ||= T.cat.hit.mapped));
        await new Promise(done => new Shell.Screenshot().screenshot(false, stream, () => done()));
        seen ||= T.cat.hit.mapped;
        global.stage.disconnect(look);
        return seen;
    };
    check(await dark() === false, 'not there while a program takes a picture');
    await wait(1000);
    check(T.cat.hit.mapped, 'back a moment later');
    let during = true;
    const real = Main.screenshotUI._shooter?.constructor;
    Main.screenshotUI.open().catch(e => note('ui ' + e));
    during = T.cat.hit.mapped;
    await wait(1500);
    check(!T.cat.hit.mapped, `not there in GNOME’s screenshot tool (${during}, ${real?.name})`);
    Main.screenshotUI.close(true);
    await wait(1500);
    check(T.cat.hit.mapped, 'back when the tool is closed');
    T._settings.set_boolean('in-pictures', true);

}

export async function catlock({note, wait, shot}) {
    const {check, inGap} = await begin({note, wait});
    let T;
    if (Main.screenShield._shortLightbox)
        Main.screenShield._shortLightbox.lightOn = () => {};
    Main.screenShield.lock(false);
    await wait(4500);
    check(!globalThis.__goocatTest && !Main.layoutManager.uiGroup.get_children().some(a => a.name === 'gooCat'), 'nothing left on the lock screen');
    await shot('cat-6-lock');
    Main.screenShield.deactivate(false);
    // it sleeps on for three seconds after an unlock, then stretches
    for (let i = 0; i < 80 && !(globalThis.__goocatTest?.cat.available && !globalThis.__goocatTest._mind.has('away') && inGap()); i++)
        await wait(250);
    T = globalThis.__goocatTest;
    note(`why ${[...T?.cat._why ?? []]} x ${T?.cat._x} held ${T?.cat.perch.held} on ${JSON.stringify([...T?._mind._on ?? []])} idle ${global.backend.get_core_idle_monitor().get_idletime()} gap ${T && inGap()} mapped ${T?.cat.hit?.mapped} trip ${!!T?.cat._trip}`);
    check(T?.cat.available && !T._mind.has('away') && inGap(), 'back after unlocking');
    check(Main.layoutManager.uiGroup.get_children().filter(a => a.name === 'gooCat').length === 1, 'and only one of it');

    // at rest
    await wait(3000);
    for (let i = 0; i < 40 && T.cat.figure.busy; i++)
        await wait(250);
    GLib.source_remove(T.cat._blink);
    T.cat._blink = 0;
    const before = T.cat.figure.drawn, spot = () => `${Math.round(T.cat._x)} of ${JSON.stringify(T.cat._home.measure().taken.map(t => t.map(Math.round)))}`, was = spot();
    await wait(15000);
    note(`info it sat at ${was}, now at ${spot()}`);
    check(T.cat.figure.drawn === before && !T.cat.figure.busy, `nothing drawn in 15 s of sitting (${T.cat.figure.drawn - before})`);
    T._settings.set_boolean('you', false);
    T.tell('back');
    check(!T.cat.perch.move && !T.minds('you'), 'its You switch off: no greeting, and others may do it');
    T._settings.set_boolean('you', true);
    T.tell('back');
    check(!!T.cat.perch.move && T.minds('you'), 'and on: it greets');
    const ext = Main.extensionManager;
    ext.disableExtension('goocat@local');
    const there = () => Main.layoutManager.uiGroup.get_children().some(a => a.name === 'gooCat');
    for (let i = 0; i < 25 && there(); i++)
        await wait(200);
    check(!there(), 'switched off: melted away');
    ext.enableExtension('goocat@local');
    await wait(4000);
    check(globalThis.__goocatTest?.cat.available, 'switched on again');
}

// What it notices, with the real add-ons and made-up numbers in them.
export async function catwork({note, wait, shot}) {
    const {check} = await begin({note, wait}), T = globalThis.__goocatTest, {cat: c} = T;
    const ext = uuid => Main.extensionManager.lookup(uuid)?.stateObj;

    // builds
    const engine = ext('codepulse@local')._engine;
    const run = (id, tone) => ({id: `r${id}`, runId: id, tone, repo: 'me/shop', title: 'tests', detail: 'main', yours: true, counts: tone === 'negative',
        updatedAt: `2026-12-25T10:0${id}:00Z`, url: 'https://example.com/run', kind: 'run'});
    const say = actions => {
        engine.everLoaded = true;
        engine.sections = {...engine.sections, actions};
        engine._emit('changed', 'all');
    };
    say([run(1, 'positive')]);
    check(!c.perch.move, 'the first look at the builds is old news');
    say([run(2, 'negative'), run(1, 'positive')]);
    check(c.perch.move === 'topple', `a failed build: it falls over (${c.perch.move})`);
    check(T.showed('failed') && !T.showed('fixed'), 'and the island leaves that to the cat');
    await wait(1700);
    await shot('cat-7-failed');
    await wait(5000);
    say([run(3, 'positive')]);
    check(c.perch.move === 'rub', `fixed again: it rubs up (${c.perch.move}, ${c.perch.held})`);
    await wait(4000);
    T._open(c.hit, true);
    await wait(700);
    await shot('cat-8-what-happened');
    check(T._mind.history.map(h => h.text).join('|') === 'Fixed in shop: tests|Build failed in shop: tests', `the menu knows why (${T._mind.history.map(h => h.text)})`);
    T.menu.close();
    await wait(1000);

    // Do Not Disturb, for real
    const dnd = new Gio.Settings({schema_id: 'org.gnome.desktop.notifications'});
    dnd.set_boolean('show-banners', false);
    await wait(4800);       // it lies down first
    check(c.perch.held === 'sleep' && c.perch.still, 'Do Not Disturb: it sleeps');
    say([run(4, 'negative')]);
    check(!c.perch.move && T._mind.history.length === 3 && !T.showed('failed'), 'a failure then is only noted, and the island may show it');
    await shot('cat-9-sleeps');
    dnd.set_boolean('show-banners', true);
    await wait(1500);

    // sleeping for the day, through its setting
    T._settings.set_int64('asleep-until', Math.floor(Date.now() / 1000) + 3);
    await wait(500);
    check(c.perch.held === 'sleep', 'asleep for today');
    await wait(5500);
    check(c.perch.held !== 'sleep', 'and it wakes when that is over');

    // heat: the real add-on's listeners, made-up degrees
    const stats = ext('barstats@local');
    GLib.source_remove(stats._timer);
    const feed = async (temperature, seconds) => {
        for (let s = 0; s < seconds; s += 2) {
            for (const tell of stats._listeners)
                tell({temperature});
            await wait(2000);
        }
    };
    await feed('97°C', 24);
    check(c.perch.held === 'puddle', `hot: a puddle (${c.perch.held})`);
    await wait(500);
    await shot('cat-10-hot');
    await feed('70°C', 14);
    check(!['puddle', 'flat'].includes(c.perch.held), `cooled down (${c.perch.held})`);
    stats._timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 60, () => GLib.SOURCE_CONTINUE);
}

// Cards on a real board file, a reminder up at the island, a shared and a recorded screen.
export async function catdue({note, wait, shot}) {
    const {check} = await begin({note, wait}), T = globalThis.__goocatTest, {cat: c} = T;
    const root = Main.extensionManager.lookup('deskwidgets@local').stateObj.dashboard.root;
    const write = text => GLib.file_set_contents(`${root}/boards/cat-test.md`, `---\nkanban-plugin: board\n---\n\n${text}`);
    GLib.mkdir_with_parents(`${root}/boards`, 0o700);
    const id = n => `  <!-- card: 00000000-0000-0000-0000-00000000000${n} -->\n`;
    const old = `- [x] A\n${id(8)}- [x] B\n${id(9)}`, stamp = GLib.DateTime.new_now_local().format('%Y-%m-%dT%H:%M');
    write(`## Todo\n- [ ] Fix login\n${id(1)}\n## Doing\n\n## Done\n${old}`);
    await wait(7500);         // the first board of all: GNOME takes up to 4 s to notice its folder, and a file settles for 2
    write(`## Todo\n\n## Doing\n- [/] Fix login @working(Claude ${stamp})\n${id(1)}\n## Done\n${old}`);
    for (let i = 0; i < 60 && c.perch.held !== 'watch'; i++)
        await wait(100);
    check(c.perch.held === 'watch', `an agent takes a card (${c.perch.held})`);
    await shot('cat-11-working');
    await wait(4500);
    check(c.perch.held !== 'watch', 'only briefly');
    write(`## Todo\n\n## Doing\n\n## Done\n${old}- [x] Fix login\n${id(1)}`);
    for (let i = 0; i < 12 && !c.perch.move; i++)
        await wait(250);
    check(T._mind.history[0]?.text === 'Everything on cat-test is done' && !!c.perch.move, `the last card: a happy roll (${c.perch.move}, ${T._mind.history[0]?.text})`);
    await wait(3000);

    // due in a moment
    const minute = GLib.DateTime.new_now_local().format('%Y-%m-%d} @@{%H:%M');
    write(`## Todo\n- [ ] Call Ana @{${minute}}\n${id(2)}\n## Done\n${old}`);
    await wait(2800);
    check(!c.available && !!T._trip, 'a card falls due: it left the bar');
    await wait(1800);
    const [x, y] = T._trip.note.get_transformed_position(), w = T._trip.note.width, m = Main.layoutManager.primaryMonitor;
    check(Math.abs(x + w / 2 - m.width / 2) < 4 && y < m.height / 4, `it is under the island (${Math.round(x)}, ${Math.round(y)})`);
    await shot('cat-12-due');
    await wait(10000);
    check(!T._trip && c.available, 'said its piece and went home');
    write(`## Todo\n- [ ] Call Ana @{${minute}}\n${id(2)}- [ ] New one\n${id(3)}\n## Done\n${old}`);
    await wait(2500);
    check(!T._trip, 'told once, not twice');

    // a card opens its own board; a link in the folder is not followed
    const {dashboard} = Main.extensionManager.lookup('deskwidgets@local').stateObj;
    const secret = `${GLib.get_tmp_dir()}/goo-secret-${GLib.random_int()}.md`;
    GLib.file_set_contents(secret, `## Todo\n- [ ] Secret\n${id(5)}`);
    Gio.File.new_for_path(`${root}/boards/linked.md`).make_symbolic_link(secret, null);
    await wait(2500);
    GLib.file_set_contents(secret, `## Todo\n## Done\n- [x] Secret\n${id(5)}- [x] B\n${id(6)}- [x] C\n${id(7)}`);
    GLib.unlink(`${root}/boards/linked.md`);
    Gio.File.new_for_path(`${root}/boards/linked.md`).make_symbolic_link(secret, null);
    await wait(2500);
    check(!/linked|Secret/.test(JSON.stringify(T._mind.history)), 'a link among the boards is not read');
    GLib.unlink(`${root}/boards/linked.md`);
    GLib.unlink(secret);
    T._go({board: 'cat-test'});
    await wait(1500);
    check(dashboard.active?.board?.name === 'cat-test', `its own board opened (${dashboard.active?.board?.name})`);
    dashboard.close();
    await wait(1000);

    // a shared and a recorded screen, by the same door real programs use
    T._settings.set_boolean('in-pictures', false);
    const bus = Gio.DBus.session, name = 'org.gnome.Mutter.RemoteDesktop';
    const call = (path, face, method, args) => new Promise((done, fail) => bus.call(name, path, face, method, args, null, 0, 5000, null, (_, r) => {
        try {
            done(bus.call_finish(r).recursiveUnpack());
        } catch (e) {
            fail(e);
        }
    }));
    const [path] = await call('/org/gnome/Mutter/RemoteDesktop', name, 'CreateSession', null);
    await call(path, `${name}.Session`, 'Start', null);
    await wait(700);
    check(!c.hit.mapped, 'not on a shared screen');
    T._settings.set_boolean('in-pictures', true);
    await wait(900);
    check(c.hit.mapped, 'allowed in pictures meanwhile: there at once');
    // it is seen there now, so no card may be read off it
    const words = actor => (actor.text ?? '') + actor.get_children().map(words).join(' ');
    check(dashboard.hidden, 'the dashboard hides its cards');
    T._open(c.hit, true);
    await wait(400);
    const listed = words(T.menu.actor);
    check(listed.includes('Hidden on a shared screen') && !/Fix login|Call Ana/.test(listed), 'its menu names no card');
    T.menu.close();
    T._bring({text: 'Due: Call Ana', open: {board: 'cat-test'}});
    for (let i = 0; i < 40 && !T._trip; i++)
        await wait(100);
    const said = T._trip ? words(T._trip.note) : 'nothing';
    check(said.includes('A card is due') && !said.includes('Ana'), `nor does its note (${said})`);
    T._trip?.destroy();
    await wait(1500);
    T._settings.set_boolean('in-pictures', false);
    await wait(300);
    check(!c.hit.mapped, 'and gone at once');
    await call(path, `${name}.Session`, 'Stop', null);
    await wait(1200);
    check(c.hit.mapped, 'back when that ends');
    // the test desktop has no PipeWire to record with: GNOME's own flag for it
    const ui = Main.screenshotUI;
    ui._screencastInProgress = true;
    ui.notify('screencast-in-progress');
    await wait(300);
    check(!c.hit.mapped, 'not in a recording');
    ui._screencastInProgress = false;
    ui.notify('screencast-in-progress');
    await wait(900);
    check(c.hit.mapped, 'back when that ends');
}

// What the last review found: things that are only seen at the wrong moment.
export async function catedge({note, wait}) {
    const {check} = await begin({note, wait}), T = globalThis.__goocatTest, {cat: c} = T;
    const shell = Main.extensionManager.lookup('goo-shell@local').stateObj.tools;
    const until = async (ok, tries = 60) => {
        for (let i = 0; i < tries && !ok(); i++)
            await wait(150);
        return ok();
    };
    const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
    // on X11 everything the shell tracks for input takes the clicks of the windows under it
    const x11 = parseInt(PACKAGE_VERSION) < 50;
    const ours = () => Main.layoutManager._trackedActors.filter(({actor, affectsInputRegion}) => affectsInputRegion && actor.mapped &&
        [c.actor, c.hit, T._trip?.actor, T._trip?.note].includes(actor)).map(({actor}) => actor.get_transformed_size());
    check(!x11 || ours().length && ours().every(([w, h]) => w < 60 * scale && h < 60 * scale), `it takes clicks only where it is (${JSON.stringify(ours())})`);

    // away while a card falls due
    T._set('away', 'Nobody here');
    T.tell('due', {text: 'Due now: Call Ana'});
    await wait(800);
    check(!T._trip, 'nobody here: it waits');
    T._set('away', null);
    check(await until(() => T._trip), 'back: it brings the card');
    check(!x11 || ours().every(([w]) => w < 700 * scale) && ours().length === 1, `up there only the note takes clicks (${JSON.stringify(ours())})`);
    T.tell('due', {text: 'Due now: second'});
    await until(() => T._trip?.note.opacity === 255);
    T._trip?.end();
    check(await until(() => T._trip && T._trip.note.child.text.includes('second'), 80), 'and one that came meanwhile, after it');
    T._trip?.end();
    await until(() => c.available);

    // no room
    const measure = c._home.measure;
    c._home.measure = function () {
        const bar = measure.call(this);
        return bar && {...bar, taken: [[bar.from, bar.to]]};
    };
    c.sync();
    await wait(2000);
    check(!c.available && !c.hit.mapped, 'no room: gone, and nothing left there to click on');
    c._home.measure = measure;
    c.sync();
    check(await until(() => c.available && c.hit.mapped), 'room again: back');

    // called back out of the tour
    shell.tour.open();
    check(await until(() => shell.tour._figure), 'it stands on the tour');
    T._set('offline', 'No connection');
    await wait(1200);
    check(!shell.tour._figure, 'something matters more');
    T._set('offline', null);
    shell.tour.close();
    check(await until(() => c.available), 'and it is home after that');

    // you chose to choose for yourself; switching an add-on starts later ones again
    const {_settings: S} = shell;
    S.set_boolean('first-run', true);
    shell.welcome.open();
    shell.welcome._finish(() => {}, false);
    check(S.get_boolean('tour-due'), 'the tour is kept for later');
    Main.extensionManager.disableExtension('barstyles@local');
    await wait(11000);
    const now = Main.extensionManager.lookup('goo-shell@local').stateObj.tools;
    check(now !== shell && !now.tour._actor, 'not over the settings');
    Main.extensionManager.enableExtension('barstyles@local');
}

export async function catnap({note, wait, shot}) {
    const {check} = await begin({note, wait}), board = Main.extensionManager.lookup('deskwidgets@local').stateObj.dashboard, {root} = board;
    GLib.mkdir_with_parents(`${root}/boards`, 0o700);
    const write = text => GLib.file_set_contents(`${root}/boards/cat-test.md`, `---\nkanban-plugin: board\n---\n\n${text}`);
    GLib.file_set_contents(`${root}/boards/.last`, 'cat-test\n');
    write('## Todo\n\n## Doing\n\n## Done\n');
    board.open();
    await wait(2500);
    const all = a => [a, ...a.get_children().flatMap(all)];
    const naps = () => all(global.stage).filter(a => a instanceof St.DrawingArea && a.mapped && a.get_parent().has_style_class_name?.('db-lane')).length;
    check(naps() === 1, `an empty board: it naps there (${naps()})`);
    await shot('cat-13-nap');
    write('## Todo\n- [ ] One thing\n\n## Doing\n\n## Done\n');
    await wait(2500);
    check(naps() === 0, 'gone as soon as there is something to do');
    board.close();
}
