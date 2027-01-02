// SPDX-License-Identifier: GPL-3.0-or-later
// Venom's desktop pods: opened at the edge, pulled off it, moved, rolled up and let go into it again; files pulled out of them.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {gpuMemory, gpuTime, memory, pace} from './cost.js';

const FILES = ['agenda.txt', 'report.pdf', 'budget.ods', 'slides.odp', 'plans.md', 'photo.jpg', 'poster.svg'];
const file = () => `${GLib.get_user_config_dir()}/goo-shell/pods.json`;
const read = path => new TextDecoder().decode(GLib.file_get_contents(path)[1]);

export async function start({wait, note, shot}, style = 'venom', edit = pods => pods) {
    const desk = `${GLib.get_home_dir()}/Desktop`, uri = n => `file://${desk}/${n}`;
    for (const n of FILES)
        GLib.file_set_contents(`${desk}/${n}`, `fixture ${n}`);
    GLib.mkdir_with_parents(`${GLib.get_user_config_dir()}/goo-shell`, 0o700);
    const kept = edit([
        {id: 'papers', kind: 'collection', name: 'Papers', items: FILES.slice(0, 5).map(uri)},
        {id: 'pictures', kind: 'collection', name: 'Pictures', items: FILES.slice(5).map(uri)},
        {id: 'desk', kind: 'folder', name: 'Desktop', uri: `file://${desk}`, sort: 'name', filter: 'All'},
    ], uri);
    // none: as when they are switched on for the first time
    if (kept)
        GLib.file_set_contents(file(), JSON.stringify({version: 1, ...Array.isArray(kept) ? {pods: kept} : kept}));
    else
        GLib.unlink(file());
    await wait(3000);
    Main.overview.hide();
    pace();
    const pods = () => Main.extensionManager.lookup('deskpods@local').stateObj;
    const parasite = () => globalThis.__parasiteTest, part = () => parasite()?._parts.find(p => p.name === 'pods');
    const {layout} = await import(Main.extensionManager.lookup('deskpods@local').dir.get_child('folds.js').get_uri());
    const [, pointer] = globalThis._shotTestDevices, now = () => GLib.get_monotonic_time();
    const until = async (fn, ms = 5000) => {
        for (let i = 0; i < ms / 16 && !fn(); i++)
            await wait(16);
        return fn();
    };
    // read afresh, whatever the style was
    const old = pods().proc;
    parasite()._settings.set_string('style', style);
    await wait(300);
    if (pods().proc === old)
        pods().again();
    await until(() => pods().actor && pods().proc !== old, 8000);
    await wait(1800);
    const s = St.ThemeContext.get_for_stage(global.stage).scale_factor, area = () => pods().area();
    const it = {pods, part, until, style, uri, s,
        check: (ok, name) => note(`${ok ? 'PASS' : 'FAIL'} ${name}`),
        doc: () => JSON.parse(read(file())).pods,
        pod: id => it.doc().find(p => p.id === id),
        win: id => global.get_window_actors().find(a => a.meta_window.get_title() === `Desk Pod ${id}`),
        wins: () => global.get_window_actors().map(a => a.meta_window.get_title()).filter(n => /^Desk Pod .+/.test(n ?? '')),
        // a window's place on the desktop, in logical pixels
        box: id => {
            const r = it.win(id)?.meta_window.get_frame_rect(), a = area();
            return r && [(r.x - a.x) / s, (r.y - a.y) / s, r.width / s, r.height / s];
        },
        states: () => [...part()?._states ?? []],
        layers: () => [...global.window_group.get_children(), ...Main.layoutManager.uiGroup.get_children()].filter(a => /^gooVenom(Pod|Hand)$/.test(a.name ?? '')),
        lobe: (id, open = -1) => {
            const strip = style === 'venom' ? it.doc().filter(p => !p.at) : it.doc(), rows = layout(area().height / s, strip.length, 0, open);
            return [8, rows.find(r => r.i === strip.findIndex(p => p.id === id)).y];
        },
        point: ([x, y]) => pointer.notify_absolute_motion(now(), area().x + x * s, area().y + y * s),
        press: async (at, button = Clutter.BUTTON_PRIMARY) => {
            it.point([at[0] + 1, at[1]]);
            await wait(60);
            it.point(at);
            await wait(80);
            pointer.notify_button(now(), button, Clutter.ButtonState.PRESSED);
            await wait(60);
        },
        release: (button = Clutter.BUTTON_PRIMARY) => pointer.notify_button(now(), button, Clutter.ButtonState.RELEASED),
        click: async (at, button) => {
            await it.press(at, button);
            it.release(button);
            await wait(60);
        },
        glide: async ([x, y], [toX, toY], steps = 20) => {
            for (let i = 1; i <= steps; i++) {
                it.point([x + (toX - x) * i / steps, y + (toY - y) * i / steps]);
                await wait(16);
            }
        },
        drag: async (from, to, steps) => {
            await it.press(from);
            await it.glide(from, to, steps);
            await wait(120);
            it.release();
            await wait(120);
        },
        rests: async () => {
            for (let i = 0; i < 100 && (i < 6 || part()?._clock?.is_playing()); i++)
                await wait(40);
            await wait(200);
        },
        empty: [900, 700]};
    it.shot = shot;
    return it;
}

