// SPDX-License-Identifier: GPL-3.0-or-later
// Every widget in every size, in each look (SHOT_FACES=terminal,clock: only those), with made-up songs, notes and boards: does all of it fit, and what does it look like.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {pretend} from './projects.js';

const TYPES = ['clock', 'weather', 'music', 'today', 'sticky', 'calendar', 'github', 'projects', 'system', 'wifi', 'updates', 'focus',
    'bed', 'box', 'bowl', 'post', 'yarn', 'sill'];

/** A player on the bus that plays one song. */
export function player() {
    const cover = Gio.File.new_for_path(`${GLib.getenv('SHOT_OUT')}/1-desktop.png`).get_uri();
    const calls = [], from = GLib.get_monotonic_time() - 98e6;
    const song = Gio.DBusExportedObject.wrapJSObject(`<node><interface name="org.mpris.MediaPlayer2.Player">
        <property name="CanGoPrevious" type="b" access="read"/><property name="CanGoNext" type="b" access="read"/>
        <property name="PlaybackStatus" type="s" access="read"/><property name="Metadata" type="a{sv}" access="read"/>
        <property name="Position" type="x" access="read"/><property name="Rate" type="d" access="read"/>
        <method name="PlayPause"/><method name="Next"/><method name="Previous"/></interface></node>`, {
        CanGoPrevious: true, CanGoNext: true, PlaybackStatus: 'Playing', Rate: 1, get Position() {
            return GLib.get_monotonic_time() - from;
        }, Metadata: {'xesam:title': new GLib.Variant('s', 'Night tide'), 'xesam:artist': new GLib.Variant('as', ['Coastal sketches']),
            'xesam:album': new GLib.Variant('s', 'Harbour lights'), 'mpris:length': new GLib.Variant('x', 232e6), 'mpris:artUrl': new GLib.Variant('s', cover)},
        PlayPause: () => calls.push('play'), Next: () => calls.push('next'), Previous: () => calls.push('back'),
    });
    song.export(Gio.DBus.session, '/org/mpris/MediaPlayer2');
    const name = Gio.bus_own_name_on_connection(Gio.DBus.session, 'org.mpris.MediaPlayer2.WidgetTest', Gio.BusNameOwnerFlags.NONE, null, null);
    return {calls, stop() {
        Gio.bus_unown_name(name);
        song.unexport();
    }};
}

/** A year on GitHub of nobody. */
function days() {
    const pulse = Main.extensionManager.lookup('codepulse@local')?.stateObj;
    if (!pulse)
        return;
    pretend();
    const weeks = Array.from({length: 53}, (_, w) => Array.from({length: 7}, (_, d) => ({level: Math.max(0, Math.round(4 * Math.sin(w * 1.7 + d * d) * Math.cos(w / 9)))})));
    pulse._publishWidget = function () {
        for (const tell of this._widgetListeners)
            tell({reviews: [], failures: [], error: false, days: {weeks, total: 1284, current: 12}});
    };
}

/** Notes and boards of nobody. */
export function papers(dashboard) {
    const root = `${GLib.getenv('SHOT_OUT')}/papers`, day = GLib.DateTime.new_now_local();
    dashboard.setNotesDir(root);
    GLib.mkdir_with_parents(`${root}/boards`, 0o700);
    const on = n => `@{${day.add_days(n).format('%F')}}`;
    GLib.file_set_contents(`${root}/boards/home.md`, `## Todo\n- [ ] Fix the login redirect ${on(0)}\n- [ ] Answer the two reviews ${on(0)}\n` +
        `- [ ] Write the release notes for everyone who asked about them last week ${on(1)}\n- [ ] Water the plants ${on(-1)}\n\n## Done\n- [x] Book the dentist ${on(0)}\n`);
    GLib.file_set_contents(`${root}/shopping.md`, '# Shopping\n- [ ] milk\n- [x] bread\n- [ ] tea\n\nThe good olive oil, if they have it.\n');
    GLib.file_set_contents(`${root}/ideas.md`, 'A lamp that dims when the film starts\n');
}

