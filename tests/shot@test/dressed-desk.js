// SPDX-License-Identifier: GPL-3.0-or-later
// A whole desktop in each look to look at: widgets, an open pod, the taskbar with a window's preview (SHOT_FACES=smoke,terminal: only those).
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {papers, player} from './faces.js';
import {start} from './sacs.js';

const HAVE = [['clock', 'medium'], ['weather', 'medium'], ['today', 'medium'], ['music', 'medium'], ['calendar', 'medium'], ['focus', 'small'], ['bed', 'small'], ['bowl', 'small']];
const APPS = ['org.gnome.Calculator', 'org.gnome.TextEditor'].map(id => `${id}.desktop`);

export async function dressedDesk(test, style) {
    const {note, wait, shot} = test, it = await start(test, style), {looks, widgets: host, dashboard} = globalThis.__deskwidgetsTest;
    const {SHAPES, layout} = await import(Main.extensionManager.lookup('deskpods@local').dir.get_child('slim-shape.js').get_uri());
    const settled = () => it.until(() => host.ready && !host.changing && !host.building, 8000);
    papers(dashboard);
    const song = player(), bar = () => [...Main.extensionManager.lookup('blobbar@local').stateObj._bars.values()][0];
    [...host.live.keys()].forEach(id => host.remove(id));
    for (const id of APPS)
        Shell.AppSystem.get_default().lookup_app(id).open_new_window(-1);
    await wait(3500);
    for (const actor of global.get_window_actors().filter(a => a.meta_window.get_window_type() === 0 && !/^Desk Pod/.test(a.meta_window.get_title() ?? '')))
        actor.meta_window.minimize();
    for (const skin of (GLib.getenv('SHOT_FACES') || 'stealth,smoke,terminal').split(',')) {
        looks.setLook({skin, quiet: false, side: 'left', pods: true});
        await wait(1500);
        await settled();
        [...host.live.keys()].forEach(id => host.remove(id));
        HAVE.forEach(([type, size]) => host.add(host.catalog.get(type), size, {}));
        await wait(1500);
        await settled();
        host.pause(false);
        await host.order.run('right');
        await wait(1800);
        const shape = SHAPES[skin], strip = it.doc().filter(p => !p.at), rows = layout(shape, it.pods().area().height / it.s, strip.length, 0).rows;
        await it.click([12, rows[0].y]);
        await wait(1500);
        const icon = [...bar().crew.items.values()].find(i => i.app.id === APPS[0]), [x, y] = icon.get_transformed_position(), a = it.pods().area();
        it.point([(x + icon.width / 2 - a.x) / it.s, (y + 40 - a.y) / it.s]);
        await wait(1800);
        await shot(`desk-${skin}`);
        note(`PASS ${skin}`);
        it.point([900, 500]);
        await it.click([900, 500]);
        await wait(1200);
    }
    song.stop();
}
