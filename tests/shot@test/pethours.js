// SPDX-License-Identifier: GPL-3.0-or-later
// The real routine, hour by hour, in a room with all its furniture; and what you do at the card it is on.
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {home, state} from './pet.js';
import {rectOf} from './cat.js';

const DAY = 24 * 3600_000;

async function furnished(t, types) {
    const h = await home(t), {widgets, _settings: S} = Main.extensionManager.lookup('deskwidgets@local').stateObj, life = h.T._life;
    for (const id of [...widgets.items.keys()])
        widgets.remove(id);
    S.set_string('positions', JSON.stringify(Object.fromEntries(types.map((type, i) =>
        [widgets.add(widgets.catalog.get(type), 'small'), {x: 420 + i % 4 * 300, y: 160 + Math.floor(i / 4) * 300}]))));
    await t.wait(1500);
    await h.until(() => life._seats()?.length === types.length);
    return {...h, life, widgets, wall: type => life._room.walls.find(w => w.type === type)};
}

export async function pethours(t) {
    const {check, T, until, life, day} = await furnished(t, ['bed', 'box', 'sill', 'post', 'bowl', 'clock', 'yarn']), {cat: c} = T;
    const midnight = day - 9 * 3600_000, places = new Set();
    let at = midnight + 7 * 3600_000;
    // on the bed already, with its back to you for a good while: that ends when it is time to sleep
    const bed = life._seats().find(({type}) => type === 'bed');
    c.live(bed, life._room);
    await until(() => c.available && c.desk.seat?.id === bed.id && c.perch.sunk === 0);
    life._act.run([{turn: Math.PI, wait: 60}], bed);
    life.clock = () => new Date(at);
    const does = [];
    // every other stay is enough to see it live by the clock
    for (let i = 0; at < midnight + DAY && i < 14; i++) {
        life.again();
        const {what, place, to} = life.is, ok = await until(() => c.available && c.desk.seat?.id === place && c.perch.sunk === 0, 60);
        does.push(`${new Date(at).getHours()}h ${what} at the ${c.desk.seat?.type}`);
        places.add(place);
        if (!ok)
            check(false, `where its day wants it (${does.at(-1)}, ${state()})`);
        if (['nap', 'sleep'].includes(what))
            check(await until(() => c.perch.held === 'sleep' && !life._act.on, 100), `asleep, after what comes before (${does.at(-1)}, ${state()})`);
        at = Math.max(to + 60_000, at + 80 * 60_000);
    }
    t.note(`info ${does.join(', ')}`);
    check(places.size >= 4 && ['eat', 'explore', 'nap', 'sleep'].every(what => does.some(d => d.includes(what))), `a day with everything in it, in ${places.size} places`);
}

export async function pethands(t) {
    const {check, T, until, life, wall, widgets, click, to} = await furnished(t, ['music', 'yarn', 'clock']), {cat: c} = T;
    const sits = async type => {
        const seat = life._seats().find(s => s.type === type);
        life._act.stop();
        life.is = {...life.is, what: 'explore', place: seat.id};
        c.live({...seat, left: wall(type).x}, life._room);
        await until(() => c.available && c.desk.seat?.id === seat.id && c.perch.sunk === 0);
    };
    // the music starts while it is there
    await sits('music');
    let playing = null;
    Object.defineProperty(wall('music').card, 'feel', {value: () => playing, configurable: true});
    playing = 'playing';
    life._beat({chance: 0.1, n: 1});
    check(await until(() => c.perch.move === 'sway', 30), `the music starts: it sways to it (${c.perch.move})`);

    // "throw it?" and you do
    await sits('yarn');
    T._settings.set_string('invited', '');
    const seat = c.desk.seat, {toy} = wall('yarn').card;
    check(life._invite(seat), 'it asks for a game');
    const buttons = a => [a, ...a.get_children().flatMap(buttons)], take = buttons(wall('yarn').card.actor).find(a => a.label === 'Take it out');
    const [a, b, x, y] = rectOf(take);
    await click((a + x) / 2, (b + y) / 2);
    check(await until(() => toy.out && T._visit, 30), 'you take the ball: it comes to play');
    let moved = false;
    for (let i = 0; i < 15; i++, await t.wait(150))
        moved ||= !!life._yielded;
    check(!moved, 'and does not look for another card because of it');
    toy.putBack();
    check(await until(() => !T._visit && c.available && c.desk.seat?.id === seat.id), `the ball is back, and so is it (${c.desk.seat?.type})`);

    // a card made anew, again and again, always comes back with something on it
    const {id} = wall('clock'), words = a => [a.text, ...a.get_children().flatMap(words)].filter(Boolean);
    for (let i = 0; i < 4; i++) {
        T._life._act.stop();
        widgets.mount(widgets.items.get(id), false);
        await t.wait(900);
        const now = words(wall('clock')?.card.actor ?? widgets.live.get(id).card.actor);
        check(now.some(w => /^\d\d:\d\d$/.test(w)), `the clock made anew shows the time (${now})`);
    }

    // any other card you use, it leaves to you
    await sits('clock');
    const w = wall('clock');
    await click(w.x + w.width / 2, w.y + w.height - 20);
    check(await until(() => c.available && c.desk.seat?.type !== 'clock', 60), 'you use its card: it moves over');
    to(600, 1700);
}
