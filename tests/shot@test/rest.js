// SPDX-License-Identifier: GPL-3.0-or-later
// Photographs of the parts Venom has no way of its own for yet: menus, a dialog, the sliders, the volume popup, the lock screen.
import System from 'system';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';
import * as Dialog from 'resource:///org/gnome/shell/ui/dialog.js';

const rect = a => [...a.get_transformed_position(), ...a.get_transformed_size()].map(Math.round);
function* all(actor) {
    yield actor;
    for (const child of actor.get_children())
        yield* all(child);
}

async function photos({wait, note, shot}) {
    try {
        GLib.spawn_async(null, [GLib.get_home_dir() + '/.local/bin/isled'], null, GLib.SpawnFlags.DEFAULT, null);
    } catch {}
    await wait(7000);
    await shot('p-desk');
    const panels = [Main.panel, ...(global.zorinTaskbar?.panels ?? []).map(p => p?.panel)];
    const menus = [];
    for (const [i, panel] of panels.entries()) {
        for (const [name, button] of Object.entries(panel?.statusArea ?? {})) {
            const menu = button?._menu?._boxPointer ? button._menu : button?.menu;
            note(`area ${i} ${name} mapped=${button?.mapped} menu=${menu?.constructor.name} items=${menu?.numMenuItems ?? '-'} at ${button?.mapped ? rect(button) : '-'}`);
            if (button?.mapped && menu?.box && !(name in menus))
                menus.push([`${i}-${name}`, menu]);
        }
    }
    for (const [name, menu] of menus) {
        try {
            menu.open(true);
            await wait(2500);
            if (menu.isOpen) {
                note(`menu ${name} box ${rect(menu.box)} from ${rect(menu.sourceActor)}`);
                await shot(`p-menu-${name.replace(/[^\w-]/g, '_').slice(0, 40)}`);
            }
            menu.close(false);
            await wait(900);
        } catch (e) {
            note(`menu ${name} ? ${e.message}`);
        }
    }
    const d = new ModalDialog.ModalDialog({styleClass: 'end-session-dialog'});
    d.contentLayout.add_child(new Dialog.MessageDialogContent({title: 'Power Off', description: 'The system will power off automatically in 60 seconds.'}));
    d.addButton({label: 'Cancel', action: () => d.close(), key: Clutter.KEY_Escape});
    d.addButton({label: 'Restart', action: () => {}});
    d.addButton({label: 'Power Off', action: () => {}, default: true});
    d.open();
    await wait(3000);
    note(`dialog ${rect(d.dialogLayout._dialog)}`);
    await shot('p-dialog');
    d.close();
    await wait(1500);
    Main.osdWindowManager.showAll?.(null, 'Volume', 0.6, 1);
    try {
        const {default: Gio} = await import('gi://Gio');
        const icon = Gio.Icon.new_for_string('audio-volume-high-symbolic');
        if (Main.osdWindowManager.showAll)
            Main.osdWindowManager.showAll(icon, null, 0.6, 1);
        else
            Main.osdWindowManager.show(-1, icon, null, 0.6, 1);
    } catch (e) {
        note(`osd ? ${e.message}`);
    }
    await wait(900);
    await shot('p-osd');
    await wait(3000);
    const home = globalThis.__isleHomeTest;
    for (let i = 0; i < 10 && !home?.openHome(); i++)
        await wait(800);
    await wait(3500);
    const island = Main.layoutManager.uiGroup.get_children().find(a => a.name === 'isleIsland');
    note(`island ${rect(island)}`);
    for (const a of all(island)) {
        if (a.has_style_class_name?.('ih-slider') || a.has_style_class_name?.('isle-slider'))
            note(`slider ${a.accessible_name} ${rect(a)} mapped=${a.mapped} value=${a.value}`);
    }
    await shot('p-home');
    for (const state of [Clutter.KeyState.PRESSED, Clutter.KeyState.RELEASED])
        globalThis._shotTestDevices[0].notify_keyval(GLib.get_monotonic_time(), Clutter.KEY_Escape, state);
    await wait(1500);
    if (Main.screenShield._shortLightbox)
        Main.screenShield._shortLightbox.lightOn = () => {};
    Main.screenShield.lock(false);
    await wait(7000);
    const dress = Main.extensionManager.lookup('lockrice@local').stateObj;
    note(`lock body ${dress._lastBody?.map(Math.round)} notch ${dress._scene.notchRect().map(Math.round)}`);
    await shot('p-lock');
    dress._scene.canvas.hide();
    await wait(400);
    await shot('p-lock-bare');
    dress._scene.canvas.show();
    Main.screenShield.showDialog();
    await wait(3000);
    Main.screenShield._dialog._showPrompt();
    await wait(3000);
    note(`password body ${dress._lastBody?.map(Math.round)} notch ${dress._scene.notchRect().map(Math.round)}`);
    await shot('p-password');
    Main.screenShield.deactivate(false);
    for (const t of [300, 900, 900]) {
        await wait(t);
        await shot(`p-greet-${t}-${Date.now() % 100000}`);
    }
    await wait(5000);
}