async function held({wait, shot}, {part}, name, list) {
    for (const t of list) {
        part().freeze(t);
        await wait(140);
        await shot(`${name}-${t.toFixed(2)}`);
    }
    part().unfreeze();
}

async function look(test) {
    const {wait, shot, note} = test, it = await start(test), {part, until, states, check, click, press, glide, release, lobe, rests, box, wins} = it;
    note(`info part ${!!part()} rooms ${!!it.pods().rooms} strip ${it.lobe('papers')}`);
    await shot('a-rest');
    part().manual(true);
    await click(lobe('papers'));
    await until(() => it.win('papers') && states()[0]?.actor);
    note(`info windows ${wins()} box ${box('papers')}`);
    await wait(200);
    await held(test, it, 'b-open', [0.06, 0.12, 0.17, 0.22, 0.3, 0.38, 0.46]);
    part().manual(false);
    await rests();
    await shot('c-there');
    part().manual(true);
    await click(it.empty);
    await until(() => states()[0] && !states()[0].run.up);
    await wait(100);
    await held(test, it, 'd-shut', [0.08, 0.16, 0.24, 0.32]);
    part().manual(false);
    await rests();
    check(!wins().length && !it.layers().length, `closed: ${wins()} ${it.layers().length}`);
    // pulled off the strip
    const from = lobe('pictures');
    await press(from);
    await glide(from, [110, from[1] + 10]);
    await wait(150);
    await shot('e-off-near');
    await glide([110, from[1] + 10], [500, 260]);
    await wait(150);
    await shot('e-off-far');
    release();
    await until(() => it.win('pictures'));
    await rests();
    await shot('f-put');
    note(`info ${JSON.stringify(it.pod('pictures').at)} box ${box('pictures')}`);
    // a file out of it
    const [x, y] = box('pictures'), tile = [x + 60, y + 75];
    await press(tile);
    await glide(tile, [x + 120, y + 110], 12);
    await wait(120);
    await shot('g-pull-in');
    await glide([x + 120, y + 110], [x + 330, y + 160], 10);
    await shot('g-pull-out');
    await wait(400);
    const [px, py] = global.get_pointer(), under = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, px, py);
    note(`info under the mouse: ${under} ${under?.name ?? ''} of ${under?.meta_window?.get_title() ?? under?.get_parent()}`);
    note(`info stack ${global.window_group.get_children().map(a => a.meta_window ? `${a.meta_window.get_title()} ${a.visible} ${Object.values(a.meta_window.get_frame_rect())}` : a.name || String(a).slice(0, 40)).join(' | ')}`);
    await shot('g-pull-far');
    release();
    await wait(900);
    await rests();
    await shot('h-file');
    note(`info pods ${JSON.stringify(it.doc().map(p => [p.id.slice(0, 8), p.items?.length, p.at, p.loose]))}`);
    note(`info windows ${wins()} layers ${it.layers().length}`);
}

const near = (a, b, by = 2) => a?.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= by);

