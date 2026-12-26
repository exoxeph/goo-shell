// SPDX-License-Identifier: GPL-3.0-or-later
// The ball of yarn with a real pointer: out of the basket, thrown, off the walls, and the cat coming to play.
import Gio from 'gi://Gio';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {begin, rectOf} from './cat.js';

const desk = () => Main.extensionManager.lookup('deskwidgets@local').stateObj;
const ball = () => {
    const find = a => a.name === 'gooYarn' ? a : a.get_children().reduce((found, c) => found ?? find(c), null);
    return find(global.window_group);
};
const guest = () => {
    const find = a => a.name === 'gooCatGuest' ? a : a.get_children().reduce((found, c) => found ?? find(c), null);
    return find(global.window_group);
};
const middle = actor => {
    const [a, b, c, d] = rectOf(actor);
    return [(a + c) / 2, (b + d) / 2];
};

async function setup({note, wait}) {
    const t = await begin({note, wait}), {grid} = desk().widgets;
    for (const w of [...desk().widgets.items.keys()])
        if (desk().widgets.items.get(w).type === 'yarn')
            desk().widgets.remove(w);
    desk().widgets.add(desk().widgets.catalog.get('yarn'), 'medium');
    let card;
    for (let i = 0; i < 40 && !card?.actor.mapped; i++) {
        await wait(200);
        card = [...grid._items.values()].find(i => i.card.type === 'yarn');
    }
    await wait(800);
    const free = ({walls, scale} = grid.walls()) => {        // clear of every card: a round ball of 22, drawn at whole pixels
        const [x, y] = middle(ball()), r = 22 * scale - 1.5;
        return walls.every(w => Math.hypot(x - Math.max(w.x, Math.min(w.x + w.width, x)), y - Math.max(w.y, Math.min(w.y + w.height, y))) >= r);
    };
    async function throwTo(from, to, ms = 90) {
        t.to(...from);
        await wait(150);
        t.button(true);
        await wait(80);
        const n = 6;
        for (let i = 1; i <= n; i++) {
            t.to(from[0] + (to[0] - from[0]) * i / n, from[1] + (to[1] - from[1]) * i / n);
            await wait(ms / n);
        }
        t.button(false);
    }
    const rest = async (limit = 60) => {
        let was = null;
        for (let i = 0; i < limit; i++) {
            const at = middle(ball()).join();
            if (at === was)
                return true;
            was = at;
            await wait(250);
        }
        return false;
    };
    return {...t, grid, card, free, throwTo, rest, picture: () => {
        const find = a => a instanceof St.DrawingArea ? a : a.get_children().reduce((f, c) => f ?? find(c), null);
        return find(card.actor);
    }};
}

