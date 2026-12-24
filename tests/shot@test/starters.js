// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
import Shell from 'gi://Shell';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export async function starters(scenario, {note, wait, shot}) {
    const hook = globalThis.__deskwidgetsTest;
    const host = hook.widgets;
    async function settled() {
        for (let i = 0; i < 100 && host.gallery.page?.stop; i++)
            await wait(50);
    }
    const check = (ok, name) => note((ok ? 'PASS ' : 'FAIL ') + name);
    const types = ['clock', 'weather', 'today', 'calendar', 'system', 'music', 'sticky', 'github'];
    const ids = new Map();
    const add = (type, size, settings) => {
        if (scenario === 'widget-views' && type === 'weather')
            settings = {'show-place': false};
        const id = host.add(host.catalog.get(type), size, settings);
        ids.set(type, id);
        return id;
    };
    const removeAll = () => {
        for (const id of [...host.live.keys()])
            host.remove(id);
        ids.clear();
    };
    const sample = () => {
        const proc = new TextDecoder().decode(GLib.file_get_contents('/proc/self/stat')[1]);
        const fields = proc.slice(proc.lastIndexOf(')') + 2).split(' ');
        return [Number(fields[11]) + Number(fields[12]), GLib.get_monotonic_time(), hook.dashboard.rss()];
    };
    async function measure(label) {
        // Reset Mutter's idle timer outside each sample. No synthetic activity during measurement.
        globalThis._shotTestDevices[1].notify_absolute_motion(GLib.get_monotonic_time(), 20, 200 + sample()[0] % 100);
        await wait(12000);
        const [ticks, time, rss] = sample();
        await wait(10000);
        const [end, stop, mem] = sample();
        note('BENCH ' + JSON.stringify({label, ticks: end - ticks, seconds: (stop - time) / 1e6, rss, mem}));
    }
    check(types.every(type => ![...host.live.values()].some(s => s.item.type === type)), 'starters initially off');
    removeAll();
    host.preferences.set_string('widgets-place', 'wallpaper');
    host.preferences.set_string('positions', '{}');
    if (scenario === 'widget-cost') {
        for (let i = 0; i < 2; i++) {
            removeAll();
            await measure('none');
            for (const type of [...types, 'wifi', 'updates'])
                add(type, 'medium');
            await measure('all');
            check(!host.idle, 'visible during sample');
        }
        check(host.live.size === 10 && [...host.live.values()].every(s => !s.failed && s.card), 'ten cards loaded');
        note('idle ' + host.idle);
        await shot('cost');
        return;
    }
    if (scenario === 'widget-film') {
        const frames = [];
        const capture = async () => {
            const [content] = await new Shell.Screenshot().screenshot_stage_to_content();
            frames.push(content);
        };
        async function motion() {
            let last = null;
            for (let n = 0; n < 400 && host.gallery.page?.stop; n++) {
                const progress = host.gallery.page.progress;
                if (progress !== last && frames.length < 80) {
                    last = progress;
                    await capture();
                }
                await wait(12);
            }
        }
        const home = globalThis.__isleHomeTest;
        for (let i = 0; i < 15 && !home?.openHome(); i++)
            await wait(700);
        await wait(1700);
        const tab = home.widgetTab();
        check(tab?.mapped, 'Widgets tab visible');
        tab.get_previous_sibling().emit('clicked', 1);
        await wait(900);
        await capture();
        tab.emit('clicked', 1);
        await motion();
        await wait(200);
        await capture();
        note('opened frame ' + (frames.length - 1));
        check(host.gallery.root?.mapped && !host.gallery.page?.stop, 'film opened');
        tab.emit('clicked', 1);
        await motion();
        await capture();
        check(!host.gallery.root, 'film closed');
        note('frames ' + frames.length);
        for (let i = 0; i < frames.length; i++) {
            const file = Gio.File.new_for_path(GLib.getenv('SHOT_OUT') + '/frame-' + i + '.png');
            const stream = file.replace(null, false, Gio.FileCreateFlags.NONE, null);
            await Shell.Screenshot.composite_to_stream(frames[i].get_texture(), 0, 0, -1, -1,
                1, null, 0, 0, 1, stream);
            stream.close(null);
            frames[i] = null;
        }
        return;
    }
    const test = scenario === 'starters';
    const root = GLib.getenv('SHOT_OUT') + '/widget-notes';
    if (test) {
        hook.dashboard.setNotesDir(root);
        GLib.mkdir_with_parents(root + '/boards', 0o700);
        GLib.file_set_contents(root + '/sample.md', 'First draft');
        GLib.file_set_contents(root + '/boards/demo.md', '## Todo\n- [ ] Check layout @{' +
            GLib.DateTime.new_now_local().format('%F') + '}\n');
    }
    if (scenario === 'widget-views') {
        for (const type of types.slice(0, 7))
            add(type, ['today', 'music'].includes(type) ? 'medium' : 'small');
        await wait(6500);
        note('positions ' + JSON.stringify(hook.positions()));
        await shot('desktop');
        host.gallery.open(ids.get('weather'));
        await settled();
        await wait(3000);
        await shot('gallery');
        host.gallery.close(true);
        removeAll();
        const saved = {};
        for (const [size, x, y] of [['small', 64, 256], ['medium', 288, 256], ['large', 736, 160]])
            saved[add('weather', size)] = {x, y};
        host.preferences.set_string('positions', JSON.stringify(saved));
        await wait(6000);
        await shot('sizes');
        return;
    }
    if (test) {
        for (const size of ['small', 'medium', 'large']) {
            for (const type of types) {
                if (!ids.has(type))
                    add(type, size, type === 'sticky' ? {note: 'sample.md'} : {});
                else {
                    const id = ids.get(type);
                    host.change(id, size, host.items.get(id).settings);
                }
            }
            await wait(1300);
            for (const type of types) {
                const slot = host.live.get(ids.get(type));
                const c = slot.card;
                check(!slot.failed && c?.body?.get_n_children() && c.actor.width > 0, type + ' ' + size);
                note(type + ' ' + c?.actor.width + 'x' + c?.actor.height);
            }
            if (size === 'medium') {
                const body = type => host.live.get(ids.get(type)).card.body;
                const music = host.live.get(ids.get('music')).card;
                check(!music.actor.visible, 'Music hidden without a player');
                const calls = [];
                const art = Gio.File.new_for_path(GLib.getenv('SHOT_OUT') + '/1-desktop.png').get_uri();
                const player = Gio.DBusExportedObject.wrapJSObject(`<node>
                    <interface name="org.mpris.MediaPlayer2.Player">
                    <property name="CanPlay" type="b" access="read"/>
                    <property name="PlaybackStatus" type="s" access="read"/>
                    <property name="Metadata" type="a{sv}" access="read"/>
                    <method name="PlayPause"/><method name="Next"/>
                    </interface></node>`, {
                    CanPlay: true, PlaybackStatus: 'Playing',
                    Metadata: {'xesam:title': new GLib.Variant('s', 'Test title'),
                        'mpris:artUrl': new GLib.Variant('s', art)},
                    PlayPause() { calls.push('play'); },
                    Next() { calls.push('next'); },
                });
                player.export(Gio.DBus.session, '/org/mpris/MediaPlayer2');
                const owner = Gio.bus_own_name_on_connection(Gio.DBus.session,
                    'org.mpris.MediaPlayer2.WidgetTest', Gio.BusNameOwnerFlags.NONE, null, null);
                try {
                    for (let i = 0; i < 40 && !music.actor.visible; i++)
                        await wait(50);
                    const line = music.body.get_first_child();
                    const info = line?.get_last_child();
                    check(music.actor.visible && info?.get_first_child()?.text === 'Test title' &&
                        line.get_first_child().gicon?.get_file?.().get_uri() === art, 'Music title and local artwork');
                    for (const control of info?.get_last_child()?.get_children() ?? [])
                        control.emit('clicked', 1);
                    await wait(350);
                    check(calls.join() === 'play,next', 'Music sends both player commands');
                } finally {
                    Gio.bus_unown_name(owner);
                    player.unexport();
                }
                await wait(350);
                check(!music.actor.visible, 'Music hides on player exit');
                const task = body('today')?.get_first_child();
                if (task?.label)
                    task.emit('clicked', 1);
                const entry = body('sticky')?.get_last_child();
                entry?.set_text?.('Second draft');
                await wait(850);
                const read = path => new TextDecoder().decode(GLib.file_get_contents(root + path)[1]);
                check(read('/boards/demo.md').includes('[x] Check layout'), 'Today completes a due card');
                check(read('/sample.md') === 'Second draft', 'Sticky saves the selected note');
                hook.dashboard.setSharing(true);
                check([...host.live.values()].every(s => !s.card.actor.visible), 'sharing masks every card');
                hook.dashboard.setSharing(false);
            }
        }
        host.pause(true);
        await wait(200);
        host.pause(false);
        await wait(600);
        check([...host.live.values()].every(s => !s.failed), 'resume after idle');
        removeAll();
    }
    async function openTab() {
        const home = globalThis.__isleHomeTest;
        for (let n = 0; n < 16 && !home?.openHome(); n++)
            await wait(750);
        await wait(1200);
        const tab = home?.widgetTab();
        check(tab?.mapped && tab.get_previous_sibling()?.has_style_class_name('isle-tab-calendar'), 'Widgets beside Calendar');
        tab?.emit('clicked', 1);
        return tab;
    }
    const tab = await openTab();
    await settled();
    check(host.gallery.root?.mapped && !host.gallery.page?.stop, 'gallery opened and settled');
    await shot('tab-gallery');
    tab?.emit('clicked', 1);
    await settled();
    check(!host.gallery.root, 'button closes gallery');
    tab?.emit('clicked', 1);
    await settled();
    const keyboard = globalThis._shotTestDevices[0];
    for (const state of [Clutter.KeyState.PRESSED, Clutter.KeyState.RELEASED])
        keyboard.notify_keyval(GLib.get_monotonic_time(), Clutter.KEY_Escape, state);
    await settled();
    await wait(450);
    await settled();
    check(!host.gallery.root, 'Escape closes gallery');
    const pointer = globalThis._shotTestDevices[1];
    const click = async (x, y) => {
        pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
        await wait(140);
        for (const state of [Clutter.ButtonState.PRESSED, Clutter.ButtonState.RELEASED]) {
            pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, state);
            await wait(100);
        }
        await settled();
    };
    const press = actor => {
        const [x, y] = actor.get_transformed_position();
        return click(x + actor.width / 2, y + actor.height / 2);
    };
    await press(tab);
    check(host.gallery.root?.mapped, 'pointer opens gallery');
    await click(30, global.stage.height / 2);
    check(!host.gallery.root, 'outside click closes gallery');
    await press(tab.get_previous_sibling());
    const controller = Main.extensionManager.lookup('isle@zickrian.github.io').stateObj._controller;
    check(controller._expanded.page.name === 'calendar', 'Calendar still opens');
    Main.screenShield.lock(false);
    await wait(7000);
    check(!globalThis.__deskwidgetsTest && !globalThis.__isleHomeTest, 'disabled on lock');
    Main.screenShield.deactivate(false);
    await wait(9000);
    await openTab();
    await wait(1000);
    check(globalThis.__deskwidgetsTest?.widgets.gallery.root?.mapped, 'gallery reopens after unlock');
    globalThis.__deskwidgetsTest?.widgets.gallery.close(true);
}