/** At the edge: every way to open one there and to have it go again. */
async function edge(test) {
    const {wait, note} = test, it = await start(test), {part, until, states, check, click, lobe, rests, box, wins, win, layers, empty} = it;
    const open = id => wins().join() === `Desk Pod ${id}` && win(id).opacity === 255 && !layers().length && !states().length;
    const none = () => !wins().length && !layers().length && !states().length;
    await click(lobe('papers'));
    await until(() => states().length);
    check(states().length === 1, 'goo comes');
    await rests();
    check(open('papers') && near(box('papers'), [66, 116, 312, 200]), `opened: ${wins()} ${box('papers')}`);
    let frames = 0;
    const id = part()._clock.connect('new-frame', () => frames++);
    await wait(1500);
    check(!frames && !part()._clock.is_playing(), `still at rest: ${frames} frames`);
    part()._clock.disconnect(id);
    await click(lobe('papers'));
    await rests();
    check(none(), `a second click closes it: ${wins()} ${layers().length}`);
    await click(lobe('pictures'));
    await rests();
    await click(empty);
    await rests();
    check(none(), 'a click elsewhere closes it');
    await click(lobe('papers'));
    await rests();
    await click(lobe('desk'));
    await rests();
    check(open('desk'), `from one to the next: ${wins()}`);
    const [keys] = globalThis._shotTestDevices, now = () => GLib.get_monotonic_time();
    keys.notify_keyval(now(), Clutter.KEY_Escape, Clutter.KeyState.PRESSED);
    keys.notify_keyval(now(), Clutter.KEY_Escape, Clutter.KeyState.RELEASED);
    await wait(100);
    await rests();
    check(none(), 'Escape closes it');
    for (const ms of [20, 120, 250, 420]) {     // turned round on the way
        await click(lobe('papers'));
        await wait(ms);
        await click(lobe('papers'));
        await wait(ms / 2);
        await click(lobe('papers'));
        await rests();
        const there = open('papers');
        await click(empty);
        await rests();
        check(there && none(), `turned round after ${ms} ms: there ${there}, then ${wins()} ${layers().length}`);
    }
    for (let i = 0; i < 12; i++) {
        await click(lobe(['papers', 'pictures', 'desk'][i % 3]));
        await wait(40);
    }
    await rests();
    check(open('desk'), `twelve clicks in a hurry: ${wins()} layers ${layers().length}`);
    // changed there: the form is larger, and a click outside ends it
    const [x, y] = box('desk');
    await click([x + 100, y + 20], Clutter.BUTTON_SECONDARY);
    // the pods' own program draws it, and may be busy
    for (let i = 0; i < 60 && box('desk')[2] !== 430; i++)
        await wait(50);
    check(box('desk')[2] === 430, `the right button shows its form: ${box('desk')}`);
    await test.shot('form');
    await click(empty);
    await rests();
    check(none(), 'the form goes too');
    // the plus makes a new one
    const {layout} = await import(Main.extensionManager.lookup('deskpods@local').dir.get_child('folds.js').get_uri());
    await click([8, layout(it.pods().area().height / it.s, 3, 0).find(r => r.i === 3).y]);
    await rests();
    note(`info plus: ${wins()} ${box('+')}`);
    await test.shot('plus');
    check(wins().length === 1, 'the plus opens a form');
    await click(empty);
    await rests();
    check(none(), 'and it goes');
}

