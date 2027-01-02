// SPDX-License-Identifier: GPL-3.0-or-later
// What shows by itself after logging in: the choice and the tour for someone new, the news for someone who updated.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {mouse, rectOf} from './cat.js';

const goo = () => Main.extensionManager.lookup('goo-shell@local').stateObj;
const named = name => Main.layoutManager.uiGroup.get_children().filter(a => a.name === name);
const all = a => [a, ...a.get_children().flatMap(all)];
const button = (root, label) => all(root).find(a => a instanceof St.Button && a.label === label && a.mapped);
const until = async (wait, ok, tries = 80) => {
    for (let i = 0; i < tries; i++) {
        if (ok())
            return true;
        await wait(250);
    }
    return false;
};
function tools({note, wait}) {
    const check = (ok, name) => note((ok ? 'PASS ' : 'FAIL ') + name), hand = mouse(wait);
    new Gio.Settings({schema_id: 'org.gnome.desktop.interface'}).set_boolean('enable-hot-corners', false);
    Main.overview.hide();
    const click = async actor => {
        const [a, b, c, d] = rectOf(actor);
        await hand.click((a + c) / 2, (b + d) / 2);
    };
    const seat = (Clutter.get_default_backend?.() ?? global.stage.get_context().get_backend()).get_default_seat();
    const keyboard = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
    const key = async k => {
        for (const state of [Clutter.KeyState.PRESSED, Clutter.KeyState.RELEASED]) {
            keyboard.notify_keyval(hand.now(), k, state);
            await wait(40);
        }
    };
    return {check, click, key, hand};
}
const apart = (a, b) => a[2] <= b[0] || a[0] >= b[2] || a[3] <= b[1] || a[1] >= b[3];

export async function guidenew({note, wait, shot}) {
    const {check, click, key} = tools({note, wait});
    let T = goo().tools;
    const S = T._settings;
    check(await until(wait, () => T.welcome._actor), 'the choice comes by itself');
    await wait(500);
    check(!T.news._actor && !T.tour._actor && !T.sheet._actor, 'alone');
    const choice = all(T.welcome._actor).find(a => a.accessible_name === 'Everyday');
    await click(choice);
    check(await until(wait, () => goo()?.tools?.tour._actor), 'then the tour');
    T = goo().tools;
    await wait(1500);
    const broken = ['codepulse', 'barstats', 'goocat', 'notchlaunch', 'deskwidgets', 'islehome', 'parasite', 'barstyles', 'blobbar', 'lockrice']
        .map(n => Main.extensionManager.lookup(`${n}@local`)).filter(e => e?.state === 3 || e?.error).map(e => `${e.uuid} ${e.error}`);
    check(!broken.length, `no add-on broke over the choice (${broken})`);
    check(Main.extensionManager.lookup('codepulse@local')?.state !== 1, 'the developer parts are off');
    check(S.get_string('seen-version') === T._extension.metadata['version-name'], 'news is not for a new person');
    await wait(2500);
    const tour = T.tour, stage = [0, 0, global.stage.width, global.stage.height], seen = [];
    for (let i = 0; i < 12 && tour._actor; i++) {
        if (tour._steps[tour._at].id === 'cat') {
            await until(wait, () => tour._hole, 10);
            await wait(500);
        }
        const step = tour._steps[tour._at], card = rectOf(tour._card), hole = tour._hole;
        const inside = card[0] >= 0 && card[1] >= 0 && card[2] <= stage[2] && card[3] <= stage[3];
        check(inside && (!hole || apart(card, hole)), `${step.id}: the card is on screen and beside it (${hole ? 'shown' : 'told'}; ${card.map(Math.round)} / ${hole})`);
        seen.push(step.id);
        await shot(`guide-${i + 1}-${step.id}`);
        if (step.id === 'cat')
            check(!tour._figure && !!hole, 'the cat went to its own place');
        const at = tour._at;
        if (i % 2)
            await key(Clutter.KEY_Right);
        else
            await click(tour._next);
        await until(wait, () => tour._at !== at || !tour._actor, 8);
        await wait(step.id === 'widgets' ? 2600 : 1300);
    }
    note(`info steps ${seen}`);
    check(['island', 'dashboard', 'widgets', 'cat', 'settings', 'keys'].every(s => seen.includes(s)), 'every part that is on had its turn');
    check(!tour._actor && !S.get_boolean('tour-due') && !Main.modalCount, 'it ends, and the keyboard is free');
    const {cat} = Main.extensionManager.lookup('goocat@local').stateObj;
    check(await until(wait, () => cat.available, 20) && (cat.on === 'desk' || cat.bar._home.measure().low === !!global.zorinTaskbar), 'the cat is home, on the desktop or on the taskbar');
    await wait(3000);
    check(!T.sheet._actor && !T.news._actor, 'nothing else comes after it');
}

