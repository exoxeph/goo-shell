// SPDX-License-Identifier: GPL-3.0-or-later
// A widget set per wallpaper: switch back and forth and each must come back exactly.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export async function sets({note, wait, shot}) {
    const check = (ok, name) => note((ok ? 'PASS ' : 'FAIL ') + name);
    let hook, host, prefs;
    const bind = () => {
        hook = globalThis.__deskwidgetsTest;
        host = hook.widgets;
        prefs = host.preferences;
    };
    bind();
    const background = new Gio.Settings({schema_id: 'org.gnome.desktop.background'});
    const walls = [];
    const folder = Gio.File.new_for_path('/usr/share/backgrounds');
    const files = folder.enumerate_children('standard::name', 0, null);
    for (let info; (info = files.next_file(null));) {
        if (/\.(jpe?g|png)$/i.test(info.get_name()))
            walls.push(folder.get_child(info.get_name()).get_path());
    }
    const [A, B, C, D] = walls.sort();
    const wall = async (path, ms = 1200) => {
        const uri = Gio.File.new_for_path(path).get_uri();
        background.set_string('picture-uri', uri);
        background.set_string('picture-uri-dark', uri);
        await wait(ms);
    };
    const order = value => Array.isArray(value) ? value.map(order) : value && typeof value === 'object'
        ? Object.fromEntries(Object.keys(value).sort().map(k => [k, order(value[k])])) : value;
    const text = value => JSON.stringify(order(value));
    const state = () => {
        const {boxes, ...rest} = host.snapshot();
        rest.items = [...rest.items].sort((a, b) => a.id.localeCompare(b.id));
        return text(rest);
    };
    const stored = path => {
        const {boxes, ...rest} = JSON.parse(prefs.get_string('wallpaper-widgets'))[path];
        rest.items = [...rest.items].sort((a, b) => a.id.localeCompare(b.id));
        return text(rest);
    };
    const shown = () => {
        const cards = global.window_group.get_children().find(a => a.name === 'deskwidgets').get_children()
            .filter(a => a.accessible_name !== 'Cat' && a.has_style_class_name?.('dw-card'));     // the cat lives there too
        const off = key => key === 'wifi' ? !prefs.get_boolean('wifi-enabled')
            : key === 'updates' && !prefs.get_boolean('updates-enabled');
        const wanted = host.snapshot().items.filter(i => !off(i.id)).map(i => i.id).sort();
        const live = [...host.live.keys()].sort();
        return text(wanted) === text(live) && cards.length === live.length &&
            cards.every(a => a.opacity === 255 && a.scale_x === 1 && a.translation_y === 0);
    };

    // the last card may still be on its way in
    const there = async () => {
        for (let i = 0; i < 15 && !shown(); i++)
            await wait(100);
    };

    await wall(A);
    prefs.set_string('widgets-place', 'wallpaper');
    // Wi-Fi and Updates only ever switched on, never added from the gallery
    const off = async change => {
        await Main.extensionManager.disableExtension('deskwidgets@local');
        await wait(1500);
        change();
        await Main.extensionManager.enableExtension('deskwidgets@local');
        await wait(3000);
        bind();
    };
    await off(() => {
        for (const [key, value] of [['widget-state', '{}'], ['wallpaper-widgets', '{}'], ['widgets-owner', ''],
            ['positions', JSON.stringify({wifi: {x: 48, y: 64}, updates: {x: 720, y: 64}})]])
            prefs.set_string(key, value);
        prefs.set_boolean('wifi-enabled', true);
        prefs.set_boolean('updates-enabled', true);
    });
    const places = () => text(hook.positions());
    const before = places();
    await wall(B);
    prefs.set_boolean('updates-enabled', false);
    await wait(800);
    await wall(A);
    await wait(1500);
    check(host.live.has('wifi') && host.live.has('updates') && places() === before, 'cards never added from the gallery survive a switch');
    await wall(B);
    check(host.live.has('wifi') && !host.live.has('updates'), 'and B still has only Wi-Fi');
    await wall(A);
    for (const id of [...host.live.keys()])
        host.remove(id);
    prefs.set_string('wallpaper-widgets', '{}');
    prefs.set_string('positions', '{}');
    await wait(500);
    const clock = host.add(host.catalog.get('clock'), 'small', {});
    const calendar = host.add(host.catalog.get('calendar'), 'medium', {});
    prefs.set_boolean('wifi-enabled', true);
    await wait(2500);
    check(prefs.get_string('widgets-owner') === A, 'the wallpaper on screen owns the widgets');
    const first = state();
    await shot('sets-a');

    const actor = host.live.get(clock).card.actor;
    await wall(B);
    check(state() === first && host.live.get(clock).card.actor === actor, 'a wallpaper without a set keeps what is there');
    check(stored(A) === first, 'the set left behind is stored');

    host.remove(calendar);
    const weather = host.add(host.catalog.get('weather'), 'small', {});
    prefs.set_boolean('wifi-enabled', false);
    host.change(clock, 'medium', host.items.get(clock).settings);
    prefs.set_string('positions', JSON.stringify({...JSON.parse(prefs.get_string('positions')), [clock]: {x: 320, y: 400}}));
    await wait(2000);
    const second = state();
    check(stored(A) === first, 'editing B leaves A alone');
    await shot('sets-b');

    for (let round = 1; round <= 2; round++) {
        await wall(A);
        await there();
        check(state() === first && shown(), `round ${round}: A comes back exactly`);
        check(host.items.get(clock).size === 'small' && !host.live.has(weather) && host.live.has('wifi'), `round ${round}: A's cards`);
        await wall(B);
        await there();
        check(state() === second && shown(), `round ${round}: B comes back exactly`);
        check(host.items.get(clock).size === 'medium' && !host.live.has(calendar) && !host.live.has('wifi'), `round ${round}: B's cards`);
    }

    const same = host.live.get(clock).card.actor;
    await wall(C);
    check(state() === second && host.live.get(clock).card.actor === same, 'C has no set: nothing remounts');

    await wall(A, 90);
    await wall(B, 90);
    await wall(A, 90);
    await wall(C, 2000);
    check(state() === second && shown(), 'fast switching ends on the right set, nothing left over');
    check(stored(A) === first && stored(B) === second, 'fast switching keeps both sets intact');

    await wall(A);
    prefs.set_boolean('widgets-everywhere', true);
    await wait(800);
    await wall(B);
    check(state() === first, 'same widgets everywhere: nothing changes');
    host.change(clock, 'large', host.items.get(clock).settings);
    await wait(800);
    prefs.set_boolean('widgets-everywhere', false);
    await wait(1200);
    check(state() === second && prefs.get_string('widgets-owner') === B && shown(), 'switched off: this wallpaper gets its own set back');
    await wall(A);
    await there();
    check(state() === first && shown(), 'switched off: the other wallpaper gets its own back');

    const old = host;
    await Main.extensionManager.disableExtension('deskwidgets@local');
    await wall(B);
    check(!old.ready, 'the add-on really is off');
    await Main.extensionManager.enableExtension('deskwidgets@local');
    await wait(2500);
    bind();
    check(state() === second && shown(), 'wallpaper changed while off: its set is there on return');
    check(stored(A) === first, 'and the one left is still stored');

    // smoothness: five different cards each side, against the same wallpaper change with nothing to swap
    const five = ['clock', 'calendar', 'weather', 'system', 'today'];
    // after a minute without input the widgets pause and stay empty, which would flatter the numbers
    let nudge = 0;
    const awake = async () => {
        globalThis._shotTestDevices[1].notify_absolute_motion(GLib.get_monotonic_time(), 20, 200 + nudge++ % 100);
        await wait(300);
    };
    const frames = async path => {
        await awake();
        const times = [], blocked = [];
        let tick = GLib.get_monotonic_time();
        const begin = tick;
        const timer = GLib.timeout_add(GLib.PRIORITY_HIGH, 4, () => {
            const now = GLib.get_monotonic_time();
            const moving = [...host.live.values()].some(v => v.card && (v.card.actor ?? v.card).get_transition?.('opacity'));
            if (now - tick > 40000)
                blocked.push(`${moving ? 'WHILE MOVING ' : ''}${Math.round((now - tick) / 1000)} ms at ${Math.round((tick - begin) / 1000)}`);
            tick = now;
            return GLib.SOURCE_CONTINUE;
        });
        const id = global.stage.connect('after-paint', () => times.push(GLib.get_monotonic_time()));
        const start = GLib.get_monotonic_time();
        await wall(path, 2500);
        global.stage.disconnect(id);
        GLib.Source.remove(timer);
        const gaps = times.map((t, i) => (t - (i ? times[i - 1] : start)) / 1000);
        const first = gaps.slice(0, 60), worst = Math.max(0, ...first);
        return `frames ${times.length}, worst ${Math.round(worst)} ms (frame ${first.indexOf(worst)}), over 25 ms: ${gaps.slice(0, 60).filter(g => g > 25).length}; blocked: ${blocked.join(', ') || 'never'}`;
    };
    const fill = async path => {
        await awake();
        await wall(path);
        for (const id of [...host.live.keys()])
            host.remove(id);
        await wait(400);
        for (const type of five)
            host.add(host.catalog.get(type), 'small', {});
        await wait(2500);
    };
    await fill(C);
    await fill(D);
    // names whatever holds the desktop up
    const timed = (object, key, label) => {
        const real = object[key];
        object[key] = function (...args) {
            const from = GLib.get_monotonic_time();
            const result = real.apply(this, args);
            const took = (GLib.get_monotonic_time() - from) / 1000;
            if (took > 20)
                note(`SLOW ${label(...args)} ${Math.round(took)} ms`);
            return result;
        };
    };
    for (const key of ['reconcile', 'put', 'snapshot', 'updateAccent'])
        timed(host, key, () => key);
    timed(host, 'mount', item => 'mount ' + item.type);
    timed(host, 'unmount', id => 'unmount ' + id);
    timed(host.grid, 'refresh', () => 'refresh');
    timed(host.grid, 'add', (id, card) => {
        timed(card, 'setActive', on => `${card.type} setActive ${on}`);
        return 'add ' + card.type;
    });
    const make = host.grid.add;
    host.grid.add = function (id, card, ...rest) {
        timed(card, 'setActive', on => `${card.type} setActive ${on}`);
        return make.call(this, id, card, ...rest);
    };
    for (let i = 0; i < 6; i++) {
        note('SMOOTH swap ' + await frames(C));
        note('SMOOTH swap ' + await frames(D));
    }
    prefs.set_boolean('widgets-everywhere', true);
    await wait(800);
    note('SMOOTH wallpaper only ' + await frames(C));
    note('SMOOTH wallpaper only ' + await frames(D));
    check(!host.idle, 'the widgets were awake while measured');
    prefs.set_boolean('widgets-everywhere', false);
    await wait(2000);
    for (const [path, ms] of [[C, 120], [D, 330]]) {
        await awake();
        await wall(path, ms);
        await shot('sets-mid-' + ms);
        await wait(2000);
    }
    await wall(A, 2500);

    hook.looks.apply(A).catch(e => note('FAIL apply ' + e.message));
    await wait(1250);
    await shot('sets-swapping');
    await wait(3000);
    check(state() === first && shown(), 'the wallpaper picker path swaps the set too');

    const cards = host.sets()[B];
    const visible = cards.items.filter(i => !(i.id === 'wifi' && !cards.wifi) && !(i.id === 'updates' && !cards.updates)).length;
    note(`outline ${hook.looks.outline(B).length} of ${visible} cards on B`);
    check(visible > 0 && hook.looks.outline(B).length === visible, 'the picker knows where the other widgets sit');
    hook.looks.picker.toggle();
    await wait(4000);
    await shot('sets-picker');
    hook.looks.picker.toggle();
    await wait(800);

    // a saved settings file with its own widgets and wallpaper must not land on the wallpaper being left
    const goo = Main.extensionManager.lookup('goo-shell@local').dir;
    const {changes, apply, undo} = await import(goo.get_child('pages').get_child('profile.js').get_uri());
    const {clean, FORMAT} = await import(goo.get_child('share.js').get_uri());
    const states = {'deskwidgets@local': true};
    const setAddon = async (uuid, on) => {
        await Main.extensionManager[on ? 'enableExtension' : 'disableExtension'](uuid);
        await wait(1500);
        if (on)
            bind();
    };
    const data = GLib.base64_encode(GLib.file_get_contents(D)[1]);
    const file = clean(JSON.stringify({format: FORMAT, version: 1,
        widgets: [{id: 'weather', type: 'weather', size: 'small', settings: {}}], positions: {weather: {x: 640, y: 320}},
        wallpaper: {type: D.split('.').pop().replace('jpeg', 'jpg'), data}}));
    await apply(changes(file, states, setAddon, {}), states, setAddon);
    await wait(2500);
    check([...host.live.values()].some(s => s.item.type === 'weather') && !host.live.has(clock), 'a loaded file brings its widgets');
    check(stored(A) === first && stored(B) === second, 'and leaves every stored set as it was');
    await undo(states, setAddon);
    await wait(2500);
    check(state() === first && shown(), 'undo puts the wallpaper and its widgets back');
    check(stored(B) === second, 'undo leaves the other set alone');
}
