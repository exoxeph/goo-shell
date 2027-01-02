// SPDX-License-Identifier: GPL-3.0-or-later
// The cat at home on the desktop: where it sits, windows over it, other wallpapers, an errand, a lock, and never two of it.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {begin, rectOf, windows} from './cat.js';

const cat = () => globalThis.__goocatTest;
const desk = () => Main.extensionManager.lookup('deskwidgets@local').stateObj;
const all = actor => [actor, ...actor.get_children().flatMap(all)];

/** Every cat there is to be seen right now, wherever. */
export function seen() {
    const T = cat(), homes = [T?.cat.bar, T?.cat.desk].filter(s => s?.figure?.actor.mapped && s.perch.sunk < 1);
    const guests = all(global.window_group).filter(a => a.name === 'gooCatGuest' && a.mapped && T._visit?.guest.sunk < 1);
    const trips = Main.layoutManager.uiGroup.get_children().filter(a => a.name === 'gooCatTrip' && T._trip?.figure.perch.sunk < 1);
    return homes.length + guests.length + trips.length;
}

/** Where it is and what it waits for, in one line. */
export const state = () => {
    const {cat: c, _life: l} = cat(), p = c.perch, d = c.desk;
    return JSON.stringify({on: c.on, out: c._out, moving: c._moving, trip: d.out, seat: d.seat?.type, want: d._want?.type, held: p.held, move: p.move, still: p.still, sunk: p.sunk, blend: p._blend,
        yaw: [p._yaw, p._side], look: [p._look, p._want], hold: p._hold, mapped: d.figure?.actor.mapped, ticks: d.figure?.busy, why: [...d._why], act: l._act.on, is: l.is, timers: [...l._timers.keys()]});
};

// looks at every frame from now on
export function watch() {
    let most = 0, none = 0, frames = 0;
    const id = global.stage.connect('before-paint', () => {
        const n = seen();
        frames++;
        most = Math.max(most, n);
        none += n === 0;
    });
    return {get most() { return most; }, get none() { return none; }, get frames() { return frames; }, end: () => global.stage.disconnect(id)};
}

export async function home({note, wait}, hour = 9) {
    const t = await begin({note, wait}), T = cat(), until = async (ok, tries = 100) => {
        for (let i = 0; i < tries && !ok(); i++)
            await wait(150);
        return !!ok();
    };
    // the same morning for every run
    const start = Date.now(), day = new Date(2026, 11, 28, hour).getTime();
    T._life.clock = () => new Date(day + Date.now() - start);
    T._settings.set_boolean('desktop', true);
    await until(() => T.cat.on === 'desk' && T.cat.available);
    return {...t, T, until, day};
}

