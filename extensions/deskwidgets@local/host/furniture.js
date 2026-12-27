// SPDX-License-Identifier: GPL-3.0-or-later
// Something for the cat, standing on the desktop itself, without a card around it. A piece is a picture of 176 by `high` css
// pixels, the place in it where the cat sits, and what of it is in front of the cat then. It is furniture without a cat as well.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import {VERTICAL} from '../box.js';

const WIDE = 176, EDGE = 2, AIR = 8;        // css px: the picture, the card's border and its padding (stylesheet.css)

export const oval = (cr, x, y, rx, ry, from = 0, to = Math.PI * 2) => {
    cr.save();
    cr.translate(x, y);
    cr.scale(rx, ry);
    cr.arc(0, 0, 1, from, to);
    cr.restore();
};
/** Fills and, with `line`, outlines what was drawn last. */
export const paint = (cr, fill, line = null, width = 2) => {
    cr.setSourceRGBA(...fill);
    if (!line)
        return cr.fill();
    cr.fillPreserve();
    cr.setLineWidth(width);
    cr.setSourceRGBA(...line);
    return cr.stroke();
};
export const slab = (cr, x, y, w, h, r) => {
    cr.newSubPath();
    for (const [cx, cy, a] of [[x + w - r, y + r, -1], [x + w - r, y + h - r, 0], [x + r, y + h - r, 1], [x + r, y + r, 2]])
        cr.arc(cx, cy, r, a * Math.PI / 2, (a + 1) * Math.PI / 2);
    cr.closePath();
};
const channels = color => [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255);

/** `back(cr, state)` and `front(cr, state)` draw it; state: {color, sat (the pose it is sat on in, or false), used}.
 *  `often`: minutes after which it looks different by itself. */
export function furniture({preview, width}, {high, spot: [sx, sy], back, front = null, often = 0}) {
    const actor = new St.BoxLayout({...VERTICAL, reactive: true, style_class: 'dw-card dw-furniture'});
    const state = {color: [0.87, 0.47, 0.42], sat: false, used: false};
    const scale = () => St.ThemeContext.get_for_stage(global.stage).scale_factor;
    const picture = draw => {
        const area = new St.DrawingArea({style: `width: ${WIDE}px; height: ${high}px;`, x_align: Clutter.ActorAlign.CENTER});
        area.connect('repaint', () => {
            const cr = area.get_context(), k = area.get_surface_size()[0] / WIDE;
            cr.scale(k, k);
            draw(cr, state);
            cr.$dispose();
        });
        return area;
    };
    const area = picture((cr, now) => {
        back(cr, now);
        front?.(cr, now);
    });
    actor.add_child(area);
    let timer = 0, gone = false;
    const stop = () => {
        if (timer)
            GLib.source_remove(timer);
        timer = 0;
    };
    return {
        actor, width,
        setAccent(color) {
            state.color = channels(color);
            area.queue_repaint();
        },
        setActive(active) {
            stop();
            area.queue_repaint();
            if (active && often && !preview) {
                timer = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, often * 60, () => {
                    area.queue_repaint();
                    return GLib.SOURCE_CONTINUE;
                });
            }
        },
        destroy() {
            stop();
            gone = true;
            actor.destroy();
        },
        // ── for the cat: where its feet go in the card, what is in front of it, and that it is there ──
        seat: () => ({x: ((width - WIDE) / 2 + sx) * scale(), y: (EDGE + AIR + sy) * scale()}),
        front: front && (() => {
            const own = picture(front), k = scale();
            own.set_size(WIDE * k, high * k);
            return Object.assign(own, {spot: {x: sx * k, y: sy * k}});
        }),
        sit(pose) {
            // the cat may leave after the card did
            Object.assign(state, {sat: pose, used: true});
            if (!gone)
                area.queue_repaint();
        },
    };
}