/** Off the edge, about the desktop and back. */
async function free(test) {
    const {wait, shot} = test, it = await start(test), {states, check, click, drag, press, glide, release, lobe, rests, box, wins, win, layers, pod} = it;
    const still = () => !layers().length && !states().length;
    await drag(lobe('pictures'), [500, 260]);
    await rests();
    check(near(pod('pictures').at, [452, 238]) && near(box('pictures').slice(0, 2), [452, 238]) && still(), `pulled off: ${pod('pictures').at} ${box('pictures')}`);
    check(near(lobe('desk'), [8, 252], 3), `the edge closes up: ${lobe('desk')}`);
    await press(lobe('papers'));
    await glide(lobe('papers'), [40, 170]);
    release();
    await rests();
    check(!pod('papers').at && still(), 'let go at the edge it stays');
    await drag([560, 256], [900, 500]);
    await rests();
    check(near(pod('pictures').at, [792, 482]) && near(box('pictures').slice(0, 2), [792, 482]), `moved: ${pod('pictures').at}`);
    await drag([900, 500], [1919, 1190]);
    await rests();
    const a = it.pods().area(), room = [a.width / it.s, a.height / it.s], [x, y, w, h] = box('pictures');
    check(x + w <= room[0] && y + h <= room[1], `kept on the desktop: ${box('pictures')} of ${room}`);
    await shot('corner');
    const top = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, a.x + (x + 100) * it.s, a.y + (y + 18) * it.s);
    test.note(`info on its title: ${top} ${top?.name} ${top?.get_parent()?.meta_window?.get_title()} ${top?.get_parent()}`);
    await drag([x + 100, y + 18], [700, 400]);
    await rests();
    const [px, py] = box('pictures');
    await click([px + 60, py + 18]);
    await click([px + 60, py + 18]);
    await wait(900);
    check(pod('pictures').rolled === true, 'rolled up');
    await shot('rolled');
    // what is under a rolled up pod can be clicked
    const under = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, a.x + (px + 60) * it.s, a.y + (py + 90) * it.s);
    check(under?.get_parent()?.meta_window !== win('pictures')?.meta_window, `clicks go through below it: ${under}`);
    await drag([px + 60, py + 18], [800, 300]);
    await rests();
    check(pod('pictures').rolled && near(box('pictures').slice(0, 2), [740, 282]), `moved while rolled: ${box('pictures')}`);
    await wait(500);
    await click([800, 300]);
    await click([800, 300]);
    await wait(900);
    check(!pod('pictures').rolled, 'and down again');
    // back into the edge
    await press([800, 300]);
    await glide([800, 300], [150, 300]);
    await wait(150);
    await shot('tug');
    await glide([150, 300], [40, 300]);
    release();
    await it.until(() => states().some(each => each.run));
    const from = states().find(each => each.run)?.box;
    check(near(from?.slice(0, 2), [-20, 282], 4), `it melts from where it was let go: ${from}`);
    await rests();
    check(!pod('pictures').at && !wins().length && still(), `melted back: ${wins()} ${layers().length} ${JSON.stringify(pod('pictures').at)}`);
    // one that is open at the edge, pulled away by its title
    await click(lobe('papers'));
    await rests();
    await drag([200, 134], [640, 420]);
    await rests();
    check(near(pod('papers').at, [506, 402]) && wins().length === 1, `pulled away from the edge: ${pod('papers').at} ${wins()}`);
    await click([1500, 900]);
    await rests();
    check(wins().length === 1, 'and stays');
    // all off the edge
    await drag(lobe('desk'), [1200, 300]);
    await rests();
    await drag(lobe('pictures'), [1200, 700]);
    await rests();
    check(wins().length === 3 && still(), `none left at the edge: ${wins().length}`);
    await shot('all-off');
}

/** Files out of pods and into them. */
async function files(test) {
    const {wait, shot} = test, it = await start(test, 'venom', pods => pods.map(p => (p.id === 'pictures' ? {...p, at: [450, 240]} : p.id === 'desk' ? {...p, at: [900, 600]} : p)));
    const {states, check, press, glide, release, rests, box, wins, layers, doc, pod, uri, drag, lobe} = it;
    const list = () => GLib.spawn_command_line_sync(`sh -c 'cd "${GLib.get_home_dir()}/Desktop" && sha256sum *'`)[1].join(), before = list();
    const [x, y, w, h] = box('pictures'), tile = [x + 60, y + 75], bad = new Set();
    let seen = 0;
    const id = global.stage.connect('after-paint', () => {
        const hand = states().find(each => each.kind === 'pull');
        if (!hand?.ties || !hand.room || hand.ties.gone)
            return;
        seen++;
        for (const [[ax, ay, bx, by]] of hand.ties.lines()) {
            for (const [px, py] of [[ax, ay], [bx, by]]) {
                if (px < x || px > x + w || py < y || py > y + h)
                    bad.add(`${Math.round(px)},${Math.round(py)}`);
            }
        }
    });
    await press(tile);
    await glide(tile, [x + 150, y + 100], 14);
    await shot('strands');
    await glide([x + 150, y + 100], [900, 330], 20);
    await wait(100);
    release();
    await wait(500);
    await rests();
    global.stage.disconnect(id);
    check(seen > 5 && !bad.size, `strands only inside the pod: ${seen} frames, outside ${[...bad].slice(0, 4)}`);
    const alone = () => doc().filter(p => p.loose);
    check(alone().length === 1 && alone()[0].items[0] === uri('photo.jpg') && pod('pictures').items.length === 1, `a file by itself: ${JSON.stringify(alone())}`);
    await shot('alone');
    // moved about by itself
    const at = () => box(alone()[0]?.id ?? '') ?? [0, 0];
    const mid = () => [at()[0] + 49, at()[1] + 30];
    await drag(mid(), [1100, 200], 20);
    await wait(400);
    await rests();
    check(alone().length === 1 && near(alone()[0].at, [1051, 176], 60), `moved: ${alone()[0]?.at}`);
    // the second on top of it: a pod grows
    await press([x + 60, y + 75]);
    await glide([x + 60, y + 75], mid(), 30);
    await wait(300);
    await shot('near');
    release();
    await wait(200);
    await shot('growing');
    await wait(500);
    await rests();
    const grown = doc().find(p => p.items?.length === 2);
    check(grown && !grown.loose && grown.name === 'Pictures' && !alone().length, `two files are a pod: ${JSON.stringify(grown)}`);
    check(pod('pictures')?.items.length === 0, 'the empty one stays, as it has a name');
    await shot('grown');
    // from a pod into one at the edge, by way of its lobe
    if (grown) {
        const b = box(grown.id), from = [b[0] + 60, b[1] + 75], to = lobe('papers');
        await press(from);
        await glide(from, [to[0] + 14, to[1]], 30);
        await wait(300);
        release();
        await wait(500);
        await rests();
        check(pod('papers').items.includes(uri('photo.jpg')), `into the edge: ${pod('papers').items.length} there, ${doc().find(p => p.id === grown.id)?.items.length} left`);
    }
    // out of a folder: a reference, the folder keeps showing it
    const c = box('desk'), first = [c[0] + 60, c[1] + 75];
    await press(first);
    await glide(first, [500, 700], 24);
    await wait(200);
    release();
    await wait(500);
    await rests();
    check(alone().length === 1, `out of a folder: ${JSON.stringify(alone())}`);
    // Escape on the way changes nothing
    const text = JSON.stringify(doc()), [keys] = globalThis._shotTestDevices;
    await press(first);
    await glide(first, [600, 900], 20);
    keys.notify_keyval(GLib.get_monotonic_time(), Clutter.KEY_Escape, Clutter.KeyState.PRESSED);
    keys.notify_keyval(GLib.get_monotonic_time(), Clutter.KEY_Escape, Clutter.KeyState.RELEASED);
    await wait(300);
    release();
    await wait(600);
    await rests();
    check(JSON.stringify(doc()) === text, 'Escape changes nothing');
    check(!layers().length && !states().length && list() === before, `nothing drawn, files as they were: ${layers().length} ${list() === before}`);
    await shot('end-files');
    test.note(`info ${wins().length} windows`);
}

