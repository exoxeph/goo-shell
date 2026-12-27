// SPDX-License-Identifier: GPL-3.0-or-later
// Venom's top bar: pictures of every change of style on the way, that the bar works all the while, and what it costs.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

import {gpuTime, pace} from './cost.js';

const MODES = ['spread', 'grouped', 'capsule', 'bezel'];
const box = () => Main.layoutManager.panelBox;

async function start({wait, note}, style = 'venom') {
    try {
        GLib.spawn_async(null, [GLib.get_home_dir() + '/.local/bin/isled'], null, GLib.SpawnFlags.DEFAULT, null);
    } catch {}
    await wait(9000);
    Main.overview.hide();
    const parasite = () => globalThis.__parasiteTest, bar = globalThis.__barstylesTest, now = () => GLib.get_monotonic_time();
    parasite()._settings.set_string('style', style);
    await wait(2500);
    const [keys, pointer] = globalThis._shotTestDevices;
    const part = () => parasite()?._parts.find(p => p.name === 'bar'), pane = () => [...part()?._states ?? []][0];
    const it = {parasite, bar, part, pane, keys, pointer, now,
        check: (ok, name) => note(`${ok ? 'PASS' : 'FAIL'} ${name}`),
        at: actor => {
            const [x, y] = actor.get_transformed_position(), [w, h] = actor.get_transformed_size();
            return [x + w / 2, y + h / 2];
        },
        point: (x, y) => pointer.notify_absolute_motion(now(), x, y),
        rests: async () => {
            for (let i = 0; i < 100 && (i < 4 || part()?._clock.is_playing()); i++)
                await wait(50);
            await wait(300);
        }};
    it.point(1200, 1500);
    return it;
}

const HELD = [0.1, 0.22, 0.36, 0.5, 0.64, 0.8, 1, 1.2];
async function film(test, {part, bar, rests}, name, a, b, held = HELD) {
    const {wait, shot} = test;
    bar.setMode(a);
    await rests();
    part().manual(true);
    bar.setMode(b);
    for (const t of held) {
        part().freeze(t);
        await wait(120);
        await shot(`${name}-${t.toFixed(2)}`);
    }
    part().manual(false);
    part().unfreeze();
    await rests();
    await shot(`${name}-rest`);
}

/** The four changes the samples showed. */
const look = (list, held) => async test => {
    const it = await start(test);
    it.check(!!it.pane(), 'the goo is there');
    for (const [a, b] of list)
        await film(test, it, `${a}-${b}`, a, b, held);
};

/** Resting, pointed at, pressed. */
const rest = style => async test => {
    const {wait, shot} = test, it = await start(test, style), {bar, rests, point, at} = it;
    for (const mode of MODES) {
        bar.setMode(mode);
        await rests();
        await shot(`${mode}-rest`);
        const button = Main.panel.statusArea['codepulse@local'];
        point(...at(button));
        await wait(700);
        await shot(`${mode}-hover`);
        point(1200, 1500);
        await rests();
    }
};

async function probe({wait, note}) {
    const {bar, pane, rests} = await start({wait, note});
    const xs = () => pane().strip.pills.map(({x, side}) => `${Math.round(x)}/${side}`).join(' ');
    for (const mode of ['grouped', 'spread', 'grouped']) {
        bar.setMode(mode);
        note(`${mode} at once: ${xs()}`);
        await wait(300);
        note(`${mode} later: ${xs()}`);
        await rests();
    }
    bar.setMode('bezel');
    await wait(700);
    for (const actor of [Main.panel, box(), Main.panel._leftBox, Main.panel._rightBox])
        note(`${actor} ${actor.style_class} ${actor.style} bg ${actor.get_theme_node().get_background_color().to_string?.()}`);
}

