// SPDX-License-Identifier: GPL-3.0-or-later
// Venom's dashboard: pictures of it on the way, that it leaves nothing behind, and what it costs.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Cogl from 'gi://Cogl';
import Gio from 'gi://Gio';
import Mtk from 'gi://Mtk';
import System from 'system';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {gpuTime, pace} from './cost.js';

const BOARD = `# Garden

## Inbox
- [ ] Ask about the greenhouse roof
- [ ] Rain barrel: where does the overflow go? #water

## Todo
- [ ] Order tomato seeds @{2026-11-13} #seeds
- [ ] Fix the fence behind the shed
  - [x] Measure it
  - [ ] Buy six boards
- [ ] Sharpen the tools
- [ ] Label the herb beds #herbs
- [ ] Plan the spring beds
  Peas first, then beans where the potatoes were.

## Doing (3)
- [/] Turn the compost #soil

## Blocked
- [!] Paint the gate (waiting for dry days)

## Review
- [ ] Watering times for July #water
- [ ] Photos for the seed swap
- [ ] Notes from the garden walk
- [ ] Which roses came back?
- [ ] New gloves

## Done
- [x] Prune the apple tree <!-- done: 2099-01-01 -->
- [x] Clean the gutters <!-- done: 2099-01-01 -->
- [x] Move the bench <!-- done: 2099-01-01 -->
- [x] Oil the hinges <!-- done: 2099-01-01 -->
- [x] Sort the pots <!-- done: 2099-01-01 -->
`;
const NOTES = {'Bees.md': '# Bees\nLavender by the door, thyme in the cracks.\nNothing sprayed before dusk.', 'Tomatoes.md': '# Tomatoes\n- [x] Seeds\n- [ ] Canes\n- [ ] Feed weekly',
    'Bread.md': '# Bread\n500 g flour, 350 g water, 10 g salt.\nFold four times, one night in the cold.', 'Walk.md': '# Sunday walk\nAlong the river to the old mill and back.'};

async function start({wait, note}, style = 'venom') {
    await wait(5500);
    Main.overview.hide();
    pace();
    const parasite = globalThis.__parasiteTest, d = globalThis.__deskwidgetsTest.dashboard, root = `${GLib.getenv('SHOT_OUT')}/notes-demo`;
    parasite._settings.set_string('style', style);
    GLib.mkdir_with_parents(`${root}/boards`, 0o700);
    GLib.file_set_contents(`${root}/boards/personal.md`, BOARD);
    for (const [name, text] of Object.entries(NOTES))
        GLib.file_set_contents(`${root}/${name}`, text);
    d.setNotesDir(root);
    await wait(800);
    const space = () => Main.uiGroup.get_children().find(each => each.name === 'dashboard-space'), page = () => space()?.get_child_at_index(Main.layoutManager.primaryIndex);
    const content = () => page()?.get_children().find(each => each.name === 'dashboard-content');
    const it = {parasite, d, root, space, page, content, part: () => parasite._parts.find(p => p.name === 'flood'),
        // still, open or shut
        rest: async () => {
            for (let i = 0; i < 100 && (i < 5 || it.part()?._clock?.is_playing() || page()?.visible && content()?.opacity !== 255); i++)
                await wait(40);
            await wait(150);
        },
        // the first opening has the welcome over it
        welcome: async () => {
            d.open();
            await it.rest();
            d.keyPress(Clutter.KEY_Return);
            d.close();
            await it.rest();
        },
        card: title => [...d.board().columns.flatMap(c => c.items)].find(c => c.text?.includes(title)),
        middle: actor => {
            const [x, y] = actor.get_transformed_position(), [w, h] = actor.get_transformed_size();
            return [x + w / 2, y + h / 2];
        },
        check: (ok, name) => note(`${ok ? 'PASS' : 'FAIL'} ${name}`)};
    it.grab = title => {
        const board = d.board(), card = it.card(title), tile = board.tiles.get(card.id), [x, y] = it.middle(tile);
        board.drag = {card, tile, x, y};
        return {board, card, from: [x, y]};
    };
    return it;
}