/** Lite and back, the program gone midway, locked, no animations. */
async function midway(test) {
    const {wait, shot} = test, it = await start(test, 'venom', pods => pods.map(p => (p.id === 'pictures' ? {...p, at: [450, 240], rolled: true} : p.id === 'desk' ? {...p, at: [900, 600]} : p)));
    const {part, states, check, press, glide, release, rests, box, wins, layers, pods, until, click, lobe} = it;
    const settings = globalThis.__parasiteTest._settings, strips = () => global.get_window_actors().filter(a => a.meta_window.get_title() === 'Desk Pods').length;
    const style = async to => {
        settings.set_string('style', to);
        await wait(700);
        await until(() => pods().actor, 8000);
        await wait(1500);
    };
    const three = () => wins().length === 2 && strips() === 1 && near(box('pictures').slice(0, 2), [450, 240]) && near(box('desk').slice(0, 2), [900, 600]) && !layers().length;
    check(three(), `there from the start: ${wins()} ${strips()} ${box('desk')}`);
    const {doc} = it, was = JSON.stringify(doc());
    await style('lite');
    check(!wins().length && strips() === 1 && !part()?._states && JSON.stringify(doc()) === was, `Lite has all at the edge: ${wins()} ${strips()}`);
    await shot('lite');
    await style('venom');
    check(three(), `Venom again: ${wins()} ${strips()} ${box('desk')}`);
    // switched, and killed, with one in the hand and one opening
    await click(lobe('papers'));
    await style('lite');
    check(!wins().length && strips() === 1 && !layers().length, `switched while one opens: ${wins()} ${layers().length}`);
    await style('venom');
    await press([1000, 618]);
    await glide([1000, 618], [1050, 500], 10);
    await style('lite');
    release();
    check(!wins().length && !layers().length, 'switched while one is held');
    await style('venom');
    check(three(), `and back: ${box('desk')}`);
    await press(lobe('papers'));
    await glide(lobe('papers'), [500, 700], 12);
    pods().proc.force_exit();
    await wait(200);
    release();
    await wait(300);
    await until(() => pods().actor, 8000);
    await wait(1800);
    check(three() && !states().length, `killed with one in the hand: ${wins()} ${layers().length}`);
    await click(lobe('papers'));
    await wait(60);
    pods().proc.force_exit();
    await wait(600);
    await until(() => pods().actor, 8000);
    await wait(1800);
    check(three(), `killed while one opens: ${wins()} ${layers().length}`);
    for (const ms of [80, 1500]) {
        await click(lobe('papers'));
        await wait(ms);
        Main.screenShield.lock(false);
        await wait(2500);
        Main.screenShield.deactivate(false);
        await wait(4000);
        await until(() => pods().actor, 8000);
        await click(it.empty);
        await rests();
        check(three() && !states().length, `locked ${ms} ms after a click: ${wins()} ${strips()} ${layers().length}`);
    }
    // no animations: at once
    part()._interface.set_boolean('enable-animations', false);
    await wait(300);
    await click(lobe('papers'));
    await until(() => box('papers'));
    await wait(100);
    check(!layers().length && it.win('papers')?.opacity === 255, `without animations it is just there: ${layers().length}`);
    await click(it.empty);
    await wait(400);
    check(three(), `and just gone: ${wins()}`);
    part()._interface.set_boolean('enable-animations', true);
    // the add-on off and on
    const manager = Main.extensionManager;
    manager.disableExtension('deskpods@local');
    await wait(1200);
    check(!wins().length && !strips() && !part()._panes.size, `off: ${wins()} ${strips()} ${part()._panes.size}`);
    manager.enableExtension('deskpods@local');
    await wait(1000);
    await until(() => pods().actor, 8000);
    await wait(1800);
    check(three(), `on: ${wins()}`);
}