/** What a change costs, as a 60 Hz screen would see it, and that nothing at all is drawn once it rests. */
const cost = style => async test => {
    const {wait, note} = test, {bar, part, rests, check} = await start(test, style);
    pace();
    bar.setMode('spread');
    await rests();
    for (const mode of ['grouped', 'capsule', 'spread', 'bezel', 'spread']) {
        const times = [];
        let last = 0, gpu = gpuTime(), n = 0;
        const id = global.stage.connect('after-paint', () => {
            const at = GLib.get_monotonic_time();
            if (last)
                times.push((at - last) / 1000);
            last = at;
        });
        const before = GLib.get_monotonic_time();
        bar.setMode(mode);
        const at = (GLib.get_monotonic_time() - before) / 1000;
        while ((style === 'lite' || part()._clock.is_playing()) && n++ < 52)
            await wait(30);
        global.stage.disconnect(id);
        gpu = (gpuTime() - gpu) / 1e6 / Math.max(1, times.length);
        times.sort((a, b) => a - b);
        note(`info to ${mode}: ${times.length} frames, middle ${times[times.length >> 1]?.toFixed(1)} ms, 95% ${times[Math.floor(times.length * 0.95)]?.toFixed(1)}, worst ${times.at(-1)?.toFixed(1)}; graphics ${gpu.toFixed(1)} ms a frame; choosing it took ${at.toFixed(1)} ms`);
        await wait(700);
    }
    if (style === 'lite')
        return;
    let steps = 0;
    const step = part()._frame;
    part()._frame = function (...args) {
        steps++;
        return step.apply(this, args);
    };
    await wait(3000);
    delete part()._frame;
    check(!part()._clock.is_playing() && steps === 0, `at rest nothing is worked out: ${steps} steps in 3 s`);
};

const items = () => [Main.panel._leftBox, Main.panel._rightBox].flatMap(each => each.get_children()).filter(each => each.visible && each.mapped && each.width > 1);
const xs = () => items().map(each => Math.round(each.get_transformed_position()[0])).sort((a, b) => a - b).join(' ');
const frames = () => Main.layoutManager.uiGroup.get_children().filter(each => each.name === 'gooVenomBar').length;
// Venom at rest: every icon seen and in its place, the goo there with nothing moving
const settled = ({part, pane}) => !!pane()?.now && !part()._clock.is_playing() && !pane().painting && items().every(each => each.opacity === 255 && each.translation_x === 0) &&
    box().has_style_class_name('barstyles-wet') && pane().top.frame.visible;
// Lite: as if the goo had never been
const plain = ({pane}) => !pane() && items().every(each => each.opacity === 255 && each.translation_x === 0) && !box().has_style_class_name('barstyles-wet') &&
    frames() === 0 && !/background: transparent/.test(Main.panel.get_style() ?? '');
const why = ({part, pane}) => `pane ${!!pane()?.now}, moving ${part()?._clock.is_playing()}, icons ${items().map(each => `${each.opacity}/${each.translation_x}`)}, class ${box().style_class}, sheets ${frames()}, style ${Main.panel.get_style()}`;

/** Every style after every other, at rest and turned round midway: the icons end up where Lite has them. */
async function check(test) {
    const {wait} = test, it = await start(test, 'lite'), {bar, rests, parasite, check: say} = it, lite = {};
    for (const mode of MODES) {
        bar.setMode(mode);
        await wait(1500);
        lite[mode] = xs();
    }
    say(plain(it), 'Lite has none of it');
    parasite()._settings.set_string('style', 'venom');
    for (let i = 0; i < 100 && !settled(it); i++)      // the first time ever its shaders are made ready, which takes a slow computer seconds
        await wait(50);
    await wait(600);
    say(settled(it), `chosen in the settings, it is there: ${why(it)}`);
    let now = 'bezel';
    for (const mode of ['spread', 'grouped', 'spread', 'capsule', 'spread', 'bezel', 'grouped', 'capsule', 'bezel', 'capsule', 'grouped', 'bezel', 'spread']) {
        bar.setMode(mode);
        await rests();
        say(settled(it) && xs() === lite[mode], `${now} to ${mode}: ${xs() === lite[mode] ? '' : `${xs()} and not ${lite[mode]} `}${settled(it) ? '' : why(it)}`);
        now = mode;
    }
    for (const [a, b] of [['grouped', 'spread'], ['capsule', 'bezel'], ['spread', 'capsule'], ['bezel', 'grouped']]) {
        bar.setMode(a);
        await wait(330);
        bar.setMode(b);
        await wait(250);
        bar.setMode(a);
        await rests();
        say(settled(it) && xs() === lite[a], `${a}, ${b} and ${a} again before either is done: ${why(it)}`);
    }
}

