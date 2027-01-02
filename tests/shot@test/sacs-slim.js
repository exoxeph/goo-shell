// SPDX-License-Identifier: GPL-3.0-or-later
// Venom's pods in a look of the wallpaper, at either edge, and hidden (SHOT_FACES=smoke: in that look).
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {start} from './sacs.js';

const near = (a, b, by = 2) => !!a && a.every((v, i) => Math.abs(v - b[i]) <= by);

export async function slim(test) {
    const {wait, shot} = test, it = await start(test), {check, click, drag, press, glide, release, rests, box, wins, pod, pods} = it;
    const {SHAPES, layout} = await import(Main.extensionManager.lookup('deskpods@local').dir.get_child('slim-shape.js').get_uri());
    const {looks} = globalThis.__deskwidgetsTest, skin = GLib.getenv('SHOT_FACES') || 'stealth', shape = SHAPES[skin];
    const wide = () => pods().area().width / it.s, still = () => !it.layers().length && !it.states().length;
    for (const side of ['left', 'right']) {
        looks.setLook({skin, side});
        await wait(1500);
        const right = side === 'right', at = x => right ? wide() - x : x, empty = [wide() / 2, 900];
        const row = id => {
            const strip = it.doc().filter(p => !p.at);
            return [at(12), layout(shape, pods().area().height / it.s, strip.length, 0).rows[strip.findIndex(p => p.id === id)].y];
        };
        const strip = pods().actor.meta_window.get_frame_rect(), area = pods().area();
        check(right ? strip.x + strip.width === area.x + area.width : strip.x === area.x, `${side}: the strip is there`);
        await click(row('papers'));
        await rests();
        const [x, , w] = box('papers') ?? [];
        check(right ? x + w === wide() - shape.wide - 8 : x === shape.wide + 8, `${side}: opens beside the rail (${box('papers')})`);
        await shot(`slim-${skin}-${side}`);
        await click(empty);
        await rests();
        check(!wins().length && still(), `${side}: and goes`);
        const from = row('pictures');
        it.point(from);
        await wait(500);
        await shot(`slim-${skin}-${side}-hover`);
        await press(from);
        await glide(from, [at(400), 300]);
        await wait(80);
        await shot(`slim-${skin}-${side}-carry`);
        release();
        await rests();
        check(near(pod('pictures').at, [at(400) - 48, 278]) && still(), `${side}: pulled off (${pod('pictures').at})`);
        // a file out of one on the desktop, held near the strip, is reached for
        const [px, py] = box('pictures'), tile = [px + 60, py + (skin === 'terminal' ? 50 : 75)], by_ = row('papers')[1], before = JSON.stringify(it.doc());
        await press(tile);
        await glide(tile, [at(300), by_ + 60], 14);
        await glide([at(300), by_ + 60], [at(shape.wide + 70), by_], 14);
        await wait(250);
        const hand = it.states().find(each => each.kind === 'pull');
        check(hand?.reach.value > 0.5, `${side}: the strip reaches for a file (${hand?.reach.value.toFixed(2)})`);
        await shot(`slim-${skin}-${side}-snatch`);
        await glide([at(shape.wide + 70), by_], [at(300), by_ + 60], 10);
        await glide([at(300), by_ + 60], tile, 14);
        release();
        await rests();
        check(JSON.stringify(it.doc()) === before && it.states().every(each => !each.kind), `${side}: and it is where it was`);
        const [bx, by, bw] = box('pictures');
        await press([bx + 40, by + 12]);
        await glide([bx + 40, by + 12], right ? [wide() - 130 - bw + 40, by] : [170, by]);
        await wait(80);
        await shot(`slim-${skin}-${side}-tug`);
        await glide(right ? [wide() - 130 - bw + 40, by] : [170, by], right ? [wide() - 10, by] : [10, by]);
        release();
        await rests();
        check(!pod('pictures').at && still(), `${side}: and let go into it again`);
        await drag(row('pictures'), [at(500), 300]);
        await rests();
        looks.setLook({pods: false});
        await wait(1500);
        check(!wins().length && still(), `${side}: hidden, those on the desktop too (${wins()})`);
        await click(row('papers'));
        await rests();
        check(!wins().length, `${side}: nothing there to click`);
        await shot(`slim-${skin}-${side}-off`);
        looks.setLook({pods: true});
        await rests();
        await wait(800);
        check(wins().join() === 'Desk Pod pictures' && pod('pictures').at, `${side}: back where they were (${wins()} ${pod('pictures').at})`);
        const b = box('pictures');
        await drag([b[0] + 40, b[1] + 12], [at(10), b[1]]);
        await rests();
    }
}
