// SPDX-License-Identifier: GPL-3.0-or-later
// The widget gallery: opens fast and smoothly, can be screenshotted, keeps widgets on screen, nothing spills.
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export async function gallery({note, wait, shot}) {
    const check = (ok, name) => note((ok ? 'PASS ' : 'FAIL ') + name);
    const host = globalThis.__deskwidgetsTest.widgets;
    const menu = host.gallery;
    const now = () => GLib.get_monotonic_time() / 1000;
    async function settled() {
        for (let i = 0; i < 100 && menu.moving; i++)
            await wait(50);
    }
    async function frames(label, action) {
        const gaps = [];
        let last = now();
        const id = global.stage.connect('after-paint', () => {
            const t = now();
            gaps.push(t - last);
            last = t;
        });
        const start = now();
        action();
        const call = now() - start;
        await wait(80);
        await settled();
        global.stage.disconnect(id);
        const sorted = [...gaps].sort((a, b) => a - b);
        note(`TIME ${label}: call ${call.toFixed(0)} ms, ${gaps.length} frames, median ${(sorted[sorted.length >> 1] ?? 0).toFixed(0)} ms, ` +
            `worst ${sorted.slice(-3).map(v => v.toFixed(0)).join('/')} ms`);
    }
    // hover words, with a real (virtual) pointer on the top bar
    const mouse = globalThis._shotTestDevices[1];
    const tip = () => Main.uiGroup.get_children().find(a => a.style_class === 'dw-tip');
    async function hover(actor, label) {
        const [x, y] = actor.get_transformed_position();
        for (const step of [-4, -2, 0]) {
            mouse.notify_absolute_motion(GLib.get_monotonic_time(), x + actor.width / 2 + step, y + actor.height / 2);
            await wait(80);
        }
        await wait(700);
        check(tip()?.visible, `hover words on ${label}: ${tip()?.visible ? tip().text : 'none'}`);
    }
    // the test system's "Isle's service isn't running" banner covers the bar at first
    await wait(9000);
    for (const [id, item] of Object.entries(Main.panel.statusArea)) {
        if (/barstyles|codepulse|deskwidgets/.test(id) && item.mapped)
            await hover(item, id);
    }
    await shot('tip-bar');
    const home = Main.extensionManager.lookup('islehome@local')?.stateObj?._test;
    for (let i = 0; i < 15 && !home?.openHome(); i++)
        await wait(1000);
    await wait(1500);
    const tab = home?.widgetTab();
    if (tab?.mapped) {
        await hover(tab, 'the widgets tab');
        await shot('tip-tab');
    } else {
        check(false, 'widgets tab is there');
    }
    mouse.notify_absolute_motion(GLib.get_monotonic_time(), 600, 1500);
    await wait(2500);
    // open it the way a person does: Home, then the widgets tab
    async function press() {
        home?.openHome();
        await wait(1500);
        const button = home?.widgetTab();
        if (button?.mapped)
            button.emit('clicked', 1);
        else
            menu.open();
    }
    host.add(host.catalog.get('clock'), 'small');
    host.add(host.catalog.get('system'), 'medium');
    await wait(2000);
    const placed = () => [...host.live.values()].map(s => host.grid._items.get(s.item.id)).filter(Boolean);
    home?.openHome();
    await wait(1500);
    await frames('first open', () => home.widgetTab().emit('clicked', 1));
    check(!!menu.origin, 'opened from the island button');
    check(Main.actionMode === Shell.ActionMode.NORMAL, 'screenshot shortcuts work while open');
    check(placed().length >= 2 && placed().every(i => i.actor.visible), 'widgets stay on screen');
    await wait(700);
    await shot('gallery-open');
    await frames('close', () => menu.close());
    await wait(1500);
    await press();
    await wait(800);
    await settled();
    const spilled = [];
    for (const type of host.catalog.keys()) {
        await frames('select ' + type, () => menu.select(type));
        for (const size of host.catalog.get(type).sizes ?? []) {
            menu.size = size;
            menu.paint();
            await wait(450);
            const card = menu.preview?.actor;
            const frame = card?.get_parent();
            if (!card?.mapped) {
                spilled.push(type + ' ' + size + ' (no preview)');
                continue;
            }
            const rect = actor => [...actor.get_transformed_position(), ...actor.get_transformed_size()];
            const [x, y, w, h] = rect(card);
            const [fx, fy, fw, fh] = rect(frame);
            let out = x < fx - 1 || y < fy - 1 || x + w > fx + fw + 1 || y + h > fy + fh + 1;
            const walk = actor => {
                if (!actor.visible)
                    return;
                const [cx, cy, cw, ch] = rect(actor);
                out ||= cx < x - 2 || cy < y - 2 || cx + cw > x + w + 2 || cy + ch > y + h + 2;
                actor.get_children().forEach(walk);
            };
            card.get_children().forEach(walk);
            if (out) {
                spilled.push(type + ' ' + size);
                await shot('spill-' + type + '-' + size);
            }
        }
    }
    check(!spilled.length, 'nothing spills: ' + spilled.join(', '));
    await frames('close 2', () => menu.close());
    check(!menu.root && placed().every(i => i.actor.visible), 'closed, widgets still there');
}