export async function pethome({note, wait, shot}) {
    const {check, T, until, click, to} = await home({note, wait}), {cat: c} = T, eye = watch();
    check(c.on === 'desk' && c.available, `it lives on the desktop (${c.on}, ${JSON.stringify(c.desk.seat)})`);
    const feet = () => {
        const [a, , b, y] = rectOf(c.hit);
        return [(a + b) / 2, y];
    };
    const wall = () => desk().room().walls.find(({id}) => id === c.desk.seat.id);
    const {seat} = c.desk;
    const w = wall();
    check(seat.on !== 'top' || Math.abs(feet()[1] - w.y - w.top) < 12, `on top of ${seat.type} (${feet().map(Math.round)}, card ${[w.x, w.y + w.top].map(Math.round)})`);
    check(desk().room().walls.every(({id, x, y, width, height}) => id === seat.id || feet()[0] < x || feet()[0] > x + width || feet()[1] < y || feet()[1] - 60 > y + height), 'clear of the other cards');
    await wait(3000);
    await shot('deskcat-1-home');

    // the card under it is still a card
    const card = desk().widgets.grid._items.get(seat.id), under = [w.x + w.width - 30, w.y + w.height - 30];
    await click(...under, Clutter.BUTTON_SECONDARY);
    await wait(500);
    check(card.menu.isOpen, 'its card still takes clicks');
    card.menu.close();
    await wait(600);
    T._life._act.stop();
    await until(() => c.perch.still);
    const [a, b, x, y] = rectOf(c.hit);
    await click((a + x) / 2, (b + y) / 2);
    check(!!c.perch.move, `and so does the cat (${c.perch.move})`);
    await until(() => c.perch.still);
    await click((a + x) / 2, (b + y) / 2, Clutter.BUTTON_SECONDARY);
    await wait(600);
    check(T.menu?.isOpen, 'right click: its menu');
    await shot('deskcat-2-menu');
    T.menu.close();
    to(600, 1700);
    await wait(900);

    // a window over it: not at once, then it goes to the bar, or to another card in sight
    const [win] = await windows(wait, 1);
    win.set_maximize_flags ? win.maximize() : win.maximize(Meta.MaximizeFlags.BOTH);
    await wait(2000);
    check(c.on === 'desk', 'a window over it: it waits a little');
    check(await until(() => c.on === 'bar' && c.available), 'then it is on the bar');
    await wait(1500);
    await shot('deskcat-3-covered');
    win.minimize();
    check(await until(() => c.on === 'desk' && c.available), `the desktop is back, and so is it (${c.desk.seat?.type})`);
    check(c.desk.seat?.id === seat.id, `where it was (${seat.type}, ${state()}, ${T._life._seats().map(({type, on}) => `${type} ${on}`)})`);
    win.delete(global.get_current_time());
    await wait(500);

    // full screen, overview, pictures
    Main.overview.show();
    await wait(1200);
    check(!c.hit.mapped, 'not in the overview');
    Main.overview.hide();
    check(await until(() => c.hit.mapped && c.on === 'desk'), 'back after it');
    T._settings.set_boolean('in-pictures', false);
    let shown = false;
    const look = global.stage.connect('before-paint', () => (shown ||= c.hit.mapped));
    await new Promise(done => new Shell.Screenshot().screenshot(false, Gio.MemoryOutputStream.new_resizable(), () => done()));
    global.stage.disconnect(look);
    check(!shown, 'not there while a program takes a picture');
    T._settings.set_boolean('in-pictures', true);
    check(await until(() => c.hit.mapped), 'and there again');

    // the dashboard borrows the cards
    desk().dashboard.open();
    await wait(1200);
    for (let i = 0; i < 6 && !desk().widgets.grid.docked; i++) {
        desk().dashboard.page(i);
        await wait(700);
    }
    check(desk().widgets.grid.docked && !c.hit?.mapped, 'its cards are in the dashboard: not to be seen');
    desk().dashboard.close();
    check(await until(() => c.available), `and home after it (${c.on})`);

    // you use the card it is on
    T._life._act.stop();
    const busy = c.desk.seat, {x: bx, y: by, height: bh} = wall();
    await click(bx + 30, by + bh - 24);
    check(await until(() => c.available && c.desk.seat?.id !== busy.id, 60) || T._life._seats().length < 2, `you use its card: it moves over (${busy.type} to ${c.desk.seat?.type})`);
    to(600, 1700);

    // moving widgets, taking its card away
    desk()._grid.edit(true);
    check(await until(() => c.on === 'bar' && c.available), 'out of the way while widgets are moved');
    desk()._grid.edit(false);
    check(await until(() => c.on === 'desk' && c.available), 'back after that');
    const gone = c.desk.seat.id, kind = desk().widgets.items.get(gone).type;
    desk().widgets.remove(gone);
    check(await until(() => c.available && c.desk.seat?.id !== gone), `its ${kind} is taken away: it moves ${state()}`);
    T._settings.set_boolean('desktop', false);
    check(await until(() => c.on === 'bar' && c.available), 'its Desktop switch off: it lives on the bar');
    T._settings.set_boolean('desktop', true);
    check(await until(() => c.on === 'desk' && c.available), 'and on: on the desktop');
    Main.extensionManager.disableExtension('deskwidgets@local');
    // GNOME starts what was switched on later again with it, the cat too
    check(await until(() => cat()?.cat.on === 'bar' && cat().cat.available, 140), 'no widgets add-on: on the bar');
    eye.end();
    check(eye.most === 1 && eye.frames > 300, `one cat at the most in ${eye.frames} frames (${eye.most})`);
}

