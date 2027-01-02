// SPDX-License-Identifier: GPL-3.0-or-later
// Widgets put in order, taken back, and stepped aside (SHOT_FACES=smoke: in that look).
import GLib from 'gi://GLib';
import {papers} from './faces.js';

const HAVE = [['today', 'large'], ['bed', 'small'], ['clock', 'medium'], ['music', 'medium'], ['weather', 'medium'], ['focus', 'small'], ['calendar', 'medium'], ['box', 'small']];

export async function arrange({note, wait, shot}) {
    const check = (ok, name) => note((ok ? 'PASS ' : 'FAIL ') + name);
    const {looks, widgets: host, dashboard} = globalThis.__deskwidgetsTest, {grid, order, preferences: prefs} = host, skin = GLib.getenv('SHOT_FACES') || 'original';
    papers(dashboard);
    [...host.live.keys()].forEach(id => host.remove(id));
    looks.setLook({skin});
    await wait(1200);
    const ids = HAVE.map(([type, size]) => host.add(host.catalog.get(type), size, {}));
    await wait(2500);
    const rects = () => [...grid._items.values()].map(({id, actor: a}) => ({id, x: a.x, y: a.y, width: a.width, height: a.height}));
    const clear = all => all.every((a, i) => all.slice(i + 1).every(b => a.x >= b.x + b.width || b.x >= a.x + a.width || a.y >= b.y + b.height || b.y >= a.y + a.height));
    const text = () => prefs.get_string('positions'), before = text();
    looks.picker.open();
    await wait(2500);
    for (const plan of ['shelf', 'left', 'right', 'big']) {
        host.pause(false);
        // frames here may take longer than the whole way
        let from = 0;
        const watched = [...grid._items.values()].map(({actor}) => [actor, actor.connect('notify::translation-x', () => (from = Math.max(from, Math.abs(actor.translation_x))))]);
        await order.run(plan);
        looks.picker.paint();
        await wait(150);
        watched.forEach(([actor, id]) => actor.get_stage() && actor.disconnect(id));
        check(from > 0, `${plan}: glides, from ${Math.round(from)} away`);
        await wait(1500);
        check(clear(rects()) && order.undoable && !order.left, `${plan}: nothing overlaps, ${order.left} without room`);
        await shot(`arrange-${skin}-${plan}`);
        const clock = host.items.get(ids[2]);
        check(clock.size === (plan === 'big' && skin !== 'original' ? 'large' : 'medium'), `${plan}: the clock is ${clock.size}`);
        order.undo();
        await wait(1500);
        check(text() === before && !order.undoable && host.items.get(ids[2]).size === 'medium', `${plan}: undone`);
    }
    looks.picker.close();
    await order.run('big');
    await wait(1500);
    const seen = () => [...grid._items.values()].filter(({actor}) => actor.visible).map(({card}) => card.type);
    order.tidy();
    await wait(900);
    const cat = globalThis.__goocatTest?.seat, stay = [...grid._items.values()].filter(({id, card}) => id === cat || card.type === 'clock' && card.size === 'large').map(({card}) => card.type);
    check(seen().join() === stay.join(), `away: ${seen().join() || 'nothing'} stays`);
    await shot(`arrange-${skin}-tidy`);
    order.tidy();
    await wait(900);
    check(seen().length === HAVE.length && [...grid._items.values()].every(({actor}) => actor.opacity === 255), 'all of them back');
    order.tidy();
    host.add(host.catalog.get('focus'), 'small', {});
    await wait(1200);
    check(seen().length === HAVE.length + 1, 'a new widget brings the others back');
}