// ---- Venom's menus and dialogs
const parasite = () => globalThis.__parasiteTest, part = name => parasite()._parts.find(p => p.name === name);
const menus = () => {
    // elsewhere than on Zorin its place is taken by the one that is everywhere
    const grid = Main.panel.statusArea['barstyles@local'].menu, zorin = global.zorinTaskbar?.panels[0].panel.statusArea['zorin-menu'];
    return {zorin: zorin ? zorin._menu?._boxPointer ? zorin._menu : zorin.menu : grid, grid,
        quick: Main.panel.statusArea.quickSettings.menu};
};
function question() {
    const d = new ModalDialog.ModalDialog({styleClass: 'end-session-dialog', destroyOnClose: true});
    d.contentLayout.add_child(new Dialog.MessageDialogContent({title: 'Power Off', description: 'The system will power off automatically in 60 seconds.'}));
    d.addButton({label: 'Cancel', action: () => d.close(), key: Clutter.KEY_Escape});
    d.addButton({label: 'Power Off', action: () => (d.answered = true), default: true});
    return d;
}
async function start({wait, note}, style = 'venom') {
    try {
        GLib.spawn_async(null, [GLib.get_home_dir() + '/.local/bin/isled'], null, GLib.SpawnFlags.DEFAULT, null);
    } catch {}
    await wait(7000);
    parasite()._settings.set_string('style', style);
    await wait(1500);
    return (ok, name) => note(`${ok ? 'PASS' : 'FAIL'} ${name}`);
}
const key = async (wait, code) => {
    for (const state of [Clutter.KeyState.PRESSED, Clutter.KeyState.RELEASED])
        globalThis._shotTestDevices[0].notify_keyval(GLib.get_monotonic_time(), code, state);
    await wait(30);
};

async function hold({wait, shot}, name, goo, open, close) {
    goo().manual(true);
    open();
    await wait(700);
    for (const t of [0.12, 0.25, 0.4, 0.55, 0.75]) {
        goo().freeze(t);
        await wait(80);
        await shot(`${name}-open-${t}`);
    }
    goo().manual(false);
    goo().unfreeze();
    await wait(1500);
    await shot(`${name}-open`);
    goo().manual(true);
    close();
    await wait(500);
    for (const t of [0.2, 0.5]) {
        goo().freeze(t);
        await wait(80);
        await shot(`${name}-shut-${t}`);
    }
    goo().manual(false);
    goo().unfreeze();
    await wait(1200);
}

/** Held at points on the way, in both directions. */
const look = name => async test => {
    const check = await start(test), menu = menus()[name], d = menu ? null : question();
    check(!!part('spills') && !!part('lines'), 'the parts are there');
    await hold(test, name, () => part(menu ? 'spills' : 'lines'), () => (menu ?? d).open(true), () => (menu ?? d).close(true));
    await test.shot('after');
};

/** Every way there and back, midway, one after another, and that nothing is left. */
async function checks(test) {
    const {wait} = test, say = await start(test);
    const seen = () => Main.layoutManager.uiGroup.get_children().filter(each => each.visible && each.name !== 'gooVenomBar').length;
    const rest = seen();
    const clean = async (name, open = 0) => {
        const count = () => ['spills', 'lines', 'github', 'menus', 'dialogs'].map(p => part(p)?.shownCount ?? 0);
        // a busy computer takes its time
        for (let i = 0; i < 60 && (i < 8 || count().some(n => n) || seen() - rest !== open); i++)
            await wait(100);
        const left = count();
        say(left.every(n => n === 0) && seen() - rest === open, `${name}: nothing left (${left}, ${seen() - rest} more)`);
    };
    return {say, clean};
}