// out on errands, from the desktop, and a lock
export async function petout({note, wait, shot}) {
    const {check, T, until, click} = await home({note, wait}), {cat: c} = T, eye = watch(), {seat} = c.desk;
    T.tell('due', {text: 'Due now: Call Ana'});
    check(await until(() => T._trip) && c.desk.perch.held === 'gone', 'a card falls due: it leaves for the island');
    await until(() => T._trip?.note.opacity === 255);
    T._trip.end();
    check(await until(() => c.available && c.desk.seat?.id === seat.id), 'and comes back to its place');
    const tour = Main.extensionManager.lookup('goo-shell@local').stateObj.tools.tour;
    tour.open();
    check(await until(() => tour._figure), 'it stands on the tour');
    tour.close();
    check(await until(() => c.available), 'home after it');

    // the ball
    const {widgets} = desk();
    if (![...widgets.items.values()].some(({type}) => type === 'yarn'))
        widgets.add(widgets.catalog.get('yarn'), 'small');
    await until(() => [...widgets.live.values()].some(({card}) => card?.toy));
    const slot = [...widgets.live.values()].find(({card}) => card?.toy);
    await until(() => slot.card.actor.mapped);
    await wait(1500);
    await until(() => c.available);
    slot.card.toy.take();
    check(await until(() => T._visit), `the ball is thrown: it comes (${c.on})`);
    await wait(1500);
    await shot('deskcat-4-ball');
    slot.card.toy.putBack();
    check(await until(() => !T._visit && c.available), 'the ball is put back: it goes home');

    // it asks you, twice a day at most, and plays alone when you do not
    const place = desk().room().walls.find(({type}) => type === 'yarn');
    T._life._act.stop();
    const seats = T._life._seats(), there = seats.find(({id}) => id === place.id);
    check(!!there, `there is a seat by the yarn (${seats.map(({type, on}) => `${type} ${on}`)})`);
    if (there) {
        T._settings.set_string('invited', '');
        T._life.is = {...T._life.is, what: 'play', place: there.id};
        there.left = place.x;
        c.live(there, T._life._room);
        T._life._stop('look');
        await until(() => c.available && c.desk.seat?.id === there.id && c.perch.still);
        check(T._life._invite(there), 'it asks for a game');
        await wait(2500);
        await shot('deskcat-5-invites');
        check(await until(() => !T._life._act.on, 140), 'and waits');
        // meanwhile the wallpaper's look changed: another card, another ball
        const toy = () => [...widgets.live.values()].find(({card}) => card?.toy)?.card.toy, old = slot.card.toy, {looks} = globalThis.__deskwidgetsTest;
        for (const skin of ['stealth', 'original']) {
            looks.setLook({skin});
            await wait(1500);
        }
        check(await until(() => toy() && toy() !== old && T._life._toy(there.id) === toy()), 'a new look, a new ball');
        // its card was gone for a moment: it may have gone where the hour wants it
        T._life.is = {...T._life.is, what: 'play', place: there.id};
        c.live(there, T._life._room);
        T._life._stop('look');
        await until(() => c.available && c.desk.seat?.id === there.id && c.perch.still);
        T._life._after('ignored', 1, () => T._life._alone(there.id));
        check(await until(() => T._visit), 'nobody plays: it takes the ball itself');
        T._visit.guest.leave();
        T._visit._clock.start();
        check(await until(() => c.available && !toy().out), 'and puts it back');
        check(T._life._invite(there) && T._settings.get_string('invited').endsWith(' 2'), 'a second time');
        T._life._act.stop();
        check(!T._life._invite(there), 'but not a third');
    }
    eye.end();
    check(eye.most === 1, `one cat at the most (${eye.most}, ${eye.frames} frames)`);
    void click;
}

