// SPDX-License-Identifier: GPL-3.0-or-later
// Venom's goo in each look of the wallpaper, held at a few moments: an app window that opens, a pod that opens, a file reached for, and what a frame of it costs.
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {gpuTime} from './cost.js';
import {start} from './sacs.js';

const APP = 'org.gnome.TextEditor.desktop';

export async function wetLooks(test) {
    const {note, wait, shot} = test, it = await start(test), {looks, widgets: host} = globalThis.__deskwidgetsTest, {check, until, pods} = it;
    const {SHAPES, layout} = await import(Main.extensionManager.lookup('deskpods@local').dir.get_child('slim-shape.js').get_uri());
    const apps = () => globalThis.__parasiteTest._parts.find(part => part.name === 'apps');
    const kind = sheet => `${sheet.effects[0].constructor.$gtype.name}${sheet.finish.Over ? ' ' + sheet.over.constructor.$gtype.name : ''}`;
    // graphics time of one frame with the goo drawn afresh, less one without
    const frames = async (state, draw) => {
        const spent = async fn => {
            const from = gpuTime();
            for (let i = 0; i < 40; i++) {
                fn();
                global.stage.queue_redraw();
                await wait(24);
            }
            return (gpuTime() - from) / 4e7;
        };
        const plain = await spent(() => {}), all = await spent(draw);
        return `${(all - plain).toFixed(1)} ms more a frame than the ${plain.toFixed(1)} of the desktop`;
    };
    for (const skin of (GLib.getenv('SHOT_FACES') || 'original,stealth,smoke,terminal').split(',')) {
        looks.setLook({skin});
        await wait(1500);
        await until(() => host.ready && !host.changing && !host.building, 8000);
        await wait(1200);
        apps().freeze(0.12);
        Shell.AppSystem.get_default().lookup_app(APP).open_new_window(-1);
        await until(() => [...apps()._states.values()].some(state => state.sheet), 9000);
        await wait(600);
        const [state] = apps()._states.values(), win = state.win;
        note(`info ${skin}: a window in ${kind(state.sheet)}, ${state.frame.width}x${state.frame.height}`);
        for (const t of [0.12, 0.2, 0.28, 0.36, 0.46]) {
            apps().freeze(t);
            await wait(150);
            await shot(`${skin}-window-${Math.round(t * 100)}`);
        }
        apps().freeze(0.3);
        note(`GPU ${skin} window: ${await frames(state, () => state.sheet.canvas.queue_redraw())}`);
        apps().unfreeze();
        await until(() => !apps()._states.size, 3000);
        check(!apps()._states.size, `${skin}: the window is there`);
        win.delete(global.get_current_time());
        await wait(1500);
        const strip = it.doc().filter(p => !p.at), shape = SHAPES[skin];
        const row = id => shape ? [12, layout(shape, pods().area().height / it.s, strip.length, 0).rows[strip.findIndex(p => p.id === id)].y] : it.lobe(id);
        it.part().manual(true);
        await it.click(row('papers'));
        await until(() => it.win('papers') && it.states()[0]?.actor);
        await wait(200);
        const [goo] = it.states();
        note(`info ${skin}: strip ${strip.map(p => p.id)} at ${row("papers")}, windows ${it.wins()}`);
        note(`info ${skin}: a pod in ${goo ? kind(goo.sheet) : 'none'}, corners ${goo?.round}`);
        for (const t of [0.1, 0.17, 0.24, 0.32, 0.4]) {
            it.part().freeze(t);
            await wait(140);
            await shot(`${skin}-pod-${Math.round(t * 100)}`);
        }
        note(`GPU ${skin} pod: ${await frames(goo, () => goo.sheet.canvas.queue_redraw())}`);
        it.part().unfreeze();
        it.part().manual(false);
        await it.rests();
        check(it.wins().includes('Desk Pod papers') && !it.layers().length, `${skin}: the pod is there`);
        await shot(`${skin}-there`);
        await it.click(it.empty);
        await it.rests();
        const from = row('pictures');
        await it.press(from);
        await it.glide(from, [280, from[1] - 60]);
        await wait(120);
        await shot(`${skin}-carry`);
        await it.glide([280, from[1] - 60], from);
        it.release();
        await it.rests();
        check(!it.layers().length, `${skin}: nothing is left`);
    }
}