/** Held at points on the way, in both directions. */
async function look(test) {
    const {wait, shot} = test, it = await start(test), {d, part, rest} = it;
    await it.welcome();
    part().manual(true);
    d.open();
    await wait(300);
    for (const t of [0.12, 0.3, 0.5, 0.6, 0.72, 0.85]) {
        part().freeze(t);
        await wait(80);
        await shot(`a-open-${t.toFixed(2)}`);
    }
    part().manual(false);
    part().unfreeze();
    await rest();
    await shot('b-open');
    part().manual(true);
    d.close();
    await wait(100);
    for (const t of [0.2, 0.45, 0.8]) {
        part().freeze(t);
        await wait(80);
        await shot(`c-shut-${t.toFixed(2)}`);
    }
    part().manual(false);
    part().unfreeze();
    await rest();
    await shot('d-shut');
}

/** A card opened beside the board, a note, another page, and a card carried over. */
async function use(test) {
    const {wait, shot} = test, it = await start(test), {d, part, rest} = it;
    await it.welcome();
    d.open();
    await rest();
    const steps = async (name, list) => {
        for (const [i, n] of list.entries()) {
            for (let k = 0; k < n; k++)
                part().advance(1 / 60);
            await wait(60);
            await shot(`${name}-${i}`);
        }
        part().manual(false);
        await rest();
    };
    part().manual(true);
    d.board().details(it.card('fence'));
    await wait(80);
    await steps('e-card', [5, 5, 5, 6]);
    await shot('e-card-open');
    d.board().closeCard();
    await rest();
    d.notes().select('Bread.md');
    await rest();
    await shot('f-note');
    d.notes().select(null);
    await rest();
    part().manual(true);
    d.page(1);
    await wait(80);
    await steps('g-page', [5, 8, 8]);
    await shot('g-widgets');
    d.page(0);
    await rest();
    await shot('g-back');
    const {board, from} = it.grab('Sharpen'), to = it.middle(board.lanes[3]);
    for (let i = 1; i <= 30; i++) {
        board.motion(from[0] + (to[0] - from[0]) * i / 30, from[1] + (to[1] - from[1]) * i / 30 + 40);
        await wait(16);
        if (i === 6 || i === 16)
            await shot(`h-carry-${i}`);
    }
    await wait(700);
    await shot('h-carry-there');
    board.endDrag(true);
    await wait(60);
    await shot('h-dropped');
    await rest();
    await shot('h-after');
}

/** Whether the chips on the cards are still there once a card was opened and shut, in both modes. */
async function chips(test) {
    const {wait, shot, note} = test, it = await start(test), {d, rest, parasite} = it;
    await it.welcome();
    const seen = name => {
        const tile = d.board().tiles.get(it.card('Order tomato').id), pills = tile.get_child_at_index(1);
        note(`${name}: ${pills.get_children().map(each => `${each.mapped} ${each.width}x${each.height} at ${each.get_transformed_position().map(Math.round)}`)} in ${pills.width}x${pills.height}`);
    };
    for (const style of ['lite', 'venom']) {
        parasite._settings.set_string('style', style);
        d.open();
        await rest();
        seen(`${style} opened`);
        d.board().details(it.card('fence'));
        await rest();
        d.board().closeCard();
        await rest();
        seen(`${style} after a card`);
        await shot(`n-${style}-1`);
        d.notes().select('Bread.md');
        await rest();
        seen(`${style} after a note`);
        d.notes().select(null);
        await rest();
        d.page(1);
        await rest();
        await wait(500);
        d.page(0);
        await rest();
        seen(`${style} after the widgets`);
        await shot(`n-${style}-2`);
        d.close();
        await rest();
    }
}