async function check(test) {
    const {wait, note} = test, {say, clean} = await checks(test);
    for (const [name, menu] of Object.entries(menus())) {
        const {box} = menu, style = box.get_style(), edge = menu._boxPointer._border.opacity, own = Object.getPrototypeOf(menu).close;
        const back = () => box.get_style() === style && menu._boxPointer._border.opacity === edge && menu.close === own && !box.get_effects().length;
        menu.open(true);
        await wait(60);
        say(part('spills').shownCount === 1, `${name}: goo on the first opening`);
        await clean(`${name} open`, 1);
        say(menu.isOpen && box.mapped && box.opacity === 255 && !box.get_effects().length, `${name}: open, whole, no effect`);
        menu.close(true);
        await wait(40);
        say(part('spills').shownCount === 1, `${name}: goo on the way back`);
        await clean(`${name} shut`);
        say(back(), `${name}: as it was`);
        menu.open(true);
        await wait(120);
        menu.close(true);
        await wait(90);
        menu.open(true);
        await wait(90);
        menu.close(true);
        await clean(`${name} turned round`);
        say(back() && !menu.isOpen, `${name}: as it was after that`);
        // its contents change size while it opens
        menu.open(true);
        await wait(100);
        box.set_height(box.height * 0.8);
        await wait(200);
        box.set_height(-1);
        await wait(900);
        menu.close(true);
        await clean(`${name} resized`);
    }
    const {zorin, grid, quick} = menus();
    for (let i = 0; i < 4; i++) {
        for (const menu of [grid, quick, zorin]) {
            menu.open(true);
            await wait(70);
            menu.close(true);
        }
    }
    await clean('quickly from one to the next');
    note('done');
}

const until = async (wait, test) => {
    for (let i = 0; i < 60 && !test(); i++)
        await wait(50);
    return test();
};

/** Dialogs: the keys count at once; closed at any moment; one that is kept for the next time. */
async function dialogs(test) {
    const {wait, note} = test, {say, clean} = await checks(test);
    // a dialog: keys count from the first moment
    let d = question();
    d.open();
    await wait(50);
    say(part('lines').shownCount === 1, 'dialog: goo');
    await key(wait, Clutter.KEY_Return);
    await wait(60);
    say(d.answered === true && part('lines').shownCount === 1, `dialog: Enter answers while the goo still runs (${d.answered}, ${part('lines').shownCount})`);
    await wait(1200);
    await key(wait, Clutter.KEY_Escape);
    say(part('lines').shownCount === 1, 'dialog: goo on the way back');
    await clean('dialog shut');
    for (const pause of [0, 40, 200]) {
        d = question();
        d.open();
        await wait(pause);
        d.close();
        await clean(`dialog shut after ${pause}`);
    }
    Main.openRunDialog();
    await wait(1200);
    await key(wait, Clutter.KEY_a);
    const {_dialog} = Main.runDialog?.dialogLayout ?? {}, entry = Main.runDialog?._entryText;
    await until(wait, () => !_dialog.get_effects().length);
    say(entry?.text === 'a' && _dialog.opacity === 255 && !_dialog.get_effects().length, `Alt+F2 takes keys (${entry?.text})`);
    await key(wait, Clutter.KEY_Escape);
    await clean('Alt+F2 shut');
    Main.openRunDialog();
    await wait(900);
    say(_dialog.mapped, 'Alt+F2 a second time');
    await key(wait, Clutter.KEY_Escape);
    await clean('Alt+F2 shut again');
    note('done');
}

/** Settings changed while something is open or on its way. */
async function midway(test) {
    const {wait, note} = test, {say, clean} = await checks(test), {zorin} = menus();
    const settings = parasite()._settings;
    zorin.open(true);
    await wait(120);
    settings.set_string('style', 'lite');
    await wait(1000);
    say(zorin.isOpen && zorin.box.opacity === 255 && !zorin.box.get_effects().length, 'to Lite midway: the menu is whole');
    zorin.close(true);
    await clean('shut in Lite');
    zorin.open(true);
    await wait(800);
    say(part('menus').shownCount === 1, 'Lite has its own goo');
    settings.set_string('style', 'venom');
    await wait(200);
    zorin.close(true);
    await wait(700);
    await clean('to Venom while open');
    settings.set_string('speed', 'light');
    zorin.open(true);
    await wait(100);
    say(!part('spills').shownCount, 'speed Light: as in Lite');
    zorin.close(true);
    settings.set_string('speed', 'normal');
    await clean('speed Light');
    const d = question();
    d.open();
    await wait(100);
    settings.set_boolean('dialogs', false);
    await wait(500);
    say(d.dialogLayout._dialog.opacity === 255 && !d.dialogLayout._dialog.get_effects().length, 'switched off midway: the dialog is whole');
    d.close();
    settings.set_boolean('dialogs', true);
    await clean('switched off midway');
    note('done');
}