export async function yarn({note, wait, shot}) {
    const {check, grid, card, free, throwTo, rest, picture, to, button} = await setup({note, wait});
    globalThis.__goocatTest._set('coding', 'Busy');         // this part is about the ball alone
    globalThis.__goocatTest.cat.away('test', true);
    check(!!card && !ball(), 'the card is there, its ball in the basket');
    await shot('yarn-1-basket');

    const from = middle(picture()), area = grid.walls().room, mid = [area.x + area.width / 2, area.y + area.height * 0.75];
    await throwTo(from, mid);
    check(!!ball(), 'dragged out of the basket');
    let hits = 0, outside = 0, last = null, turns = 0;
    for (let i = 0; i < 60; i++) {
        const b = middle(ball());
        if (last && last[2] !== undefined && Math.sign(b[0] - last[0]) !== last[2] && Math.abs(b[0] - last[0]) > 2)
            turns++;
        outside += !free();
        last = [...b, last ? Math.sign(b[0] - last[0]) : undefined];
        hits++;
        await wait(33);
    }
    check(outside === 0, `never over a card while rolling (${hits} looks, ${turns} turns back)`);
    check(await rest(), 'it comes to rest');
    await shot('yarn-2-out');

    // hard at the nearest card
    const b = middle(ball()), walls = grid.walls().walls;
    const target = walls.map(w => [w.x + w.width / 2, w.y + w.height / 2]).sort((p, q) => Math.hypot(p[0] - b[0], p[1] - b[1]) - Math.hypot(q[0] - b[0], q[1] - b[1]))[0];
    const d = Math.hypot(target[0] - b[0], target[1] - b[1]);
    await throwTo(b, [b[0] + (target[0] - b[0]) / d * 160, b[1] + (target[1] - b[1]) / d * 160], 60);
    outside = 0;
    const path = [];
    for (let i = 0; i < 60; i++) {
        outside += !free();
        path.push(Math.hypot(middle(ball())[0] - target[0], middle(ball())[1] - target[1]));
        await wait(33);
    }
    const nearest = path.indexOf(Math.min(...path));
    check(outside === 0 && path.at(-1) > path[nearest] + 5, `it bounces off a card (${path.filter((_, i) => i % 6 === 0).map(Math.round)})`);
    await rest();

    // a card put on top of it moves it aside
    const other = [...grid._items.values()].find(i => i !== card && i.pos), was = {...other.pos}, at = middle(ball()), k = grid.walls().scale;
    const all = JSON.parse(desk()._settings.get_string('positions') || '{}');
    desk()._settings.set_string('positions', JSON.stringify({...all, [other.id]: {x: Math.round((at[0] - grid._area.x) / k - 60), y: Math.round((at[1] - grid._area.y) / k - 40)}}));
    await wait(600);
    check(free(), 'a card put on it pushes it out');
    desk()._settings.set_string('positions', JSON.stringify({...all, [other.id]: was}));
    await wait(400);

    // idle, dashboard, sharing, covered
    const place = middle(ball()).map(Math.round);
    grid.pause(true);
    await wait(400);
    check(!!ball()?.mapped && middle(ball()).map(Math.round).join() === place.join(), 'it stays put while you are away');
    grid.pause(false);
    grid.share(true);
    await wait(400);
    check(!ball(), 'not while you share your screen');
    grid.share(false);
    await wait(400);
    check(!!ball() && middle(ball()).map(Math.round).join() === place.join(), 'and back where it was');
    let frames = 0;
    const clock = ball().get_children().map(a => a.connect('repaint', () => frames++)), view = global.stage.connect('after-paint', () => frames++);
    to(600, 1900);
    await wait(1500);
    frames = 0;
    await wait(3000);
    note(`info ${frames} paints of anything in 3 s at rest`);
    clock.forEach((id, i) => ball().get_children()[i].disconnect(id));
    global.stage.disconnect(view);
    const board = desk().dashboard;
    board.open();
    await wait(1200);
    for (let i = 0; i < 6 && !grid.docked; i++) {
        board.page(i);
        await wait(700);
    }
    check(grid.docked && !ball(), 'the cards moved into the dashboard: no ball');
    await shot('yarn-4-dashboard');
    board.close?.();
    await wait(1500);

    // the gallery's picture has no ball of its own running about
    desk().widgets.gallery.open();
    await wait(1500);
    desk().widgets.gallery.select?.('yarn');
    await wait(1200);
    await shot('yarn-3-gallery');
    desk().widgets.gallery.close(true);
    await wait(600);

    // a switch off in the middle of a drag leaves nothing held
    if (ball()) {
        const p = middle(ball());
        to(...p);
        await wait(150);
        const seat = global.stage.get_grab_actor();
        button(true);
        await wait(150);
        check(global.stage.get_grab_actor() !== seat, 'picked up: it has the pointer');
        desk().widgets.remove(card.id);
        await wait(500);
        check(!ball() && global.stage.get_grab_actor() === seat, 'gone with its card, nothing left held');
        button(false);
    }
}

