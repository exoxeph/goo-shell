// SPDX-License-Identifier: GPL-3.0-or-later
// A day of the cat for a film: petday1 to petday4, one after the other. It moves SLOW times slower than it does and every
// picture has its time in frames.txt, so that tools/cat/film.sh can play them at full speed.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {home} from './pet.js';

const SLOW = 8, AREA = [300, 140, 2400, 1350], X = 420 / 2 - 20, Y = 170, STEP = [225, 285];
const ROOM = ['bed', 'clock', 'box', 'sill', 'weather', 'bowl', 'sticky', 'post', 'yarn', 'music'];
// hour, where, what for, how things are there, seconds of film
const DAY = [
    [[7.9, 'bowl', 'eat', null, 4.5], [8.6, 'clock', 'explore', null, 5], [9.4, 'weather', 'explore', 'rain', 6.5]],
    [[10.7, 'sill', 'explore', null, 5.5], [13.2, 'bed', 'nap', null, 8]],
    [[16, 'sticky', 'explore', null, 7.5], [17.2, 'music', 'explore', 'playing', 5], [18.2, 'post', 'play', null, 5]],
    [[18.8, 'yarn', 'play', null, 12], [20.5, 'box', 'explore', null, 5.5], [23.4, 'bed', 'sleep', null, 6]],
];

async function film({note, wait}, scenes, before) {
    const quirks = await import(Main.extensionManager.lookup('goocat@local').dir.get_child('quirks.js').get_uri());
    const {T, check, until} = await home({note, wait}), {cat: c, _life: life} = T, {widgets, _settings: S, _grid: grid} = Main.extensionManager.lookup('deskwidgets@local').stateObj;
    for (const id of [...widgets.items.keys()])
        widgets.remove(id);
    const places = {}, True = Date, real = GLib.DateTime.new_now_local;
    ROOM.forEach((type, i) => (places[widgets.add(widgets.catalog.get(type), 'small')] = {x: X + i % 5 * STEP[0], y: Y + Math.floor(i / 5) * STEP[1]}));
    S.set_string('positions', JSON.stringify(places));
    const stop = () => ['look', 'home', 'day', 'beat', 'arrive', 'used'].forEach(name => life._stop(name));
    let hour = scenes[0][0];
    const at = () => new True(2026, 11, 28, 0, Math.round(hour * 60)).getTime();
    globalThis.Date = class extends True {
        constructor(...a) {
            super(...a.length ? a : [at()]);
        }
    };
    GLib.DateTime.new_now_local = () => GLib.DateTime.new_from_unix_local(at() / 1000);
    await wait(3500);
    // where the part before this one left it
    stop();
    life._act.stop();
    const was = life._seats().find(s => s.type === before);
    c.live(was, life._room);
    await until(() => c.available && c.desk.seat?.id === was.id && c.perch.sunk === 0);
    c.hold(before === 'bed' ? 'sleep' : 'sit');
    await wait(1200);
    const {perch} = c.desk, tick = perch.tick.bind(perch), later = life._act._later.bind(life._act);
    perch.tick = dt => tick(dt / SLOW);
    life._act._later = seconds => later(seconds * SLOW);
    const out = GLib.getenv('SHOT_OUT'), times = [], saving = new Set();
    let n = 0, played = 0, from = 0;     // seconds of film before this scene, when it began
    const snap = async scene => {
        const file = Gio.File.new_for_path(`${out}/f${String(n).padStart(5, '0')}.png`), stream = file.replace(null, false, Gio.FileCreateFlags.NONE, null);
        times.push(`${n++} ${(played + (GLib.get_monotonic_time() - from) / 1e6 / SLOW).toFixed(4)} ${scene}`);
        const saved = new Promise(done => new Shell.Screenshot().screenshot_area(...AREA, stream, (s, r) => {
            s.screenshot_area_finish(r);
            stream.close(null);
            saving.delete(saved);
            done();
        }));
        // packing a picture takes much longer than taking it
        saving.add(saved);
        await wait(1000 / 30 * SLOW - 4);
        while (saving.size >= 5)
            await Promise.race(saving);
    };
    for (const [time, type, what, feel, seconds] of scenes) {
        hour = time;
        await Promise.all(saving);
        for (const id of [...widgets.items.keys()])
            ['clock', 'sill'].includes(widgets.items.get(id).type) && widgets.mount(widgets.items.get(id), false);
        await until(() => [...widgets.live.values()].every(({card}) => card));
        // the cards rest after a minute without anyone at the keyboard, as there is none here
        grid._paused = false;
        grid._layer._sync();
        await wait(500);
        life._act.stop();
        stop();
        const seat = life._seats().find(s => s.type === type);
        check(!!seat, `a seat at the ${type}`);
        life.is = {...life.is, what, mood: 'curious', key: `film.${time}`, place: seat.id};
        seat.feel = feel;
        life._act.stop();
        from = GLib.get_monotonic_time();
        c.live(seat, life._room);
        life._comes(seat, true);
        if (type === 'yarn')
            life._steps = quirks.INVITE;
        while (GLib.get_monotonic_time() - from < seconds * SLOW * 1e6)
            await snap(time);
        played += (GLib.get_monotonic_time() - from) / 1e6 / SLOW;
        stop();
    }
    await Promise.all(saving);
    globalThis.Date = True;
    GLib.DateTime.new_now_local = real;
    GLib.file_set_contents(`${out}/frames.txt`, times.join('\n'));
    note(`info ${n} pictures`);
}
export const [petday1, petday2, petday3, petday4] = DAY.map((scenes, i) => t => film(t, scenes, DAY.at(i - 1).at(-1)[1]));