const dress = () => Main.extensionManager.lookup('lockrice@local').stateObj;
/** The lock screen held on its way, then the password, wrong and right, and that nothing of it stays. */
const locked = (style, part = 'in') => async test => {
    const {wait, shot, note} = test, say = await start(test, style), venom = style === 'venom';
    if (Main.screenShield._shortLightbox)
        Main.screenShield._shortLightbox.lightOn = () => {};
    Main.screenShield.lock(false);
    for (let i = 0; i < 80 && !dress()._scene?.bodyRect; i++)
        await wait(100);
    const scene = dress()._scene, {hurry} = scene;
    say(!!scene._web === venom && !scene._lite, `${style}: its own shape`);
    if (venom && part === 'in') {
        await wait(1500);
        scene.hurry = 0;
        for (const t of [0.12, 0.28, 0.45, 0.65, 0.85]) {
            scene._web.put(false);
            scene._web.open();
            for (let at = 0; at < t * 1.15; at += 0.004)
                scene._web.step(0.004);
            await wait(250);
            await shot(`lock-${t}`);
        }
        scene.hurry = hurry;
    }
    await wait(3000);
    say(!venom || !scene._cuts.size && !scene._lite, 'at rest: no effect on the clock');
    await shot('lock-rest');
    if (venom) {
        let drawn = 0;
        const {queue_redraw: draw} = scene._goo;
        scene._goo.queue_redraw = () => (drawn++, draw.call(scene._goo));
        await wait(1000);
        delete scene._goo.queue_redraw;
        say(drawn < 3, `at rest it is not drawn again (${drawn} times in a second)`);
    }
    const dialog = Main.screenShield._dialog;
    Main.screenShield.showDialog();
    dialog._showPrompt();
    await wait(250);
    await shot('password-soon');
    await wait(2500);
    const entry = dialog._authPrompt?._entry;
    note(`password box ${entry?.mapped} ${dialog._promptBox.opacity} effects ${dialog._authPrompt?.get_effects().length} ${dialog._promptBox.get_effects().length}`);
    say(entry?.mapped && !dialog._authPrompt.get_effects().length && !dialog._promptBox.get_effects().length, 'the password box is there, and GNOME\'s own');
    await key(wait, Clutter.KEY_a);
    await key(wait, Clutter.KEY_b);
    say(entry?.clutter_text.text.length === 2, 'it takes keys');
    await shot('password');
    scene.recoil(1);
    await wait(800);
    say(!scene._lite && dress()._failed === false, 'a wrong password: it recoils');
    if (part === 'in') {
        note('done');
        return;
    }
    if (venom && part === 'wrong') {
        // whatever goes wrong while it draws: Lite's shape, and the box still there
        const {_web} = scene;
        scene._web = {...{}, get front() { throw new Error('a test'); }, step: () => true, open() {}, close() {}};
        await wait(600);
        say(scene._lite === true && entry.mapped && dress()._scene === scene, 'something went wrong: Lite takes over and the box stays');
        await shot('password-lite');
        scene._web = _web;
        note('done');
        return;
    }
    Main.screenShield.deactivate(false);
    await wait(200);
    const hello = dress()._greeting;
    say(!!hello && !!hello.scene._web === venom, 'the greeting');
    if (venom) {
        hello.scene.hurry = 0.12;
        await wait(500);
        await shot('unlock-1');
        await wait(500);
        await shot('unlock-2');
        hello.scene.hurry = hurry;
    }
    await wait(700);
    await shot('greeting');
    for (let i = 0; i < 80 && dress()._greeting; i++)
        await wait(100);
    say(!dress()._greeting && !Main.sessionMode.isLocked, 'unlocked, and the greeting is gone');
    // again and again
    for (let i = 0; i < 3; i++) {
        Main.screenShield.lock(false);
        await wait([1200, 300, 2500][i]);
        Main.screenShield.deactivate(false);
        await wait(700);
    }
    await wait(4500);
    for (let i = 0; i < 60 && dress()._greeting; i++)
        await wait(100);
    say(!dress()._failed && !dress()._greeting, `locked and unlocked three times more (${dress()._failed} ${!!dress()._greeting} ${Main.sessionMode.isLocked})`);
    const off = Main.extensionManager.getUuids().filter(u => Main.extensionManager.lookup(u).state === 3);
    say(!off.length, `no add-on in error ${off}`);
    note('done');
};

