// SPDX-License-Identifier: GPL-3.0-or-later
// The looks under strain. look-laps: 200 changes of look (CARD_BOARD=800: as many), wallpapers and modes changed in haste, no animations: nothing may pile up.
// look-locks: the screen locked in the middle of an opening window and pod, in each look (SHOT_FACES=smoke: only that one).
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import System from 'system';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {gpuMemory, memory} from './cost.js';
import {start} from './sacs.js';

const LOOKS = (GLib.getenv('SHOT_FACES') || 'original,stealth,smoke,terminal').split(',');
// Ubuntu's clean system has no calculator
const APP = ['org.gnome.Calculator.desktop', 'org.gnome.TextEditor.desktop'].find(id => Shell.AppSystem.get_default().lookup_app(id)), LAPS = Number(GLib.getenv('CARD_BOARD')) || 200;
const hook = () => globalThis.__deskwidgetsTest, parasite = () => globalThis.__parasiteTest;
const actors = (actor, all = new Map(), above = '') => {
    const name = `${actor.name || actor.get_style_class_name?.() || actor.constructor.name}`, id = `${above} > ${name}`;
    if (actor === Main.layoutManager.overviewGroup || name === 'dash-label' || name.includes('nm-network-item'))   // the networks around here come and go
        return all;
    all.set(id, (all.get(id) ?? 0) + 1);
    actor.get_children().forEach(child => actors(child, all, name));
    return all;
};
const goo = () => [...actors(global.stage).keys()].filter(id => /> gooVenom(Pod|Hand|Window|App|Panel)/.test(id));

async function common(test, style) {
    const it = await start(test, style), {wait} = test;
    const settled = async () => {
        await it.until(() => hook()?.widgets.ready && !hook().widgets.changing && !hook().widgets.building, 9000);
        await wait(700);
    };
    const wear = async skin => {
        hook().looks.setLook({skin});
        await wait(300);
        await settled();
    };
    const open = () => Shell.AppSystem.get_default().lookup_app(APP).open_new_window(-1);
    const mine = () => global.get_window_actors().map(a => a.meta_window).filter(w => w.get_window_type() === 0 && !/^Desk Pod/.test(w.get_title() ?? ''));
    const shut = async () => {
        mine().forEach(win => win.delete(global.get_current_time()));
        await it.until(() => !mine().length, 4000);
        await wait(900);
    };
    const {SHAPES, layout} = await import(Main.extensionManager.lookup('deskpods@local').dir.get_child('slim-shape.js').get_uri());
    const row = (skin, id) => {
        const strip = it.doc().filter(p => !p.at), shape = SHAPES[skin];
        return shape ? [12, layout(shape, it.pods().area().height / it.s, strip.length, 0).rows[strip.findIndex(p => p.id === id)].y] : it.lobe(id);
    };
    return {...it, settled, wear, open, mine, shut, row};
}