function tray(name) {
    const button = new PanelMenu.Button(0.5, name);
    button.add_child(new St.Icon({icon_name: 'folder-symbolic', style_class: 'system-status-icon'}));
    Main.panel.addToStatusArea(name, button, 0, 'right');
    return button;
}

/** Icons that come and go, menus, a full screen, the overview. */
async function use(test) {
    const {wait, shot} = test, it = await start(test), {bar, rests, pane, check: say} = it;
    const count = () => pane().strip.pills.length, first = count();
    bar.setMode('grouped');
    await rests();
    const one = tray('fake-one');
    await rests();
    say(settled(it) && count() === first + 1, `an icon comes: ${count()} pills, ${why(it)}`);
    bar.setMode('spread');
    await wait(300);
    const two = tray('fake-two');
    await wait(150);
    one.destroy();
    await rests();
    say(settled(it) && count() === first + 1, `one comes and one goes midway: ${count()} pills, ${why(it)}`);
    const many = Array.from({length: 16}, (_, i) => tray(`fake-many-${i}`));
    await wait(1600);
    say(!pane(), 'more icons than it can draw: as in Lite');
    many.forEach(each => each.destroy());
    two.destroy();
    await wait(1800);
    say(settled(it) && count() === first, `and back: ${count()} pills`);
    bar.setMode('bezel');
    await rests();
    Main.overview.show();
    await wait(1200);
    say(!pane().top.frame.visible, 'not in the overview');
    await shot('u-overview');
    Main.overview.hide();
    await wait(1500);
    say(settled(it), 'back after it');
    const app = (await import('gi://Shell')).default.AppSystem.get_default().lookup_app('org.gnome.TextEditor.desktop');
    app.activate();
    for (let i = 0; i < 60 && !app.get_windows().length; i++)
        await wait(100);
    const [window] = app.get_windows();
    window.make_fullscreen();
    await wait(2000);
    say(!pane().top.frame.visible && pane().sides.every(({frame}) => !frame.visible), 'not over a full screen');
    await shot('u-full');
    window.unmake_fullscreen();
    await wait(1500);
    say(settled(it), 'back after it');
}

/** Everything that can take it away midway. */
async function midway(test) {
    const {wait} = test, it = await start(test), {bar, rests, parasite, check: say} = it;
    const face = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'}), style = value => parasite()._settings.set_string('style', value);
    const ways = [
        ['Lite chosen', () => style('lite'), () => style('venom')],
        ['speed Light', () => parasite()._settings.set_string('speed', 'light'), () => parasite()._settings.set_string('speed', 'normal')],
        ['reduced animations', () => face.set_boolean('enable-animations', false), () => face.set_boolean('enable-animations', true)],
        ['parasite off', () => Main.extensionManager.disableExtension('parasite@local'), () => Main.extensionManager.enableExtension('parasite@local')],
    ];
    for (const [name, off, on] of ways) {
        for (const [a, b] of [['grouped', 'spread'], ['capsule', 'bezel']]) {
            bar.setMode(a);
            await rests();
            bar.setMode(b);
            await wait(300);
            off();
            await wait(1700);
            say(plain(it), `${name} between ${a} and ${b}: ${plain(it) ? '' : why(it)}`);
            on();
            await wait(600);
            for (let i = 0; i < 100 && !settled(it); i++)
                await wait(50);
            say(settled(it), `and back: ${settled(it) ? '' : why(it)}`);
        }
    }
    bar.setMode('grouped');
    await wait(300);
    Main.extensionManager.disableExtension('barstyles@local');
    await wait(1000);
    say(!it.pane() && frames() === 0 && !box().has_style_class_name('barstyles-wet') && items().every(each => each.opacity === 255 && each.translation_x === 0), `the bar styles off midway: ${why(it)}`);
    Main.extensionManager.enableExtension('barstyles@local');
    const from = Date.now();
    await wait(1000);
    for (let i = 0; i < 160 && !settled(it); i++)
        await wait(50);
    const took = Date.now() - from;
    await wait(1500);
    say(settled(it) && globalThis.__barstylesTest.mode() === 'grouped', `and back, at rest after ${took} ms and still so: ${why(it)}`);
}