/** Turned round, switched and locked midway, dragged and let go of anywhere. */
async function check(test) {
    const {wait, shot, note} = test, it = await start(test), {d, part, rest, parasite, page, content, check: say} = it;
    await it.welcome();
    const extra = () => page()?.get_children().filter(each => each !== content()).length;
    const under = () => [Main.layoutManager._backgroundGroup, global.window_group.get_children().find(each => each.name === 'deskwidgets')].map(each => each?.opacity ?? -1).join();
    const shut = name => say(under() === '255,255' && !page()?.visible && !part()?._states?.size && extra() === 1 && Main.modalCount === 0 && !content()?.has_style_class_name('db-flooded'),
        `${name}: shut, nothing left (${extra()} beside the page, modal ${Main.modalCount})`);
    const open = (name, wet = true) => say(page()?.visible && under() === (wet ? '0,0' : '255,255') && content().opacity === 255 && page().get_child_at_index(0).opacity === 255 &&
        content().has_style_class_name('db-flooded') === wet && !part()?.shownCount && !!part()?._states.size === wet && !page().get_children().some(each => each.content),
    `${name}: open, ${wet ? 'wet' : 'as before'} (${content()?.opacity}, ${page()?.get_child_at_index(0)?.opacity}, ${under()}, ${JSON.stringify([page()?.visible, page()?.get_children().length])})`);
    shut('the first time');
    d.open();
    await rest();
    open('opened');
    say(!part()._clock.is_playing(), 'and still');
    d.close();
    await wait(120);
    d.open();
    await rest();
    open('turned round while it shut');
    // dressed anew while it is still there, all of the page is: 50 ms in which nothing moves
    let dressed = 0;
    const list = content(), watched = list.connect('style-changed', () => (dressed += list.mapped));
    d.close();
    await wait(60);
    const through = () => !page().get_parent().contains(global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, global.stage.width / 2, global.stage.height / 2));
    say(page().visible && through(), 'on its way out clicks go to the desktop');
    await rest();
    list.disconnect(watched);
    say(!dressed, `shut without dressing it anew (${dressed})`);
    say(through(), 'and when it is shut');
    d.open();
    await wait(200);
    d.close();
    await rest();
    shut('turned round while it opened');
    d.open();
    await wait(200);
    parasite._settings.set_string('style', 'lite');
    await wait(400);
    open('to Lite midway', false);
    d.close();
    await wait(900);
    shut('shut in Lite');
    d.open();
    await wait(900);
    open('opened in Lite', false);
    parasite._settings.set_string('style', 'venom');
    await wait(100);
    d.close();
    await wait(900);
    shut('to Venom while open');
    d.open();
    await rest();
    d.close();
    await wait(80);
    parasite._settings.set_string('style', 'lite');
    await wait(400);
    shut('to Lite while it shut');
    parasite._settings.set_string('style', 'venom');
    const desk = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
    desk.set_boolean('enable-animations', false);
    await wait(150);
    d.open();
    await wait(900);
    await rest();
    open('reduced animations', false);
    d.close();
    await wait(900);
    desk.set_boolean('enable-animations', true);
    await wait(150);

    // swaps, quicker than they take
    d.open();
    await rest();
    const wet = () => page().get_children().filter(each => each.content).length;
    d.board().details(it.card('fence'));
    await wait(90);
    d.board().closeCard();
    await wait(60);
    d.notes().select('Bees.md');
    await wait(60);
    d.page(1);
    await wait(60);
    d.page(0);
    await rest();
    say(wet() === 0 && d.notes().path === 'Bees.md', `swaps on top of each other: no picture left (${wet()})`);
    d.board().details(it.card('fence'));
    await rest();
    d.close();
    await rest();
    shut('with a card open');
    d.open();
    await rest();
    d.board().details(it.card('fence'));
    await wait(100);
    d.close();
    await wait(60);
    d.open();
    await rest();
    open('shut and open again with a card on the way');

    // carried
    const drag = async (title, spot) => {
        const {board, card, from} = it.grab(title);
        for (let i = 1; i <= 12; i++) {
            board.motion(from[0] + (spot[0] - from[0]) * i / 12, from[1] + (spot[1] - from[1]) * i / 12);
            await wait(16);
        }
        await wait(500);
        board.endDrag(true);
        await rest();
        return board.find(card.id).name;
    };
    const tidy = () => [...d.board().tiles.values()].every(tile => tile.opacity === 255 && !tile.translation_x && !tile.translation_y && tile.scale_y === 1) &&
        d.board().buttons.every(each => !each.translation_y && !each.translation_x);
    const lane = i => it.middle(d.board().lanes[i]);
    say(await drag('Sharpen', lane(2)) === 'Doing' && tidy(), 'carried to another column');
    say(await drag('Sharpen', [lane(2)[0], lane(2)[1] - 60]) === 'Doing' && tidy(), 'and within one');
    say(await drag('Sharpen', [200, 2300]) === 'Doing' && tidy(), 'and let go beside the board');
    const {board, from} = it.grab('Label');
    board.motion(from[0] + 200, from[1] + 30);
    await wait(100);
    board.render();
    await rest();
    say(tidy() && !board.drag && !part()._states.values().next().value.tear, 'drawn anew under the hand');
    const again = it.grab('Label');
    again.board.motion(again.from[0] + 200, again.from[1] + 30);
    await wait(100);
    parasite._settings.set_string('style', 'lite');
    await wait(100);
    again.board.motion(again.from[0] + 220, again.from[1] + 30);
    again.board.endDrag(true);
    await wait(600);
    say(tidy(), 'to Lite while it is in the hand');
    open('and the board is there', false);
    await shot('k-lite');
    d.close();
    await wait(900);
    parasite._settings.set_string('style', 'venom');
    note('done');
}