export async function laps(test) {
    const {note, wait, shot} = test, it = await common(test, 'venom'), {check} = it;
    const background = new Gio.Settings({schema_id: 'org.gnome.desktop.background'}), motion = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
    const left = async () => {
        await it.settled();
        for (let i = 0; i < 3; i++) {
            System.gc();
            await wait(500);
        }
        return {kinds: actors(global.stage), here: memory(), there: gpuMemory().total ?? 0};
    };
    const round = async (n, pause) => {
        for (let i = 0; i < n; i++) {
            hook().looks.setLook({skin: LOOKS[i % LOOKS.length]});
            await wait(pause);
            if (i % 20 === 19)
                await it.settled();
        }
        await it.wear(LOOKS[0]);
    };
    await round(LOOKS.length * 10, 250);
    const first = await left();
    const marks = [first];
    for (let i = 0; i < 4; i++) {
        await round(LAPS / 4, 250);
        marks.push(await left());
    }
    const last = marks.at(-1);
    const more = [...last.kinds].map(([id, n]) => [id, n - (first.kinds.get(id) ?? 0)]).filter(([, n]) => n > 0).map(each => each.join(' ')).join(', ');
    note(`info memory ${marks.map(({here}) => here)} MB, graphics ${marks.map(({there}) => there)} MB`);
    check(!more, `${LAPS} changes of look leave nothing on the stage ${more}`);
    // caches fill in the beginning, by some 20 MB; what leaks would go on
    const late = last.here - marks.at(-3).here;
    check(late <= Math.max(6, LAPS / 100), `and no memory: ${late} MB more in the second half`);

    // two wallpapers, each its own look, changed faster than anything is built
    const folder = Gio.File.new_for_path('/usr/share/backgrounds'), files = folder.enumerate_children('standard::name', 0, null), walls = [];
    for (let info; (info = files.next_file(null));) {
        if (/\.(jpe?g|png)$/i.test(info.get_name()))
            walls.push(folder.get_child(info.get_name()).get_uri());
    }
    const [A, B] = walls.sort(), hang = uri => ['picture-uri', 'picture-uri-dark'].forEach(key => background.set_string(key, uri));
    for (const [uri, skin] of [[A, 'terminal'], [B, 'smoke']]) {
        hang(uri);
        await wait(1500);
        await it.wear(skin);
    }
    for (let i = 0; i < 10; i++) {
        hang(i % 2 ? B : A);
        await wait(140);
    }
    await wait(1500);
    await it.settled();
    check(hook().looks.dress.now.skin === 'smoke' && !!hook().looks.dress.now.glass, 'ten hasty wallpapers end in the look of the last');
    await shot('laps-smoke');
    hang(A);
    await wait(1500);
    await it.settled();
    check(hook().looks.dress.now.skin === 'terminal' && !hook().looks.dress.now.glass, 'and the other has kept its own');
    await shot('laps-terminal');

    for (const skin of LOOKS) {
        await it.wear(skin);
        // the look, then the mode, in the middle of an opening
        it.open();
        await it.until(() => it.mine().length, 8000);
        await wait(90);
        hook().looks.setLook({skin: LOOKS[(LOOKS.indexOf(skin) + 1) % LOOKS.length]});
        await wait(1500);
        await it.settled();
        const [win] = it.mine();
        check(!goo().length && win.get_compositor_private().opacity === 255, `${skin}: another look midway, the window stands ${goo()}`);
        win.minimize();
        await wait(120);
        parasite()._settings.set_string('style', 'lite');
        await wait(1500);
        win.unminimize();
        await wait(120);
        parasite()._settings.set_string('style', 'venom');
        await wait(2000);
        const frame = win.get_compositor_private();
        check(!goo().length && frame.visible && frame.opacity === 255 && frame.scale_x === 1, `${skin}: the mode changed midway, the window stands ${goo()}`);
        await it.shut();
    }
    motion.set_boolean('enable-animations', false);
    for (const skin of LOOKS) {
        await it.wear(skin);
        let seen = 0;
        const id = global.stage.connect('after-paint', () => (seen += goo().length));
        it.open();
        await it.until(() => it.mine().length, 8000);
        await it.click(it.row(skin, 'papers'));
        await it.until(() => it.win('papers'));
        await wait(900);
        global.stage.disconnect(id);
        check(!!it.win('papers') && !seen, `${skin}: no animations, no goo, and all opens (${seen})`);
        await it.click(it.empty);
        await wait(600);
        await it.shut();
    }
    motion.set_boolean('enable-animations', true);
}

export async function locks(test) {
    const {wait, shot} = test, it = await common(test, 'venom'), {check} = it, manager = Main.extensionManager;
    const all = () => manager.getUuids().filter(uuid => uuid.endsWith('@local') && global.settings.get_strv('enabled-extensions').includes(uuid));
    for (const skin of LOOKS) {
        await it.wear(skin);
        await it.click(it.row(skin, 'papers'));
        it.open();
        await it.until(() => it.mine().length || it.states().length, 8000);
        await wait(100);
        Main.screenShield.lock(false);
        await wait(4500);
        check(!goo().length, `${skin}: no goo on the lock screen ${goo()}`);
        await shot(`locks-${skin}-locked`);
        Main.screenShield.deactivate(false);
        await it.until(() => hook()?.widgets.ready, 12000);
        await wait(5000);
        await it.settled();
        const off = all().filter(uuid => manager.lookup(uuid).state !== 1);
        check(!off.length, `${skin}: every add-on is back ${off}`);
        check(hook().looks.dress.now.skin === skin && it.pods().actor && !goo().length, `${skin}: so is the look ${goo()}`);
        if (!it.win('papers'))
            await it.click(it.row(skin, 'papers'));
        check(!!await it.until(() => it.win('papers'), 4000), `${skin}: and a pod opens`);
        await wait(1200);
        await shot(`locks-${skin}-back`);
        await it.click(it.empty);
        await wait(800);
        await it.shut();
    }
    // the add-ons taken away and put back, twice in a row
    for (let i = 0; i < 2; i++) {
        for (const uuid of ['deskwidgets@local', 'parasite@local', 'blobbar@local', 'deskpods@local']) {
            manager.disableExtension(uuid);
            await wait(500);
            check(!goo().length, `without ${uuid}: nothing of it is left ${goo()}`);
            manager.enableExtension(uuid);
            await wait(i ? 200 : 2500);
        }
    }
    await it.until(() => hook()?.widgets.ready, 9000);
    await wait(4000);
    await it.settled();
    const off = all().filter(uuid => manager.lookup(uuid).state !== 1);
    check(!off.length && hook().looks.dress.now.skin === LOOKS.at(-1), `after all that everything is on, in its look ${off}`);
    await shot('locks-end');
}
