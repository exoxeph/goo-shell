// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
import Shell from 'gi://Shell';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

// GNOME counts in the screen's own pixels or in larger ones at 200%, depending on its version
const unit = () => St.ThemeContext.get_for_stage(global.stage).scale_factor;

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
                let music = host.live.get(ids.get('music')).card;
                const says = () => music.body.get_first_child()?.text;
                check(music.actor.visible && says() === 'No music playing', 'Music shows without a player');
                const calls = [];
                const art = Gio.File.new_for_path(GLib.getenv('SHOT_OUT') + '/1-desktop.png').get_uri();
                // no sound server here: a stand-in prints what GStreamer would
                globalThis.__gooSpectrumTest = ['sh', '-c', 'while :; do echo "spectrum, magnitude=(float){ ' +
                    Array.from({length: 64}, (_, i) => Math.round(-22 - 30 * Math.abs(Math.sin(i / 5)))).join(', ') +
                    ' };"; sleep 0.05; done'];
                const bars = () => {
                    const all = [];
                    const walk = a => {
                        if (a.style_class === 'dw-bar-level')
                            all.push(a);
                        a.get_children().forEach(walk);
                    };
                    walk(music.body);
                    return all;
                };
                const player = Gio.DBusExportedObject.wrapJSObject(`<node>
                    <interface name="org.mpris.MediaPlayer2.Player">
                    <property name="CanPlay" type="b" access="read"/>
                    <property name="CanGoPrevious" type="b" access="read"/>
                    <method name="Previous"/>
                    <property name="PlaybackStatus" type="s" access="read"/>
                    <property name="Metadata" type="a{sv}" access="read"/>
                    <method name="PlayPause"/><method name="Next"/>
                    </interface></node>`, {
                    CanPlay: true, CanGoPrevious: true, PlaybackStatus: 'Playing',
                    Previous() {},
                    Metadata: {'xesam:title': new GLib.Variant('s', 'Test title'),
                        'mpris:artUrl': new GLib.Variant('s', art)},
                    PlayPause() { calls.push('play'); },
                    Next() { calls.push('next'); },
                });
                player.export(Gio.DBus.session, '/org/mpris/MediaPlayer2');
                const owner = Gio.bus_own_name_on_connection(Gio.DBus.session,
                    'org.mpris.MediaPlayer2.WidgetTest', Gio.BusNameOwnerFlags.NONE, null, null);
                try {
                    for (let i = 0; i < 40 && says() === 'No music playing'; i++)
                        await wait(50);
                    const line = music.body.get_first_child();
                    let info = line?.get_last_child();
                    check(music.actor.visible && info?.get_first_child()?.text === 'Test title' &&
                        line.get_first_child().gicon?.get_file?.().get_uri() === art, 'Music title and local artwork');
                    await wait(500);
                    check(bars().length === 56 && bars().some(b => b.scale_y > 0.5), 'the visualiser follows the sound');
                    await shot('music');
                    for (const size of ['small', 'large', 'medium']) {
                        host.change(ids.get('music'), size, {});
                        await wait(900);
                        const card = host.live.get(ids.get('music')).card;
                        const inside = a => a.get_transformed_position()[0] + a.width <= card.actor.get_transformed_position()[0] + card.actor.width - 8 * unit();
                        const all = [];
                        const walk = a => { if (a.style_class === 'dw-bar-level') all.push(a); a.get_children().forEach(walk); };
                        walk(card.body);
                        check(all.length && all.every(inside) && card.actor.width === (size === 'small' ? 208 : 432) * unit(), 'the visualiser fits the ' + size + ' card');
                        if (size !== 'medium')
                            await shot('music-' + size);
                    }
                    music = host.live.get(ids.get('music')).card;
                    await wait(300);
                    info = music.body.get_first_child()?.get_last_child();
                    for (const control of info?.get_last_child()?.get_children() ?? [])
                        control.emit('clicked', 1);
                    await wait(350);
                    check(calls.join() === 'play,next', 'Music sends both player commands');
                } finally {
                    Gio.bus_unown_name(owner);
                    player.unexport();
                }
                await wait(350);
                check(music.actor.visible && says() === 'No music playing', 'Music empties on player exit');
                delete globalThis.__gooSpectrumTest;
                const find = (actor, test) => !actor ? null : test(actor) ? actor
                    : actor.get_children().map(a => find(a, test)).find(Boolean);
                find(body('today'), a => a.style_class === 'dw-check')?.emit('clicked', 1);
                const entry = find(body('sticky'), a => a instanceof St.Entry);
                entry?.set_text?.('Second draft');
                await wait(850);
                const read = path => new TextDecoder().decode(GLib.file_get_contents(root + path)[1]);
                check(read('/boards/demo.md').includes('[x] Check layout'), 'Today completes a due card');
                check(read('/sample.md') === 'Second draft', 'Sticky saves the selected note');
                const slot = () => host.live.get(ids.get('today')).card;
                const before = slot().actor.height;
                const day = GLib.DateTime.new_now_local().format('%F');
                GLib.file_set_contents(root + '/boards/long.md', '## Doing\n' + Array.from({length: 30},
                    (_, i) => '- [/] Long card ' + (i + 1) + ' @{' + day + '} @@{23:59}').join('\n') + '\n');
                await wait(900);
                const view = body('today').get_first_child();
                const bar = view.vadjustment;
                check(slot().actor.height === before && bar.upper > bar.page_size * 3, 'Today scrolls instead of growing');
                bar.value = bar.upper - bar.page_size;
                GLib.file_set_contents(root + '/boards/other.md', '## Todo\n- [ ] Old @{2020-01-01}\n');
                await wait(900);
                note('scroll ' + bar.value + ' of ' + bar.upper + ', page ' + bar.page_size);
                check(bar.value > bar.page_size, 'Today keeps its place on refresh');
                bar.value = 0;
                await wait(300);
                await shot('today');
                // a sticky note with nothing picked shows the notes as cards
                const press = name => find(body('sticky'), a => a.label === name || a.accessible_name === name)?.emit('clicked', 1);
                host.change(ids.get('sticky'), 'medium', {note: ''});
                await wait(700);
                check(!!find(body('sticky'), a => a.accessible_name === 'Open sample.md'), 'Sticky shows notes as cards');
                await shot('sticky-wall');
                press('Open sample.md');
                await wait(900);
                const field = () => find(body('sticky'), a => a instanceof St.Entry);
                check(host.items.get(ids.get('sticky')).settings.note === 'sample.md' && field()?.get_text() === 'Second draft', 'Sticky opens the picked note');
                press('All notes');
                await wait(900);
                press('New note');
                await wait(1300);
                check(global.stage.get_key_focus() === field()?.clutter_text, 'a new sticky note is ready to type in');
                press('Text colour');
                press('Write in blue');
                const keys = globalThis._shotTestDevices[0];
                const tap = async symbol => {
                    for (const state of [Clutter.KeyState.PRESSED, Clutter.KeyState.RELEASED])
                        keys.notify_keyval(GLib.get_monotonic_time(), symbol, state);
                    await wait(70);
                };
                for (const ch of 'Hi') await tap(Clutter.unicode_to_keysym(ch.codePointAt(0)));
                await wait(900);
                const made = () => read('/' + host.items.get(ids.get('sticky')).settings.note);
                check(made() === '<span style="color:#80abff">Hi</span>', 'real key presses type in the chosen colour: ' + made());
                press('Text colour');
                press('Write in white');
                field().set_text('');
                press('Add checklist item');
                for (const ch of 'milk') await tap(Clutter.unicode_to_keysym(ch.codePointAt(0)));
                await tap(Clutter.KEY_Return);
                for (const ch of 'tea') await tap(Clutter.unicode_to_keysym(ch.codePointAt(0)));
                await wait(900);
                check(made() === '- [ ] milk\n- [ ] tea', 'Enter starts the next checklist item: ' + made());
                await tap(Clutter.KEY_Return);
                await tap(Clutter.KEY_Return);
                await tap(Clutter.KEY_Escape);
                await wait(900);
                check(!field().visible, 'Escape goes back to reading');
                press('Tick milk');
                await wait(700);
                check(made().startsWith('- [x] milk\n- [ ] tea'), 'ticking a box saves it: ' + made());
                press('Edit tea');
                await wait(300);
                for (const ch of 's') await tap(Clutter.unicode_to_keysym(ch.codePointAt(0)));
                await wait(900);
                check(made().includes('- [ ] teas'), 'a click on a line types at its end: ' + made());
                field().set_text('Call @{2030-01-05} @@{10:00}');
                press('Done writing');
                await wait(900);
                check(!!find(body('sticky'), a => a.text === '◷ 5 Jan 2030 10:00') &&
                    !find(body('sticky'), a => a.visible && a.mapped && a.text?.includes('@{')), 'reading view shows the date, not the tokens');
                await shot('sticky-ink');
                // eight dots have to fit the narrowest card
                host.change(ids.get('sticky'), 'small', host.items.get(ids.get('sticky')).settings);
                await wait(1000);
                const card = host.live.get(ids.get('sticky')).card.actor;
                press('Text colour');
                await wait(200);
                const last = find(body('sticky'), a => a.accessible_name === 'Write in blue');
                const right = last.get_transformed_position()[0] + last.width;
                note('small sticky ' + card.width + ' last dot ends ' + (right - card.get_transformed_position()[0]));
                check(card.width === 208 * unit() && right <= card.get_transformed_position()[0] + card.width - 8 * unit(), 'small Sticky fits its colours');
                await shot('sticky-small');
                press('Write in white');
                host.change(ids.get('sticky'), 'medium', host.items.get(ids.get('sticky')).settings);
                await wait(900);
                press('Write in white');
                const wheel = async actor => {
                    const mouse = globalThis._shotTestDevices[1];
                    const [x, y] = actor.get_transformed_position();
                    mouse.notify_absolute_motion(GLib.get_monotonic_time(), x + actor.width / 2, y + actor.height / 2);
                    await wait(200);
                    for (let i = 0; i < 6; i++) {
                        mouse.notify_discrete_scroll(GLib.get_monotonic_time(), Clutter.ScrollDirection.DOWN, Clutter.ScrollSource.WHEEL);
                        await wait(60);
                    }
                    await wait(400);
                };
                const list = () => find(body('today'), a => a.style_class === 'dw-list').get_parent();
                await wheel(list());
                check(list().vadjustment.value > 0, 'mouse wheel scrolls Today');
                const sticky = () => host.live.get(ids.get('sticky')).card;
                const height = sticky().actor.height;
                field().set_text(Array.from({length: 40}, (_, i) => 'Note line ' + (i + 1)).join('\n'));
                await wait(900);
                const pad = () => find(body('sticky'), a => a.style_class?.startsWith('dw-list')).get_parent();
                pad().vadjustment.value = 0;
                await wheel(pad());
                const [px, py] = pad().get_transformed_position();
                const hit = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, px + pad().width / 2, py + pad().height / 2);
                note('pad ' + [px, py, pad().width, pad().height, pad().vadjustment.value, pad().vadjustment.upper, pad().vadjustment.page_size] +
                    ' hit ' + hit + ' inside ' + pad().contains(hit));
                check(pad().vadjustment.value > 0, 'mouse wheel scrolls a long note');
                pad().vadjustment.value = pad().vadjustment.upper;
                check(sticky().actor.height === height && pad().vadjustment.upper > pad().height * 3 &&
                    pad().vadjustment.value + pad().vadjustment.page_size >= pad().vadjustment.upper - 1, 'long note scrolls inside the card');
                for (const name of ['long', 'other', 'demo'])
                    Gio.File.new_for_path(root + '/boards/' + name + '.md').delete(null);
                const tomorrow = GLib.DateTime.new_now_local().add_days(1).format('%F');
                GLib.file_set_contents(root + '/boards/goo-shell.md', '## Review\n- [ ] Check the widgets @{' + tomorrow + '} @@{15:00}\n');
                host.change(ids.get('today'), 'small', {});
                await wait(1200);
                const cut = [];
                const walk = a => {
                    if (a.style_class?.startsWith('dw-task-meta') && a.clutter_text.get_layout().is_ellipsized())
                        cut.push(a.text);
                    a.get_children().forEach(walk);
                };
                walk(body('today'));
                check(!cut.length && !!find(body('today'), a => a.text === 'goo-shell › Review'), 'small Today shows where a card is from ' + cut);
                await shot('today-small');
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
