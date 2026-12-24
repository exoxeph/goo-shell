// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Growth, islandRect} from '../dashboard/growth.js';

// The island actor includes transparent padding below the painted edge.
export function widgetAnchor(scale) {
    const rect = islandRect(scale);
    const island = Main.layoutManager.uiGroup.get_children().find(a => a.name === 'isleIsland');
    const height = island?._height?.value;
    if (island?.mapped && Number.isFinite(height) && height > 0 && height < rect[3] - rect[1])
        rect[3] = rect[1] + height;
    return rect;
}

// The shader lives in the same layer as the card. No chrome above other windows.
export function bud(actor, scale) {
    if (!St.Settings.get().enable_animations || !actor.mapped)
        return null;
    const parent = actor.get_parent();
    const anchor = widgetAnchor(scale);
    const shape = new Growth({inside: false, place: canvas => parent.insert_child_below(canvas, actor)});
    shape.grow(anchor, true);
    shape.canvas.hide();
    const clock = new Clutter.Timeline({actor, duration: 900});
    let last = GLib.get_monotonic_time();
    let time = 0;
    actor.opacity = 0;
    let stopped = false;
    function stop() {
        if (stopped)
            return;
        stopped = true;
        clock.stop();
        shape.destroy();
        actor.opacity = 255;
    }
    clock.connect('new-frame', () => {
        const now = GLib.get_monotonic_time();
        const dt = Math.min((now - last) / 1e6, 0.04);
        last = now;
        time += dt;
        const {x, y, width, height} = actor;
        const target = [x, y, x + width, y + height];
        const {moving} = shape.step(dt, {anchor: widgetAnchor(scale), target, radius: 30 * scale, scale, time});
        shape.canvas.show();
        const fade = Math.min(1, Math.max(0, (time - 0.26) / 0.22));
        actor.opacity = Math.round(255 * fade);
        shape.canvas.opacity = 255 - actor.opacity;
        if (!moving || fade === 1)
            stop();
    });
    clock.connect('completed', stop);
    clock.start();
    return stop;
}