/** A click on every kind of button, in every style: its menu opens, and its pill feels it. */
const clicks = style => async test => {
    const {wait, note} = test, it = await start(test, style), {bar, rests, pane, point, at, pointer, now, check: say} = it;
    const until = async ready => {
        for (let i = 0; i < 60 && !ready(); i++)
            await wait(50);
        return ready();
    };
    for (const mode of MODES) {
        bar.setMode(mode);
        await rests();
        for (const name of ['barstyles@local', 'quickSettings', 'codepulse@local']) {
            const button = Main.panel.statusArea[name];
            await until(() => Main.modalCount === 0);
            point(...at(button));
            await until(() => button.hover);
            const on = button.hover;
            for (const state of [Clutter.ButtonState.PRESSED, Clutter.ButtonState.RELEASED]) {
                pointer.notify_button(now(), Clutter.BUTTON_PRIMARY, state);
                await wait(40);
            }
            const open = await until(() => button.menu.isOpen || name === 'quickSettings' && Main.modalCount > 0), pill = pane()?.strip.pills.find(({id}) => id === button.container);
            say(on && open && (style === 'lite' || pill.hover.target === 1 || !button.reactive), `${mode}: ${name} opens, and its pill feels it (hover ${on}, open ${open}, ${pill?.hover.target})`);
            if (!open)
                note(`info at ${at(button)}, reactive ${button.reactive}, modal ${Main.modalCount}, picked ${global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, ...at(button))}`);
            // Isle opens its own in place of the quick settings
            for (const state of [Clutter.KeyState.PRESSED, Clutter.KeyState.RELEASED])
                it.keys.notify_keyval(now(), Clutter.KEY_Escape, state);
            point(1200, 1500);
            await until(() => !button.hover && !Main.modalCount);
            await wait(700);
        }
    }
};

async function lock(test) {
    const {wait, shot} = test, it = await start(test), {bar, rests, check: say} = it;
    for (const mode of ['grouped', 'bezel']) {
        bar.setMode(mode);
        await rests();
        globalThis.__barstylesTest.setMode(mode === 'bezel' ? 'capsule' : 'spread');
        await wait(300);
        globalThis.__barstylesTest.setMode(mode);
        Main.screenShield.lock(false);
        await wait(2500);
        await shot(`l-${mode}-locked`);
        say(frames() === 0, `${mode}, locked midway: no goo left over the lock screen (${frames()})`);
        Main.screenShield.deactivate(false);
        // what moves after an unlock, and that it comes to rest
        let busy = 0, last = 0, why_ = '';
        for (let i = 0; i < 130; i++) {
            await wait(50);
            if (it.part()?._clock.is_playing()) {
                busy++;
                last = i;
                const {strip} = it.pane() ?? {};
                why_ += strip ? `${i}:${strip.travel ? 'travel ' : ''}${strip.slab.t < 1.5 ? 'slab ' : ''}${strip.rind.t < 1.5 ? 'rind ' : ''}${strip.pills.flatMap(pill => ['slip', 'tug', 'hover', 'push'].filter(key => !pill[key].settled).map(key => `${key}${Math.round(pill[key].value)}`))} soak ${strip.pills.map(pill => pill.soak.toFixed(1))} age ${Math.round((GLib.get_monotonic_time() - it.pane().born) / 1000)} ${strip.isle.map(Math.round)}\n` : '';
            }
        }
        test.note(`info moved for ${busy * 50} ms after the unlock, last at ${last * 50} ms: ${why_.slice(0, 2500)}`);
        say(!/slip/.test(why_), 'nothing slides in after an unlock');
        await rests();
        say(settled(it) && globalThis.__barstylesTest.mode() === mode, `unlocked: ${why(it)}`);
        await shot(`l-${mode}-unlocked`);
    }
}