export async function yarncat({note, wait, shot}) {
    const {check, grid, card, free, throwTo, rest, picture, to} = await setup({note, wait}), T = globalThis.__goocatTest;
    const area = grid.walls().room;
    check(T.cat.available, 'the cat is on the bar');
    await throwTo(middle(picture()), [area.x + area.width / 2, area.y + area.height * 0.7]);
    let came = false, gone = false, outside = 0;
    const start = Date.now(), where = [];
    let before = '';
    for (let i = 0; i < 140; i++) {
        came ||= !!guest();
        gone ||= !T.cat.figure.hit.mapped || T.cat.perch.held === 'gone';
        const place = grid.walls(), over = !free(place), lie = JSON.stringify(place.walls.map(w => [w.x, w.y, w.width, w.height].map(Math.round)));
        if (over)
            where.push([i, middle(ball()).map(Math.round), lie === before ? 'cards still' : `${before} > ${lie}`]);
        before = lie;
        outside += over;
        if (i === 40)
            await shot('yarncat-1-chase');
        await wait(66);
    }
    check(came && gone, 'it leaves the bar and comes to the ball');
    await shot('yarncat-2-near');
    check(outside === 0, `the ball stays clear of the cards whatever the cat does (${JSON.stringify(where.slice(0, 6))} ${where.length})`);
    // it gives up after a few bats, then sits
    let settled = false;
    for (let i = 0; i < 80 && !settled; i++) {
        settled = T._visitTest?.()?.still ?? false;
        await wait(300);
    }
    check(settled, `it sits down beside it (${Math.round((Date.now() - start) / 1000)} s)`);
    await shot('yarncat-3-sits');
    // thrown again: it goes on
    const b = middle(ball());
    await throwTo(b, [b[0] + (b[0] > area.x + area.width / 2 ? -200 : 200), b[1]], 60);
    await wait(700);
    check(T._visitTest()?.still === false, 'a throw gets it going again');
    // and home when bored
    let home = false;
    for (let i = 0; i < 130 && !home; i++) {
        home = T.cat.available && !guest();
        await wait(300);
    }
    check(home, `it goes home when nothing happens (${T.cat.perch.held}, wants ${T._mind.hold}, guest ${!!guest()}, hidden ${[...T.cat._why]})`);
    note('info settled again');
}

export async function yarnaway({note, wait, shot}) {
    const {check, grid, throwTo, rest, picture} = await setup({note, wait}), T = globalThis.__goocatTest;
    const area = grid.walls().room;
    const out = async () => {
        await throwTo(ball() ? middle(ball()) : middle(picture()), [area.x + area.width * (0.4 + Math.random() * 0.2), area.y + area.height * 0.7]);
        for (let i = 0; i < 40 && !guest(); i++)
            await wait(100);
        await wait(900);
        return !!guest();
    };
    check(await out(), 'the cat is out');
    T._set('hot', 'Too hot');
    await wait(1500);
    check(!guest() && T.cat.perch.held !== 'gone', 'something important brings it home at once');
    T._set('hot', null);
    await wait(2500);
    check(await out(), 'out again');
    grid.share(true);
    await wait(1500);
    check(!guest() && !ball(), 'sharing the screen: both gone');
    grid.share(false);
    await wait(2500);
    check(T.cat.available, 'the cat is home');
    check(await out(), 'out again');
    T._settings.set_boolean('yarn', false);
    await wait(2500);
    check(!guest() && !!ball() && T.cat.available, 'its Yarn switch off: it goes home');
    await throwTo(middle(ball()), [area.x + area.width / 2 + 100, area.y + area.height * 0.6]);
    await wait(2500);
    check(!guest() && T.cat.available, 'and stays there when the ball is thrown');
    T._settings.set_boolean('yarn', true);
    check(await out(), 'its Yarn switch on: out again');
    Main.extensionManager.disableExtension('goocat@local');
    await wait(1500);
    check(!guest() && !!ball(), 'the cat switched off: it is gone, the ball stays');
    await throwTo(middle(ball()), [area.x + area.width / 2 + 100, area.y + area.height * 0.6]);
    check(await rest(), 'the ball works without the cat');
    Main.extensionManager.enableExtension('goocat@local');
    await wait(4000);
    check(await out(), 'and with it again');
    Main.extensionManager.disableExtension('deskwidgets@local');
    // GNOME starts everything that was switched on later again, one by one, and says so when it is through
    for (let i = 0; i < 100 && Main.extensionManager.lookup('deskwidgets@local').state !== 2; i++)
        await wait(200);
    const {cat} = globalThis.__goocatTest;
    for (let i = 0; i < 20 && !cat.available; i++)
        await wait(200);
    check(!guest() && !ball() && cat.available, `widgets switched off: no ball, and the cat is home (${cat.perch.held}, trip ${cat._trip}, x ${cat._x}, hidden ${[...cat._why]})`);
}