/** The screen locked while it opens, and unlocked. */
async function lock(test) {
    const {wait, shot, note} = test, it = await start(test), {d} = it;
    await it.welcome();
    const under = () => [Main.layoutManager._backgroundGroup, global.window_group.get_children().find(each => each.name === 'deskwidgets')].map(each => each?.opacity ?? -1).join();
    // the wallpaper beneath is not drawn while the dashboard covers it: it must be back whatever ends that
    const switched = async on => {
        Main.extensionManager[on ? 'enableExtension' : 'disableExtension']('deskwidgets@local');
        await wait(2500);
    };
    d.open();
    await it.rest();
    it.check(under() === '0,0', `the wallpaper rests while it is covered (${under()})`);
    await switched(false);
    it.check(Main.layoutManager._backgroundGroup.opacity === 255, 'back when the add-on is switched off');
    await switched(true);
    const again = globalThis.__deskwidgetsTest.dashboard;
    again.setNotesDir(it.root);
    again.open();
    await it.rest();
    it.check(under() === '0,0', `covered again (${under()})`);
    Main.screenShield.lock(false);
    await wait(2500);
    await shot('l-locked');
    it.check(Main.layoutManager._backgroundGroup.opacity === 255, 'back when it locks');
    Main.screenShield.deactivate(false);
    await wait(6000);
    const now = globalThis.__parasiteTest, fresh = globalThis.__deskwidgetsTest.dashboard;
    it.check(now?.partNames.includes('flood'), 'there after an unlock');
    it.check(under() === '255,255', `the wallpaper is there after an unlock (${under()})`);
    await shot('l-unlocked');
    fresh.setNotesDir(it.root);
    fresh.open();
    await wait(1800);
    it.check(now._parts.find(p => p.name === 'flood')._states.size === 1, 'and it works');
    await shot('l-after');
    fresh.close();
    await wait(1200);
    note('done');
}

/** What a frame costs while it opens and while it closes, and only then. */
async function pace_(test) {
    const {wait, note} = test, it = await start(test), {d, rest} = it;
    await it.welcome();
    let frames = 0;
    global.stage.connect('after-paint', () => frames++);
    for (let i = 0; i < 4; i++) {
        for (const [name, act, ms] of [['open', () => d.open(), 700], ['shut', () => d.close(), 380]]) {
            await wait(300);
            frames = 0;
            const g = gpuTime();
            act();
            await wait(ms);
            note(`PACE ${name}: ${frames} frames, ${((gpuTime() - g) / 1e6 / frames).toFixed(1)} ms each`);
            await rest();
        }
    }
}

/** Where the time goes when a card is opened and shut: every gap over a frame, and what ran. */
async function gaps(test) {
    const {wait, note} = test, it = await start(test), {d, part, rest, parasite} = it, now = () => GLib.get_monotonic_time() / 1000;
    await it.welcome();
    d.open();
    await rest();
    const pool = [...part()._states][0], board = d.board();
    let from = now();
    const log = [], wrap = (object, name) => {
        const real = object[name];
        object[name] = function (...args) {
            const t = now(), out = real.apply(this, args);
            if (now() - t > 3)
                log.push(`${name} at ${Math.round(t - from)} took ${Math.round(now() - t)}`);
            return out;
        };
    };
    for (const name of ['look', 'pane', '_swap', '_keep', '_lay', 'place', 'step', '_cut', '_sheet', '_swapped'])
        wrap(pool, name);
    for (const name of ['render', 'details', 'closeCard'])
        wrap(board, name);
    wrap(d.notes(), 'render');
    let last = 0;
    global.stage.connect('before-update', () => {
        log.push(...last && now() - last > 24 ? [`gap ${Math.round(now() - last)} at ${Math.round(now() - from)}`] : []);
        last = now();
    });
    global.stage.connect('before-paint', () => (last && now() - last > 6 && log.push(`layout ${Math.round(now() - last)} at ${Math.round(now() - from)}`)));
    for (const style of ['venom', 'venom', 'lite']) {
        parasite._settings.set_string('style', style);
        await wait(700);
        for (const [name, act] of [['card', () => board.details(it.card('fence'))], ['back', () => board.closeCard()]]) {
            log.length = last = 0;
            from = now();
            act();
            await wait(800);
            note(`GAPS ${style} ${name}: ${log.join(' | ')}`);
        }
    }
}

