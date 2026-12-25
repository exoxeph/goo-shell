// SPDX-License-Identifier: GPL-3.0-or-later
// The gallery comes out the way Isle's island opens: one black body hanging from the top edge, widening and
// dropping on the island's own spring, with its shoulders, and the content travelling with the shape.
// Spring values follow Isle (https://github.com/zickrian/isle, Copyright (C) 2026 zickrian, GPL-3.0-or-later).
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import {Spring} from '../dashboard/spring.js';
import {tempo} from '../tempo.js';

const ISLE = {stiffness: 155, damping: 25};

const clamp = v => Math.max(0, Math.min(1, v));

// The concave corner where the body meets the top of the screen. Painted once, then only moved.
function shoulder(size, mirror) {
    const area = new St.DrawingArea({width: size, height: size});
    area.connect('repaint', () => {
        const cr = area.get_context();
        const [w, h] = area.get_surface_size();
        if (mirror) {
            cr.translate(w, 0);
            cr.scale(-1, 1);
        }
        cr.moveTo(0, 0);
        cr.lineTo(w, 0);
        cr.lineTo(w, h);
        cr.curveTo(w, h * 0.45, w * 0.55, 0, 0, 0);
        cr.closePath();
        cr.setSourceRGB(0, 0, 0);
        cr.fill();
        cr.$dispose();
    });
    return area;
}

export class Notch {
    /** `place(actor)` puts the body under the island, so the island's tabs sit on it. */
    constructor(scale, place) {
        this.scale = scale;
        this.actor = new St.Widget({width: global.stage.width, height: global.stage.height});
        this.body = new St.Widget();
        this.left = shoulder(28 * scale, false);
        this.right = shoulder(28 * scale, true);
        for (const part of [this.body, this.left, this.right])
            this.actor.add_child(part);
        place(this.actor);
        this.progress = 0;
    }

    /** `from`, `to`: [left, top, right, bottom]. `content` shows through the body as it grows. */
    move(from, to, content, opening, config, done) {
        this.halt();
        const spring = new Spring(this.progress, {...(config ?? ISLE), eps: 0.001});
        spring.target = opening ? 1 : 0;
        const clock = this.clock = new Clutter.Timeline({actor: this.actor, duration: 1000, repeat_count: -1});
        let last = 0;
        const draw = this.draw = p => {
            const [x1, y1, x2, y2] = from.map((v, i) => v + (to[i] - v) * p);
            const x = Math.round(x1), y = Math.round(y1), w = Math.round(x2 - x1), h = Math.round(y2 - y1);
            const radius = Math.round((18 + 14 * p) * this.scale);
            this.body.set_position(x, y);
            this.body.set_size(w, h);
            this.body.style = `background-color: black; border-radius: 0 0 ${radius / this.scale}px ${radius / this.scale}px;`;
            this.left.set_position(x - this.left.width, y);
            this.right.set_position(x + w, y);
            const [cx, cy] = content.get_position();
            content.set_clip(x - cx, y - cy, w, h);
            content.opacity = Math.round(255 * clamp(opening ? (p - 0.15) / 0.5 : (p - 0.4) / 0.5));
        };
        const finish = () => {
            this.halt();
            this.progress = spring.target;
            draw(this.progress);
            if (opening)
                content.remove_clip();
            if (!early)
                done?.();
        };
        // Opening, it has as good as landed a little before the spring is fully at rest.
        let early = false;
        clock.connect('new-frame', () => {
            const now = GLib.get_monotonic_time();
            const dt = last ? Math.min((now - last) / 1e6, 1 / 30) : 1 / 60;
            last = now;
            const settled = spring.step(dt * tempo.pace);
            this.progress = spring.value;
            if (settled)
                return finish();
            draw(clamp(spring.value));
            if (opening && !early && spring.value >= 0.99) {
                early = true;
                done?.();
            }
        });
        draw(this.progress);
        if (!St.Settings.get().enable_animations)
            return finish();
        clock.start();
    }

    /** Whether it is on its way. */
    get moving() {
        return !!this.clock;
    }

    halt() {
        this.clock?.stop();
        this.clock = null;
    }

    destroy() {
        this.halt();
        this.actor.destroy();
    }
}