/** What a frame takes while one opens and closes, one is carried, one is moved, and nothing happens; and what is kept. */
const cost = style => async test => {
    const {wait, note} = test, it = await start(test, style, pods => pods.map(p => (p.id === 'desk' && style === 'venom' ? {...p, at: [900, 600]} : p))), {click, lobe, rests, press, glide, release, empty} = it;
    const measured = async (name, act) => {
        const gaps = [], late = [];
        let last = 0, moving = false;
        const id = global.stage.connect('after-paint', () => {
            const now = GLib.get_monotonic_time();
            if (last)
                gaps.push((now - last) / 1000);
            const going = it.states().some(each => each.run);
            if (last && moving && going)
                late.push(Math.round((now - last) / 1000));
            moving = going;
            last = now;
        });
        const from = gpuTime();
        await act();
        const used = (gpuTime() - from) / 1e6;
        global.stage.disconnect(id);
        const busy = gaps.filter(g => g < 200).sort((a, b) => a - b);
        note(`info ${style} ${name}: ${gaps.length} frames, graphics ${(used / Math.max(1, gaps.length)).toFixed(1)} ms each, gaps median ${busy[busy.length >> 1]?.toFixed(1)}, 95th ${busy[Math.floor(busy.length * 0.95)]?.toFixed(1)}, longest ${busy.at(-1)?.toFixed(1)}; while goo runs ${late.length}, over 25 ms: ${late.filter(g => g > 25)}`);
    };
    const cycle = async () => {
        await click(lobe('papers'));
        await wait(950);
        await click(empty);
        await wait(700);
    };
    await cycle();
    const kept = () => `${memory()} MB, graphics ${JSON.stringify(gpuMemory())}`;
    note(`info ${style} before: ${kept()}`);
    await measured('open and close, 5 times', async () => {
        for (let i = 0; i < 5; i++)
            await cycle();
    });
    if (style === 'venom') {
        await press(lobe('papers'));
        await measured('carried', () => glide(lobe('papers'), [700, 500], 90));
        await glide([700, 500], [30, 160]);
        release();
        await rests();
        await press([1000, 618]);
        await measured('moved', () => glide([1000, 618], [600, 300], 90));
        await glide([600, 300], [1000, 618]);
        release();
        await rests();
    }
    for (let i = 0; i < 12; i++)
        await cycle();
    await wait(3000);
    note(`info ${style} after 12 more: ${kept()}`);
    await measured('nothing', () => wait(4000));
};

export async function sacs(name, test) {
    if (name === 'slim')
        return (await import('./sacs-slim.js')).slim(test);
    if (['edit', 'loose', 'other', 'first'].includes(name))
        return (await import('./sacs-edit.js'))[name](test);
    await {look, edge, free, files, midway, cost: cost('venom'), 'cost-lite': cost('lite')}[name](test);
}