/** What hangs from the island: the gallery, the picker, quick capture, and a window that calls itself the launcher. */
const fallers = {
    async gallery({widgets: {gallery}}) {
        return {open: () => gallery.open(), close: () => gallery.close(), shut: () => !gallery.root, landed: () => !gallery.moving};
    },
    async picker({looks: {picker}}) {
        return {open: () => picker.open(), close: () => picker.close(), shut: () => !picker.overlay};
    },
    async pill({dashboard}, test) {
        return {open: () => dashboard.quick(false), close: () => key(test.wait, Clutter.KEY_Escape), shut: () => !dashboard.state().capture};
    },
    async launcher(_, {wait}) {
        const file = GLib.build_filenamev([GLib.get_tmp_dir(), `launcher-${GLib.random_int()}.js`]);
        GLib.file_set_contents(file, `imports.gi.versions.Gtk = '4.0';
            const {Gtk, GLib, Gdk} = imports.gi;
            GLib.set_prgname('vicinae');
            const app = new Gtk.Application({application_id: 'org.test.vicinae', flags: 32});
            app.connect('activate', () => {
                const css = new Gtk.CssProvider();
                css.load_from_data('window { background: #0b0b0d; color: white; border-radius: 24px; }', -1);
                Gtk.StyleContext.add_provider_for_display(Gdk.Display.get_default(), css, 800);
                new Gtk.ApplicationWindow({application: app, decorated: false, default_width: 770, default_height: 480,
                    child: new Gtk.Label({label: 'Search for anything'})}).present();
            });
            app.run([]);`);
        const find = () => global.get_window_actors().find(a => /vicinae/i.test(a.meta_window.get_wm_class() ?? ''));
        return {open: () => GLib.spawn_async(null, ['gjs', file], null, GLib.SpawnFlags.SEARCH_PATH, null), close: () => find()?.meta_window.delete(global.get_current_time()),
            shut: () => !find(), found: async () => {
                for (let i = 0; i < 100 && !find(); i++)
                    await wait(20);
                return !!find();
            }};
    },
};
const fall = name => async test => {
    const {wait, shot, note} = test, say = await start(test), goo = () => part('falls');
    Main.overview.hide();
    await wait(800);
    const one = await fallers[name](globalThis.__deskwidgetsTest, test);
    const kids = () => Main.layoutManager.uiGroup.get_children().filter(each => each.visible), first = kids(), rest = first.length, seen = () => kids().length;
    const more = () => kids().filter(each => !first.includes(each)).map(each => `${each.name} ${each.style_class} ${each.constructor.name}`);
    const quiet = async () => until(wait, () => !goo().shownCount && !goo()._states.size && one.shut());
    // quick there and back, first
    for (const pause of [0, 60, 200]) {
        one.open();
        await one.found?.();
        await wait(pause);
        one.close();
        say(await quiet() && !more().length, `${name}: shut after ${pause}, nothing left (${goo().shownCount} ${goo()._states.size} ${one.shut()} ${seen() - rest} ${more()})`);
    }
    goo().manual(true);
    one.open();
    await one.found?.();
    await wait(500);
    say(goo().shownCount === 1, `${name}: goo`);
    for (const t of [0.15, 0.35, 0.6]) {
        goo().freeze(t);
        await wait(80);
        await shot(`open-${t}`);
    }
    goo().manual(false);
    goo().unfreeze();
    await until(wait, () => !goo().shownCount);
    await wait(700);
    say(!goo().shownCount && (one.landed?.() ?? true), `${name}: open and still`);
    await shot('open');
    goo().manual(true);
    one.close();
    await wait(200);
    for (const t of [0.15, 0.5]) {
        goo().freeze(t);
        await wait(80);
        await shot(`shut-${t}`);
    }
    goo().manual(false);
    goo().unfreeze();
    say(await quiet() && !more().length, `${name}: gone (${seen() - rest})`);
    parasite()._settings.set_string('style', 'lite');
    await wait(300);
    one.open();
    await one.found?.();
    await wait(1500);
    await shot('lite');
    one.close();
    await wait(1500);
    say(one.shut(), `${name}: Lite as ever`);
    note('done');
};