export async function faces({note, wait, shot}) {
    const check = (ok, name) => note((ok ? 'PASS ' : 'FAIL ') + name);
    const {looks, widgets: host, dashboard} = globalThis.__deskwidgetsTest, prefs = host.preferences;
    const {sizeOf, GAP} = await import(host.root.get_parent().resolve_relative_path('host/sizes.js').get_uri());
    const {SKINS, ORIGINAL} = await import(host.root.get_parent().resolve_relative_path('looks/skins.js').get_uri());
    const {tokens} = await import(host.root.get_parent().resolve_relative_path('looks/tokens.js').get_uri());
    const s = St.ThemeContext.get_for_stage(global.stage).scale_factor;
    papers(dashboard);
    days();
    const song = player();
    prefs.set_string('widgets-place', 'wallpaper');
    const only = (GLib.getenv('SHOT_FACES') ?? '').split(',').filter(Boolean);
    const asked = TYPES.filter(type => only.includes(type)), types = (asked.length ? asked : TYPES).filter(type => host.catalog.has(type));
    const wanted = SKINS.map(([id]) => id).filter(id => id !== ORIGINAL), worn = wanted.filter(id => only.includes(id));
    const clear = async () => {
        [...host.live.keys()].forEach(id => host.remove(id));
        prefs.set_boolean('wifi-enabled', false);
        prefs.set_boolean('updates-enabled', false);
        await wait(600);
    };
    // what hangs out of its card, as [type, what, how far]
    const out = (card, type) => {
        const [x, y] = card.get_transformed_position(), [w, h] = card.get_transformed_size(), found = [];
        const walk = (actor, clipped) => {
            if (!actor.visible)
                return;
            const [ax, ay] = actor.get_transformed_position(), [aw, ah] = actor.get_transformed_size();
            const over = Math.max(x - ax, y - ay, ax + aw - x - w, ay + ah - y - h);
            // a line of type is higher than its letters
            if (over > (actor.text === undefined ? 1 : 16 * s) && !clipped)
                found.push(`${type}: ${actor.text ?? actor.style_class ?? actor.constructor.name} by ${Math.round(over / s)}`);
            actor.get_children().forEach(child => walk(child, clipped || actor instanceof St.ScrollView));
        };
        card.get_children().forEach(child => walk(child, false));
        return found;
    };
    for (const skin of worn.length ? worn : wanted) {
        await clear();
        looks.setLook({skin});
        await wait(1200);
        // not made yet
        if (!tokens(skin, '#ffffff'))
            continue;
        for (const size of ['small', 'medium', 'large']) {
            await clear();
            // rows of what fits
            const places = {};
            let x = 100, y = 60, row = 0, page = 1;
            const show = async () => {
                prefs.set_string('positions', JSON.stringify(places));
                // nobody touches this desktop: cards rest after a minute
                host.pause(false);
                await wait(size === 'small' ? 4500 : 2500);
                await shot(`faces-${skin}-${size}-${page++}`);
                for (const [id, {item, card, failed}] of host.live) {
                    if (failed || !card?.actor) {
                        check(false, `${skin} ${item.type} ${size} is there`);
                        continue;
                    }
                    const {actor} = card, want = sizeOf(item.type, size), found = out(actor, item.type);
                    check(Math.round(actor.width / s) === want.width && (!card.sheet || Math.round(actor.height / s) === want.height) && !found.length && card.sheet?.get_children().length !== 0 && card.body?.get_children().length !== 0,
                        `${skin} ${item.type} ${size}: ${Math.round(actor.width / s)}x${Math.round(actor.height / s)}${found.length ? `, out: ${found.join('; ')}` : ''} ${id ? '' : 'no id'}`);
                }
            };
            for (const type of types.filter(each => host.catalog.get(each).sizes.includes(size))) {
                const {width, height = 320} = sizeOf(type, size);
                if (x + width > 1900) {
                    [x, y, row] = [100, y + row + GAP, 0];
                }
                if (y + height > 1100) {
                    await show();
                    await clear();
                    [x, y, row] = [100, 60, 0];
                }
                places[host.add(host.catalog.get(type), size, type === 'sticky' && size !== 'medium' ? {note: 'shopping.md'} : {})] = {x, y};
                x += width + GAP;
                row = Math.max(row, height);
            }
            await show();
        }
    }
    song.stop();
}

/** The places around the widgets in a look (SHOT_FACES=smoke): moved, in the gallery, in Isle Home, in the wallpaper picker; and a widget
 *  somebody wrote. */
export async function dressed({note, wait, shot}) {
    const check = (ok, name) => note((ok ? 'PASS ' : 'FAIL ') + name);
    const {looks, widgets: host, dashboard} = globalThis.__deskwidgetsTest, skin = GLib.getenv('SHOT_FACES') || 'stealth';
    papers(dashboard);
    const folder = `${GLib.getenv('SHOT_OUT')}/fixtures/sample`;
    GLib.mkdir_with_parents(folder, 0o700);
    GLib.file_set_contents(`${folder}/widget.json`, JSON.stringify({api: 1, id: 'sample', name: 'Sample', icon: 'starred-symbolic', kind: 'text', sizes: ['small']}));
    GLib.file_set_contents(`${folder}/run`, "#!/bin/sh\nprintf 'Tea in 4 minutes'\n");
    Gio.File.new_for_path(`${folder}/run`).set_attribute_uint32('unix::mode', 0o700, 0, null);
    host.userRoot = Gio.File.new_for_path(folder).get_parent();
    host.gallery.open();
    host.approvals.set('sample', host.catalog.get('sample').version);
    host.gallery.close();
    await wait(1200);
    [...host.live.keys()].forEach(id => host.remove(id));
    looks.setLook({skin});
    await wait(1200);
    const places = {}, put = (type, size, x, y) => (places[host.add(host.catalog.get(type), size, {})] = {x, y});
    put('clock', 'medium', 200, 700);
    put('today', 'medium', 524, 700);
    put('bed', 'small', 848, 700);
    put('sample', 'small', 1064, 700);
    host.preferences.set_string('positions', JSON.stringify(places));
    await wait(1500);
    const {grid} = host;
    grid.edit(true);
    await wait(700);
    await shot(`dressed-${skin}-edit`);
    const [first] = grid._items.values(), where = {...first.pos};
    grid._area && grid._place(first, {x: 211, y: 404}, true);
    check(first.pos.x === 200, `snaps to its neighbour's edge: ${JSON.stringify([where, first.pos])}`);
    grid.edit(false);
    await wait(500);
    check([...host.live.values()].every(({failed}) => !failed), 'all of them there');
    host.gallery.open('clock');
    await wait(1800);
    await shot(`dressed-${skin}-gallery`);
    host.gallery.close();
    await wait(1200);
    looks.picker.open();
    await wait(3500);
    await shot(`dressed-${skin}-picker`);
    looks.picker.close();
    await wait(1200);
    const home = globalThis.__isleHomeTest;
    for (let n = 0; n < 16 && !home?.openHome(); n++)
        await wait(400);
    await wait(1500);
    home?.widgetTab()?.emit('clicked', 1);
    await wait(2000);
    await shot(`dressed-${skin}-home`);
    host.gallery.close();
    await wait(1500);
}