export async function petlock({note, wait, shot}) {
    const {check, until} = await home({note, wait}, new Date().getHours()), old = cat();
    old._life.clock = () => new Date();
    old._life._decide();
    await until(() => old.cat.available && old.cat.perch.still, 60);
    const id = old.cat.desk.seat?.id;
    if (Main.screenShield._shortLightbox)
        Main.screenShield._shortLightbox.lightOn = () => {};
    Main.screenShield.lock(false);
    check(await until(() => !globalThis.__goocatTest), 'gone at the lock');
    await wait(3500);
    check(!all(global.stage).some(a => ['gooCat', 'gooCatGuest'].includes(a.name) || a.accessible_name === 'Cat'), 'nothing left on the lock screen');
    Main.screenShield.deactivate(false);
    check(await until(() => cat()?.cat.available && !cat()._mind.has('away'), 200), 'back after unlocking');
    check(cat().cat.desk.seat?.id === id, `in the same place (${cat().cat.on}, ${cat().cat.desk.seat?.type})`);
    check(Main.layoutManager.uiGroup.get_children().filter(a => a.name === 'gooCat').length === 1 && seen() === 1, 'and only one of it');
    await shot('deskcat-6-unlocked');

    // at rest nothing is drawn
    const T = cat(), {desk: stand} = T.cat;
    T._life._act.stop();
    T._life._stop('arrive');
    T._life._stop('beat');
    T._life._steps = null;
    T._life.rest();
    GLib.source_remove(stand._blink);
    stand._blink = 0;
    await until(() => stand.perch.still && !stand.figure.busy);
    await wait(400);
    const before = stand.figure.drawn;
    await wait(12000);
    check(stand.figure.drawn === before && !stand.figure.busy, `nothing drawn in 12 s at rest (${stand.figure.drawn - before})`);
    Main.extensionManager.disableExtension('goocat@local');
    await wait(1500);
    check(!all(global.stage).some(a => a.accessible_name === 'Cat'), 'switched off: nothing of it left');
}

// Other widgets with another wallpaper: it melts, and pours out in the new room.
export async function petswap({note, wait, shot}) {
    const {check, T, until} = await home({note, wait}), {cat: c} = T, eye = watch();
    const back = new Gio.Settings({schema_id: 'org.gnome.desktop.background'}), dir = Gio.File.new_for_path('/usr/share/backgrounds');
    const list = dir.enumerate_children('standard::name', 0, null), names = [];
    for (let info; (info = list.next_file(null));)
        if (/\.jpe?g$/.test(info.get_name()))
            names.push(dir.get_child(info.get_name()).get_uri());
    const {widgets} = desk(), S = widgets.preferences, [first] = names, was = S.get_string('widgets-owner'), before = new Set(widgets.items.keys());
    S.set_boolean('widgets-everywhere', false);
    const item = (id, type, x) => [{id, type, size: 'small', settings: Object.fromEntries(widgets.catalog.get(type).settings.map(o => [o.key, o.default]))}, {x, y: 420}];
    const rows = [item('t-clock', 'clock', 700), item('t-music', 'music', 1000)];
    const path = Gio.File.new_for_uri(first).get_path();
    S.set_string('wallpaper-widgets', JSON.stringify({...JSON.parse(S.get_string('wallpaper-widgets') || '{}'), [path]: {items: rows.map(([i]) => i),
        positions: Object.fromEntries(rows.map(([i, p]) => [i.id, p])), wifi: false, updates: false, boxes: []}}));
    for (const key of ['picture-uri', 'picture-uri-dark'])
        back.set_string(key, first);
    let floating = 0;
    const id = global.stage.connect('before-paint', () => {
        const {seat, perch} = c.desk, room = desk().room();
        // on nothing, for longer than it takes to melt
        const lost = c.on === 'desk' && seat && perch.held !== 'gone' && room && !room.walls.some(w => w.id === seat.id);
        floating = lost ? floating + 1 : floating > 45 ? floating : 0;
    });
    check(await until(() => c.available && c.desk.seat?.id.startsWith('t-'), 140), `in the new room (${c.on}, ${c.desk.seat?.id}; owner ${S.get_string('widgets-owner') !== was}, had ${before.size})`);
    global.stage.disconnect(id);
    check(floating <= 45, `it did not sit on air (${floating})`);
    check(await until(() => T._life._act.on && c.perch.move === 'sniff'), `and looks round there (${c.perch.move})`);
    await shot('deskcat-7-new-room');
    eye.end();
    check(eye.most === 1, `one cat at the most (${eye.most}, ${eye.frames} frames)`);
}