/** The island's small reactions, and a new wallpaper on its way. */
async function wet(test) {
    const {wait, shot, note} = test, say = await start(test), part_ = part('reactions');
    Main.overview.hide();
    await wait(1500);
    const {looks} = globalThis.__deskwidgetsTest, {default: Gio} = await import('gi://Gio');
    say(!!part_, 'the reactions are there');
    const {hangingIsland} = await import(`file://${Main.extensionManager.lookup('parasite@local').path}/limb.js`);
    const {Limbs} = await import(`file://${Main.extensionManager.lookup('parasite@local').path}/limb.js`);
    const island = hangingIsland(), [x, y, w, h] = rect(island), s = 2, limbs = new Limbs(island), foot = y + h - 2, mid = x + w / 2;
    const root = [mid - 60 * s, foot, mid + 60 * s, foot], area = [mid - 400, foot - 20, mid + 400, foot + 500];
    limbs.draw(area, root, s, {swell: [mid, 50 * s, 26 * s, 0]});
    await wait(200);
    await shot('swell');
    limbs.draw(area, root, s, {tip0: [mid - 120, foot + 180, 13], tip1: [mid + 10, foot + 200, 18], tip2: [mid + 130, foot + 180, 13], tone: [1, 1, 1, 1]});
    await wait(200);
    await shot('reach');
    limbs.draw(area, root, s, {body: [mid - 200, foot + 120, mid + 200, foot + 330], look: [40, 40, 28, 0.6]});
    await wait(200);
    await shot('body');
    limbs.destroy();
    const home = GLib.get_home_dir(), picture = `${home}/Pictures/lockscreen-cat.png`;
    note(`picture ${Gio.File.new_for_path(picture).query_exists(null)}`);
    let swapped = false, done = false;
    looks.wave.run(picture, () => (swapped = true), () => (done = true));
    const tide = part('tide');
    tide.manual(true);
    say(await until(wait, () => tide._states.size > 0), 'the goo brings it');
    for (const t of [0.12, 0.25, 0.4, 0.6, 0.8]) {
        tide.freeze(t);
        await wait(120);
        await shot(`tide-${t}`);
    }
    tide.manual(false);
    tide.unfreeze();
    for (let i = 0; i < 60 && !done; i++)
        await wait(100);
    say(swapped && done && !tide._states.size, 'the new wallpaper has arrived');
    // called off midway, and in Lite
    looks.wave.run(picture, () => {}, () => {});
    await until(wait, () => tide._states.size === 1);
    looks.wave.stop();
    say(!tide._states.size, 'called off: nothing left');
    parasite()._settings.set_string('style', 'lite');
    await wait(300);
    done = false;
    looks.wave.run(picture, () => {}, () => (done = true));
    await wait(700);
    await shot('tide-lite');
    for (let i = 0; i < 60 && !done; i++)
        await wait(100);
    say(done, 'Lite: its own wave');
    note('done');
}

/** What each costs, Lite and Venom, at 60 frames a second as on a screen. Run it alone. */
async function cost(test) {
    const {wait, note} = test;
    await start(test, 'lite');
    const {gpuTime, pace} = await import('./cost.js'), {widgets: {gallery}, looks} = globalThis.__deskwidgetsTest, {zorin, quick} = menus();
    const picture = `${GLib.get_home_dir()}/Pictures/lockscreen-cat.png`;
    Main.overview.hide();
    await wait(1000);
    pace();
    const measure = async (name, ms, act) => {
        const times = [], gpu = gpuTime();
        let last = 0;
        const id = global.stage.connect('after-paint', () => {
            const at = GLib.get_monotonic_time();
            if (last)
                times.push((at - last) / 1000);
            last = at;
        });
        act();
        await wait(ms);
        global.stage.disconnect(id);
        const graphics = (gpuTime() - gpu) / 1e6 / Math.max(1, times.length);
        times.sort((x, y) => x - y);
        note(`COST ${name}: ${times.length} frames, middle ${times[times.length >> 1]?.toFixed(1)}, 95% ${times[Math.floor(times.length * 0.95)]?.toFixed(1)}, graphics ${graphics.toFixed(1)} ms`);
        await wait(900);
    };
    for (const style of ['lite', 'venom']) {
        parasite()._settings.set_string('style', style);
        await wait(1500);
        for (let i = 0; i < 2; i++) {
            await measure(`${style} zorin`, 350, () => zorin.open(true));
            zorin.close(true);
            await wait(700);
            await measure(`${style} quick`, 350, () => quick.open(true));
            quick.close(true);
            await wait(700);
            await measure(`${style} gallery`, 400, () => gallery.open());
            if (!gallery.root)
                note(`FAIL the gallery did not open (${gallery.closing} ${Main.modalCount} ${Main.actionMode})`);
            gallery.close();
            await wait(900);
            const d = question();
            await measure(`${style} dialog`, 500, () => d.open());
            d.close();
            await wait(900);
            await measure(`${style} wallpaper`, 1100, () => looks.wave.run(picture, () => {}, () => {}));
            await wait(2500);
        }
    }
    note('done');
}

