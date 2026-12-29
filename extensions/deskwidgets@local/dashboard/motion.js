import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import {Signals} from '../signals.js';
import {falls} from '../host/falls.js';
import {Growth, islandRect, validRect} from './growth.js';
import {Spring} from './spring.js';
import {tempo} from '../tempo.js';

export function pour(host, page, opening, done) {
    page.stop?.();
    if (page.box && falls(page.box, opening, {corner: page.radius / host.scale, black: true, done})) {
        page.progress = Number(opening);
        page.fade(255);
        return undefined;
    }
    const {monitor: m, actor} = page;
    const scale = host.scale;
    const mid = m.x + m.width / 2;
    const seed = [mid - 90 * scale, m.y, mid + 90 * scale, m.y + 24 * scale];
    let anchor = page.anchor?.() ?? (m.index === host.primary ? islandRect(scale) : seed);
    if (!validRect(anchor) || anchor[3] >= m.y + m.height)
        anchor = seed;
    // the whole screen below the island, or the page's own panel (the wallpaper picker)
    const target = page.targetRect?.(anchor) ?? [m.x, anchor[3], m.x + m.width, m.y + m.height];
    const start = page.progress ?? (opening ? 0 : 1);
    const end = opening ? 1 : 0;
    const spring = new Spring(0, {stiffness: 484, damping: 42, eps: 0.01});
    spring.target = 1;
    const clock = new Clutter.Timeline({actor, duration: 1000, repeat_count: -1});
    const warmup = new Signals();
    let growth;
    let last;
    let time = 0;
    page.stop = () => {
        page.stop = null;
        warmup.clear();
        clock.stop();
        growth?.destroy();
    };
    function finish() {
        page.stop();
        page.progress = end;
        page.fade(end * 255);
        done?.();
    }
    if (!validRect(anchor) || !validRect(target) || start === end)
        return finish();

    const minimum = Math.min(1, 2 / Math.min(m.width, target[3] - target[1]));
    clock.connect('new-frame', () => host.guard(() => {
        const now = GLib.get_monotonic_time();
        const dt = Math.min((now - last) / 1e6, 1 / 45);
        last = now;
        time += dt;
        if (spring.step(dt * tempo.pace))
            return finish();
        const p = start + (end - start) * Math.min(1, spring.value);
        if (!growth) {
            growth = new Growth({inside: false, snug: true, place: canvas => actor.insert_child_below(canvas, page.wall)});
            growth.canvas.name = 'dashboard-goo';
            growth.grow(anchor, true);
            growth.target = target;
            growth.full = (target[2] - target[0]) * (target[3] - target[1]);
        }
        page.progress = p;
        growth.freeze(Math.max(minimum, p), anchor);
        growth.step(0, {anchor, target, radius: page.radius ?? 0, scale, time, frozen: true});
        page.fade(Math.round(255 * Math.max(0, Math.min(1, (p - 0.8) * 5))));
    }));

    function begin() {
        warmup.clear();
        last = GLib.get_monotonic_time();
        clock.start();
    }
    page.progress = start;
    if (opening && !start) {
        // Nonzero opacity keeps the first layout and glyph paint out of the
        // spring's clock without a visible flash or a full-size snapshot.
        page.fade(1);
        warmup.on(global.stage, 'after-paint', () => host.guard(begin));
        actor.queue_redraw();
    } else {
        begin();
    }
}