const HELD = {clock: 'ledge', box: 'boxed', today: 'loaf', calendar: 'loaf'};
const FEELS = {weather: ['rain', 'snow', 'sun', 'storm'], music: ['playing'], system: ['warm']};
async function room({note, wait, shot}, types, looks) {
    const t = await home({note, wait}), {check, T, until} = t, {cat: c, _life: life} = T, {widgets, _settings: S} = desk();
    for (const id of [...widgets.items.keys()])
        widgets.remove(id);
    const places = {};
    types.forEach((type, i) => (places[widgets.add(widgets.catalog.get(type), 'small')] = {x: 420 + i % 4 * 300, y: 160 + Math.floor(i / 4) * 300}));
    S.set_string('positions', JSON.stringify(places));
    await wait(1500);
    await until(() => widgets.live.size >= types.length && T._life._seats()?.length >= types.length, 20);
    await shot('room-0-empty');
    // how warm this computer is, or the weather out there, is not what is asked here
    for (const {card} of desk().room().walls)
        card && Object.defineProperty(card, 'feel', {value: () => null, configurable: true});
    // `when`: what it has to be doing for the picture
    const go = async (type, feel = null) => {
        const {what = 'explore', when, ms = 0} = looks[type] ?? {}, seat = life._seats().find(s => s.type === type);
        if (!seat)
            return check(false, `a seat at the ${type}`);
        life._act.stop();
        ['look', 'home', 'day', 'beat', 'arrive', 'used'].forEach(name => life._stop(name));
        life.is = {...life.is, what, mood: 'curious', key: `x.${type}`, place: seat.id};
        Object.assign(seat, {feel, left: desk().room().walls.find(({id}) => id === seat.id).x});
        const there = c.desk.place?.id === seat.id;
        c.live(seat, life._room);
        life._comes(seat, true);
        if (there)
            life._arrives();
        const name = type + (feel ? `, ${feel}` : ''), ok = await until(() => c.desk.seat?.id === seat.id && c.perch.sunk === 0, 40);
        check(ok && (what !== 'explore' || c.perch.held === (HELD[type] ?? c.perch.held)), `at the ${name} (${c.perch.held}${ok ? '' : ` ${state()}`})`);
        check(await until(() => when ? c.perch.move === when : life._act.on && (c.perch.move || c.perch._want.some(Boolean)), 40), `does its thing there (${c.perch.move ?? `looks ${c.perch._want}`})`);
        await wait(ms || 450);
        await shot(`room-${type}${feel ? `-${feel}` : ''}`);
        return true;
    };
    for (const type of types)
        for (const feel of FEELS[type] ?? [null])
            await go(type, feel);
    return {...t, go};
}

// Its furniture, and what it does at every widget: that it is in the pose for it, and a picture of each.
export async function petroom(t) {
    const {until, T} = await room(t, ['bed', 'box', 'sill', 'post', 'bowl', 'clock', 'yarn'],
        {bed: {what: 'nap', when: 'knead'}, box: {when: 'peek', ms: 1300}, sill: {when: 'gaze', ms: 1500}, post: {what: 'play', when: 'scratch'}, bowl: {what: 'eat', when: 'eat'}, clock: {when: 'pendulum', ms: 900}});
    // its bed is made anew with it in there, as by a change of its settings (cats.sh shows what that breaks)
    const {widgets} = desk(), {cat: c, _life: life} = T, seat = life._seats().find(({type}) => type === 'bed'), old = life._room.walls.find(({id}) => id === seat.id).card;
    c.live(seat, life._room);
    await until(() => c.available && c.desk.seat.id === seat.id);
    widgets.mount(widgets.items.get(seat.id), false);
    await until(() => c.available && c.desk._card && c.desk._card !== old);
    t.note(`${c.desk._card !== old && c.desk._front?.mapped ? 'PASS' : 'FAIL'} sits in the new one`);
}
export const petwork = t => room(t, ['weather', 'music', 'system', 'wifi', 'updates'], {});
export const petdesk = t => room(t, ['calendar', 'today', 'sticky', 'github'], {});
export {petday1, petday2, petday3, petday4} from './petday.js';
export {pethours, pethands} from './pethours.js';