// Each frame of a film, a sixtieth of a second apart whatever a picture takes.
const film = (...scenes) => async test => {
    const {wait, shot, note} = test, {widgets: {gallery}, looks} = globalThis.__deskwidgetsTest;
    await start(test);
    Main.overview.hide();
    await wait(800);
    const goo = parasite(), {zorin, quick} = menus();
    const roll = async (name, n, step = () => goo.advance(1.4 / 60)) => {
        for (let i = 0; i < n; i++) {
            await shot(`${name}-${String(i).padStart(3, '0')}`);
            step();
            if (i % 10 === 9)           // a film takes minutes: the desktop must not think it was left alone
                await key(wait, Clutter.KEY_Shift_L);
        }
    };
    const both = async (name, open, close, up, down) => {
        goo.manual(true);
        open();
        await wait(450);
        await roll(`${name}-1`, up);
        close();
        await wait(20);
        await roll(`${name}-2`, down);
        goo.manual(false);
        await wait(1200);
    };
    const d = question(), all = {
        zorin: () => both('zorin', () => zorin.open(true), () => zorin.close(true), 32, 20),
        quick: () => both('quick', () => quick.open(true), () => quick.close(true), 32, 20),
        gallery: () => both('gallery', () => gallery.open(), () => gallery.close(), 34, 22),
        power: () => both('power', () => d.open(), () => d.close(), 50, 28),
        wall: async () => {
            goo.manual(true);
            looks.wave.run(`${GLib.get_home_dir()}/Pictures/lockscreen-cat.png`, () => {}, () => {});
            await until(wait, () => part('tide')._states.size);
            await wait(200);
            await roll('wall-1', 80);
            goo.manual(false);
        },
        lock: async () => {
            if (Main.screenShield._shortLightbox)
                Main.screenShield._shortLightbox.lightOn = () => {};
            Main.screenShield.lock(false);
            await until(wait, () => dress()._scene?.bodyRect);
            const scene = dress()._scene;
            await wait(1500);
            scene.hurry = 0;
            scene._web.put(false);
            scene._web.open();
            await wait(300);
            await roll('lock-1', 74, () => scene._web.step(1 / 60));
        },
    };
    for (const name of scenes)
        await all[name]();
    note('done');
};

/** A wallpaper really chosen: once the goo has covered the old one, that is not seen again. */
const newwall = style => async test => {
    const {wait, shot, note} = test, say = await start(test, style), {looks} = globalThis.__deskwidgetsTest;
    Main.overview.hide();
    await wait(800);
    let swapped = false;
    const {wave} = looks, run = wave.run.bind(wave);
    wave.run = (path, swap, done) => run(path, () => (swap(), swapped = true), done);
    await shot('before');
    looks.apply(`${GLib.get_home_dir()}/Pictures/lockscreen-cat.png`);
    say(await until(wait, () => swapped), 'the goo covers the screen, then the wallpaper is set');
    for (let i = 0; i < 8; i++) {
        await shot(`after-${i}`);
        note(`after ${i}: ${wave._actors.length} pictures of ours left`);
    }
    await wait(1500);
    await shot('end');
    note('done');
};

