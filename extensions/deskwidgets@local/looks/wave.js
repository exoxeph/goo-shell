// SPDX-License-Identifier: GPL-3.0-or-later
// The new wallpaper floods out of the island as a goo wave (a wobbling circle with a black rim), over the old one and
// under every window. Once it covers the screen GNOME's own background is switched to it underneath, and the wave is
// taken away when GNOME has finished its own fade, so nothing jumps.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GdkPixbuf from 'gi://GdkPixbuf';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {shaderEffect, effectPoint} from '../dashboard/shader.js';
import {islandRect} from '../dashboard/growth.js';

Gio._promisify(Gio.File.prototype, 'read_async');
Gio._promisify(Gio.File.prototype, 'replace_contents_async');
Gio._promisify(GdkPixbuf.Pixbuf, 'new_from_stream_at_scale_async', 'new_from_stream_finish');

const CACHE = GLib.build_filenamev([GLib.get_user_cache_dir(), 'goo-looks']);
const DURATION = 1100;
const SETTLE = 1700;   // GNOME's background fade is 1 s, once the new picture has loaded

const Wave = shaderEffect('LooksWave', {frame: 2, origin: 2, wave: 3}, `
    vec2 p = ${effectPoint('frame')};
    vec2 v = p - origin;
    float a = atan(v.y, v.x);
    float s = wave.z;
    float grow = min(1.0, wave.x / (240.0 * s));
    float wobble = (sin(a * 7.0 + wave.y * 3.1) * 16.0 + sin(a * 13.0 - wave.y * 5.3) * 7.0) * s * grow;
    float d = length(v) - wave.x - wobble;
    float inside = clamp(0.5 - d, 0.0, 1.0);
    float rim = inside - clamp(0.5 - (d + 14.0 * s), 0.0, 1.0);
    cogl_color_out = vec4(cogl_color_out.rgb * (inside - rim), inside);
`);

/** A copy of `path` cropped and scaled to cover a `width` x `height` screen, as a file St can show. */
async function cover(path, width, height, cancellable) {
    const name = GLib.compute_checksum_for_string(GLib.ChecksumType.SHA1, `${path}:${width}x${height}`, -1);
    const target = GLib.build_filenamev([CACHE, 'screen-' + name + '.jpg']);
    const [, sourceWidth, sourceHeight] = GdkPixbuf.Pixbuf.get_file_info(path);
    if (!sourceWidth || !sourceHeight)
        throw new Error('not a picture');
    const scale = Math.max(width / sourceWidth, height / sourceHeight);
    const w = Math.ceil(sourceWidth * scale), h = Math.ceil(sourceHeight * scale);
    if (GLib.file_test(target, GLib.FileTest.EXISTS))
        return target;
    const stream = await Gio.File.new_for_path(path).read_async(GLib.PRIORITY_DEFAULT, cancellable);
    let pixbuf;
    try {
        pixbuf = await GdkPixbuf.Pixbuf.new_from_stream_at_scale_async(stream, w, h, false, cancellable);
    } finally {
        stream.close(null);
    }
    const screen = pixbuf.new_subpixbuf(Math.floor((w - width) / 2), Math.floor((h - height) / 2), width, height);
    const [, bytes] = screen.save_to_bufferv('jpeg', ['quality'], ['92']);
    GLib.mkdir_with_parents(CACHE, 0o700);
    await Gio.File.new_for_path(target).replace_contents_async(bytes, null, false,
        Gio.FileCreateFlags.REPLACE_DESTINATION, cancellable);
    return target;
}

export class WaveTransition {
    constructor() {
        this._actors = [];
        this._timers = [];
        this._cancel = null;
    }

    /** Floods `path` over every screen, calls `swap()` once it covers them, `done()` when it has gone. */
    async run(path, swap, done) {
        this.stop();
        const cancel = this._cancel = new Gio.Cancellable();
        const group = Main.layoutManager._backgroundGroup;
        const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const monitors = Main.layoutManager.monitors;
        let files;
        try {
            files = await Promise.all(monitors.map(m => cover(path, m.width, m.height, cancel)));
        } catch (e) {
            if (!cancel.is_cancelled()) {
                console.log('deskwidgets: wallpaper wave skipped: ' + e.message);
                swap();
                done?.();
            }
            return;
        }
        if (cancel.is_cancelled() || !group)
            return;
        const island = islandRect(scale);
        const waves = monitors.map((m, i) => {
            const actor = new St.Widget({x: m.x, y: m.y, width: m.width, height: m.height,
                style: `background-image: url("file://${files[i]}"); background-size: cover;`});
            const effect = new Wave();
            actor.add_effect(effect);
            group.add_child(actor);
            this._actors.push(actor);
            const primary = m.index === Main.layoutManager.primaryIndex;
            const origin = primary ? [(island[0] + island[2]) / 2 - m.x, island[3] - m.y] : [m.width / 2, 0];
            const far = Math.max(...[[0, 0], [m.width, 0], [0, m.height], [m.width, m.height]]
                .map(([x, y]) => Math.hypot(x - origin[0], y - origin[1]))) + 60 * scale;
            return {actor, effect, origin, far, frame: [m.width, m.height]};
        });
        const start = GLib.get_monotonic_time();
        const clock = new Clutter.Timeline({actor: waves[0].actor, duration: 1000, repeat_count: -1});
        this._clock = clock;
        clock.connect('new-frame', () => {
            const t = Math.min(1, (GLib.get_monotonic_time() - start) / 1000 / DURATION);
            // slow out of the island, fast across the screen, easing into the corners
            const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
            const time = (GLib.get_monotonic_time() - start) / 1e6;
            for (const w of waves)
                w.effect.setUniforms({frame: w.frame, origin: w.origin, wave: [w.far * e, time, scale]});
            if (t >= 1) {
                clock.stop();
                this._clock = null;
                for (const w of waves)
                    w.actor.remove_effect(w.effect);
                swap();
                this._timers.push(GLib.timeout_add(GLib.PRIORITY_DEFAULT, SETTLE, () => {
                    this._timers = [];
                    for (const w of waves)
                        w.actor.ease({opacity: 0, duration: 250, onComplete: () => w.actor.destroy()});
                    this._actors = [];
                    done?.();
                    return GLib.SOURCE_REMOVE;
                }));
            }
        });
        for (const w of waves)
            w.effect.setUniforms({frame: w.frame, origin: w.origin, wave: [0, 0, scale]});
        clock.start();
    }

    stop() {
        this._cancel?.cancel();
        this._cancel = null;
        this._clock?.stop();
        this._clock = null;
        for (const id of this._timers)
            GLib.Source.remove(id);
        this._timers = [];
        for (const actor of this._actors)
            actor.destroy();
        this._actors = [];
    }
}