/** Frame times and what the graphics chip does, in both modes. */
async function cost(test) {
    const {wait, note} = test, it = await start(test), {parasite, d} = it;
    await it.welcome();
    let marks = null;
    global.stage.connect('after-paint', () => marks?.push(GLib.get_monotonic_time()));
    const carry = async () => {
        const {board, from} = it.grab('Sharpen'), to = it.middle(board.lanes[3]);
        for (let i = 1; i <= 40; i++) {
            board.motion(from[0] + (to[0] - from[0]) * i / 40, from[1] + (to[1] - from[1]) * i / 40);
            await wait(12);
        }
        board.endDrag();
    };
    for (const style of ['lite', 'venom']) {
        parasite._settings.set_string('style', style);
        await wait(700);
        for (let round = 0; round < 2; round++) {
            for (const [name, act, ms] of [['open', () => d.open(), 1000], ['card', () => d.board().details(it.card('fence')), 800], ['back', () => d.board().closeCard(), 800],
                ['carry', carry, 300], ['widgets', () => d.page(1), 800], ['work', () => d.page(0), 800], ['shut', () => d.close(), 800]]) {
                marks = [];
                const g = gpuTime();
                await act();
                await wait(ms);
                const gaps = marks.slice(1).map((e, i) => (e - marks[i]) / 1000).filter(gap => gap < 300).sort((a, b) => a - b);
                const at = q => gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * q))]?.toFixed(1);
                note(`COST ${style} ${name}: ${marks.length} frames, ${((gpuTime() - g) / 1e6 / marks.length).toFixed(1)} ms of graphics each, gaps middle ${at(0.5)} 95% ${at(0.95)} worst ${at(1)}`);
                marks = null;
            }
        }
    }
    note('done');
}

/** What one frame costs, held somewhere: the desktop drawn off the screen, timed until the graphics chip is done with it. */
async function pieces(test) {
    const {wait, note} = test, it = await start(test), {d, part} = it;
    await it.welcome();
    const measure = (name, dirty = []) => {
        const times = [], {width, height} = global.stage;
        for (let i = 0; i < 15; i++) {
            dirty.forEach(each => each.queue_redraw());
            const t = GLib.get_monotonic_time();
            const content = global.stage.paint_to_content(new Mtk.Rectangle({x: 0, y: 0, width, height}), 1, ...global.stage.paint_to_content.length > 3 ? [null] : [], Clutter.PaintFlag.NO_CURSORS);
            const buffer = Cogl.Offscreen.new_with_texture(content.get_texture());
            buffer.allocate();
            buffer.finish();
            times.push((GLib.get_monotonic_time() - t) / 1000);
        }
        times.sort((a, b) => a - b);
        note(`COST ${name}: ${times[7].toFixed(1)} ms, from ${times[1].toFixed(1)} to ${times[13].toFixed(1)}`);
        System.gc();        // pictures as large as the screen
    };
    measure('the desktop');
    part().manual(true);
    d.open();
    await wait(300);
    for (const t of [0.3, 0.5, 0.7, 0.9]) {
        part().freeze(t);
        await wait(100);
        const [{wet, dry}] = part()._items();
        measure(`${t} all`, [wet.canvas, dry.canvas]);
        measure(`${t} only the goo`, [wet.canvas]);
        measure(`${t} at rest`);
        wet.frame.hide();
        measure(`${t} without the goo`, [dry.canvas]);
        dry.frame.hide();
        measure(`${t} without either`);
        wet.frame.show();
        dry.frame.show();
        await wait(50);
    }
}

export {start};
export default {gaps, pace: pace_, look, chips, pieces, use, check, lock, cost};