/** Opened again and again: memory must level off. */
const again = style => async test => {
    const {wait, note} = test, say = await start(test, style), {widgets: {gallery}, looks} = globalThis.__deskwidgetsTest, {zorin} = menus();
    const {gpuMemory} = await import('./cost.js'), picture = `${GLib.get_home_dir()}/Pictures/lockscreen-cat.png`, chip = [];
    Main.overview.hide();
    const mb = async () => {
        for (let i = 0; i < 3; i++) {
            System.gc();
            await wait(250);
        }
        const [, raw] = GLib.file_get_contents('/proc/self/status');
        return Number(/VmRSS:\s+(\d+)/.exec(new TextDecoder().decode(raw))[1]) / 1024;
    };
    let d;
    const rounds = async n => {
        for (let i = 0; i < n; i++) {
            for (const [open, close] of [[() => zorin.open(true), () => zorin.close(true)], [() => gallery.open(), () => gallery.close()], [() => (d = question()).open(), () => d.close()]]) {
                open();
                await wait(650);
                close();
                await wait(550);
            }
            await key(wait, Clutter.KEY_Shift_L);
            looks.wave.run(picture, () => {}, () => {});
            await wait(3600);
        }
    };
    await rounds(3);
    const seen = [await mb()];
    for (let i = 0; i < 4; i++) {
        await rounds(5);
        seen.push(await mb());
        chip.push(gpuMemory());
        note(`CHIP ${JSON.stringify(chip.at(-1))}`);
        note(`MEMORY ${seen.map(Math.round).join(' ')} MB`);
    }
    say(seen.at(-1) - seen.at(-4) < 5, `levels off (${(seen.at(-1) - seen.at(-4)).toFixed(1)} MB over the last 15 rounds)`);
    note('done');
};

/** The first moments after locking, as they really come, slowed down. */
async function locking(test) {
    const {wait, shot} = test;
    await start(test);
    if (Main.screenShield._shortLightbox)
        Main.screenShield._shortLightbox.lightOn = () => {};
    Main.screenShield.lock(false);
    for (let i = 0; i < 800 && !dress()._scene; i++)
        await wait(5);
    const {_scene: scene} = dress();
    scene.hurry = 0.12;
    for (let i = 0; i < 6; i++) {
        await shot(`real-${i}`);
        test.note(`${i}: ${scene._web.t.toFixed(2)} of ${scene._web.long.toFixed(2)} ${scene.bodyRect?.map(Math.round)}`);
        await wait(300);
    }
    test.note('done');
}

/** The sliders: dragged, let go, and nothing left on them. */
async function slider(test) {
    const {wait, shot, note} = test, say = await start(test), home = globalThis.__isleHomeTest;
    for (let i = 0; i < 10 && !home?.openHome(); i++)
        await wait(800);
    await wait(3000);
    const island = Main.layoutManager.uiGroup.get_children().find(a => a.name === 'isleIsland');
    const pills = [...all(island)].filter(a => a.has_style_class_name?.('ih-pill') && a.mapped);
    say(pills.length === 2, `two sliders (${pills.length})`);
    const [one] = pills, box = rect(one), effects = () => one.get_effects().length;
    // this desktop has no sound: the bar alone, moved as a hand does
    const to = async (from, till, steps) => {
        for (let i = 1; i <= steps; i++) {
            one.value = from + (till - from) * i / steps;
            await wait(16);
        }
    };
    one.value = 0.3;
    await wait(1500);
    say(await until(wait, () => !effects()), 'still: nothing on it');
    const region = name => shot(name);
    await to(0.3, 0.62, 18);
    say(effects() === 1, 'pushed: it leans');
    await region('slider-up');
    note(`slider ${box}`);
    await wait(1500);
    say(!effects() && Math.abs(one.value - 0.62) < 0.001, 'let go: still, at its value');
    await region('slider-rest');
    await to(0.62, 0.2, 16);
    await region('slider-down');
    await wait(1200);
    parasite()._settings.set_string('style', 'lite');
    await to(0.2, 0.7, 12);
    say(!effects(), 'Lite: as ever');
    parasite()._settings.set_string('style', 'venom');
    await to(0.7, 0.3, 6);
    await key(wait, Clutter.KEY_Escape);
    await wait(2000);
    say(!effects(), 'closed while it moves: nothing left');
    note('done');
}

export default {photos, lock: locked('venom'), unlock: locked('venom', 'out'), lockwrong: locked('venom', 'wrong'), litelock: locked('lite', 'out'), slider, wet, cost, film1: film('zorin'), film2: film('wall', 'lock'), film3: film('gallery'), film4: film('power'), gallery: fall('gallery'), picker: fall('picker'), pill: fall('pill'), launcher: fall('launcher'), dialogs, midway, again: again('venom'), againlite: again('lite'), newwall: newwall('venom'), newwalllite: newwall('lite'), locking, zorin: look('zorin'), grid: look('grid'), power: look('power'), check};