export async function guidenews({note, wait, shot}) {
    const {check, click, key} = tools({note, wait});
    const T = goo().tools, S = T._settings;
    check(await until(wait, () => T.news._actor), 'the news comes by itself');
    await wait(1200);
    await shot('news');
    const [, y1, , y2] = rectOf(T.news._actor.get_first_child());
    check(y1 > 0 && y2 < global.stage.height, 'it fits');
    check(S.get_string('seen-version') === T._extension.metadata['version-name'], 'noted as seen');
    const cat = on => until(wait, () => Main.extensionManager.lookup('goocat@local').state === (on ? 1 : 2), 20);
    check(await cat(true), 'the update switched the new cat on');
    await click(button(T.news._actor, 'Turn off'));
    check(await cat(false) && await until(wait, () => button(T.news._actor, 'Turn on'), 4), 'one click switches it off');
    await click(button(T.news._actor, 'Turn on'));
    check(await cat(true), 'and another on again');
    await key(Clutter.KEY_Escape);
    await wait(500);
    check(!T.news._actor && !Main.modalCount, 'Esc closes it and frees the keyboard');
    // again from the settings: what this version brought
    const {newsSince} = await import(T._extension.dir.get_child('whatsnew.js').get_uri());
    const items = newsSince(null, S.get_string('seen-version')), pods = Main.extensionManager.lookup('deskpods@local')?.state === 1;
    const wanted = ['widgets', 'pods', 'cat', 'keys'].filter(id => items.some(i => i.step === id) && (id !== 'pods' || pods)).join();
    check(T.run('news') && !!T.news._actor, 'shown again on request');
    await wait(400);
    check(!button(T.news._actor, 'Turn on') && !!button(T.news._actor, 'Turn off') === items.some(i => i.turnOn), 'nothing left to turn on');
    await click(button(T.news._actor, 'Show me'));
    check(await until(wait, () => T.tour._actor, 12), 'Show me starts a tour');
    check(T.tour._steps.map(s => s.id).join() === wanted, `of the new things only (${T.tour._steps.map(s => s.id)})`);
    await key(Clutter.KEY_Escape);
    await wait(400);
    T.sheet.open();
    await wait(700);
    await shot('sheet');
    await click(button(T.sheet._actor, 'Show me round'));
    check(await until(wait, () => T.tour._actor, 12) && !T.sheet._actor, 'the shortcut sheet starts the whole one');
    await key(Clutter.KEY_Escape);
    await wait(400);
    T.run('news');
    await wait(400);
    await click(button(T.news._actor, 'Look'));
    await wait(1500);
    const gallery = Main.extensionManager.lookup('deskwidgets@local').stateObj.widgets.gallery;
    check(gallery.type === items.find(i => i.widget).widget, `Look opens ${gallery.type} in the gallery`);
    await shot('news-look');
    gallery.close(true);
    // an unlock is not a login
    S.set_string('seen-version', '0.0.2');
    if (Main.screenShield._shortLightbox)
        Main.screenShield._shortLightbox.lightOn = () => {};
    Main.screenShield.lock(false);
    await wait(4000);
    Main.screenShield.deactivate(false);
    await wait(12000);
    check(!named('gooNews').length, 'no news after an unlock');
}

export async function guidelock({note, wait, shot}) {
    const {check, key} = tools({note, wait}), S = goo().tools._settings;
    await wait(6000);
    S.set_boolean('tour-due', true);
    goo().tools.tour.open();
    await wait(3000);
    const {tour} = goo().tools;
    await key(Clutter.KEY_Right);
    await wait(100);
    await key(Clutter.KEY_Left);
    await key(Clutter.KEY_Right);
    await key(Clutter.KEY_Right);
    await wait(900);
    check(tour._at === 2, `keys in a hurry (${tour._at})`);
    if (Main.screenShield._shortLightbox)
        Main.screenShield._shortLightbox.lightOn = () => {};
    Main.screenShield.lock(false);
    await wait(4500);
    check(!named('gooTour').length, 'nothing of it on the lock screen');
    await shot('guide-lock');
    Main.screenShield.deactivate(false);
    check(await until(wait, () => goo().tools?.tour._actor), 'offered again after unlocking');
    await wait(1500);
    // under a window: told, not shown
    await key(Clutter.KEY_Escape);
    await wait(600);
    check(!named('gooTour').length && !goo().tools._settings.get_boolean('tour-due') && !Main.modalCount, 'Esc ends it for good');
    const {windows} = await import('./cat.js');
    const [win] = await windows(wait, 1);
    win.maximize(...win.set_maximize_flags ? [] : [3]);
    await wait(1200);
    goo().tools.run('tour');
    await wait(1200);
    const t = goo().tools.tour, i = t._steps.findIndex(s => s.id === 'pods' || s.id === 'widgets');
    check(i >= 0, 'the desktop still has its step');
    t._show(i);
    await wait(900);
    check(t._hole === null, 'but a window is not shown as if it were a widget');
    await shot('guide-covered');
    Main.extensionManager.disableExtension('goocat@local');
    await wait(500);
    check(!t._figure && !!t._actor, 'the cat may go in the middle of it');
    goo().tools.tour.close();
    await wait(300);
    check(!Main.modalCount, 'closed');
}

// GNOME's rounds of restarts can overlap: every add-on may be told twice to start or to stop.
export async function guidetwice({note, wait}) {
    await wait(12000);        // everything has come up by then
    const check = (ok, name) => note((ok ? 'PASS ' : 'FAIL ') + name);
    const things = () => [Main.uiGroup.get_n_children(), Main.layoutManager._backgroundGroup.get_n_children(),
        global.window_group.get_n_children(), Object.values(Main.panel.statusArea).filter(Boolean).length].join();
    for (const uuid of ['goo-shell', 'deskwidgets', 'barstyles', 'codepulse', 'lockrice', 'blobbar', 'barstats', 'parasite', 'islehome', 'notchlaunch', 'goocat', 'deskpods'].map(n => `${n}@local`)) {
        const ext = Main.extensionManager.lookup(uuid)?.stateObj;
        if (!ext) {
            note(`info ${uuid} is not here`);
            continue;
        }
        let what = '';
        const go = async name => {
            try {
                await ext[name]();
            } catch (e) {
                what += `${name}: ${e.message}; `;
            }
            await wait(300);
        };
        await go('disable');
        const off = things();
        await go('disable');
        await go('enable');
        await go('enable');
        await go('disable');
        const after = things();
        await go('enable');
        check(!what && off === after, `${uuid} (${what}${off} / ${after})`);
    }
}