/** The bezel after an unlock, in Lite: what it does without the goo. */
async function litelock(test) {
    const {wait} = test, it = await start(test, 'lite');
    const bar = () => Main.extensionManager.lookup('barstyles@local')?.stateObj;
    globalThis.__barstylesTest.setMode('bezel');
    await wait(1200);
    for (let i = 0; i < 4; i++) {
        Main.screenShield.lock(false);
        await wait(2000);
        Main.screenShield.deactivate(false);
        for (let j = 0; j < 300 && !globalThis.__barstylesTest; j++)
            await wait(50);
        if (i > 1)
            globalThis.__barstylesTest.setMode('bezel');        // picking it again too early must not give up on Isle
        for (let j = 0; j < 160 && !bar()?._bezel; j++)
            await wait(50);
        await wait(1000);
        it.check(globalThis.__barstylesTest.mode() === 'bezel' && !!bar()?._bezel, `unlocked ${i + 1}: ${globalThis.__barstylesTest.mode()}, frame ${!!bar()?._bezel}`);
    }
}

/** What wakes the bar after the bar styles start again: only a bar that is laid out differently, and then never again. */
async function calm(test) {
    const {wait, note} = test, it = await start(test), {bar, rests, part, pane, check: say} = it;
    bar.setMode('grouped');
    await rests();
    Main.extensionManager.disableExtension('barstyles@local');
    await wait(1000);
    Main.extensionManager.enableExtension('barstyles@local');
    const from = Date.now(), wakes = [];
    let last = null, moved = 0;
    while (Date.now() - from < 14000) {
        const text = pane()?.text ?? null, moving = !!part()?._clock.is_playing();
        if (text !== last)
            wakes.push([Date.now() - from, text]);
        last = text;
        if (moving)
            moved = Date.now() - from;
        await wait(16);
    }
    for (const [at, text] of wakes)
        note(`info ${at} ms: ${text}`);
    say(pane() && moved < 9000, `the last movement was ${moved} ms after the start, the last new layout at ${wakes.at(-1)[0]} ms`);
}

/** An Isle in which Bezel cannot be: it gives up on it, and does not keep trying. */
async function never(test) {
    const {wait} = test, it = await start(test, 'lite'), isle = Main.extensionManager.lookup('isle@zickrian.github.io').stateObj;
    const styles = Main.extensionManager.lookup('barstyles@local').stateObj, top = isle._controller._topBar;
    Object.defineProperty(top, 'blendsIn', {get: () => false, configurable: true});
    let starts = 0;
    const leave = styles._leaveBezel;
    styles._leaveBezel = function (...args) {
        starts += !!this._bezel;
        return leave.apply(this, args);
    };
    it.bar.setMode('bezel');
    await wait(14000);
    it.check(it.bar.mode() === 'grouped', `Bezel given up: ${it.bar.mode()}, tried ${starts} times`);
    delete styles._leaveBezel;
    delete top.blendsIn;
}

export default {probe, litelock, calm, never, cost: cost('venom'), litecost: cost('lite'), check, use, clicks: clicks('venom'), liteclicks: clicks('lite'), midway, lock, light: look([['spread', 'grouped'], ['grouped', 'capsule']], [0.36, 0.5, 0.8]),
    lightrind: look([['grouped', 'spread'], ['spread', 'bezel']], [0.36, 0.5, 0.8]), rest: rest('venom'), literest: rest('lite'), reins: look([['spread', 'grouped']]), slab: look([['grouped', 'capsule']]), tear: look([['grouped', 'spread']]), rind: look([['spread', 'bezel']]),
    back: look([['capsule', 'grouped'], ['bezel', 'spread'], ['capsule', 'bezel']], [0.1, 0.25, 0.4, 0.7])};
export {MODES, box, start, Clutter, Gio, St, PanelMenu, gpuTime, pace};
