// SPDX-License-Identifier: GPL-3.0-or-later
// The cat's things in the looks (widgets/<piece>/faces.js): on a tile, of glass, or built from blocks. A piece is {back(pen), front(pen)
// or null, at: where the cat's feet go, bare: it stands on the desktop without a tile, name: on the frame in Terminal, feel: for the cat}, 204 wide.
import {channels, mix} from '../looks/tokens.js';
import {blank} from './kit.js';
import {trace} from './path.js';
import GLib from 'gi://GLib';
import St from 'gi://St';

const WIDE = 204;

/** Draws paths, circles and blocks in the colours of the look. A colour is one of the look's (body, up, hi, accent …) or any other. */
class Pen {
    constructor(cr, colors) {
        Object.assign(this, {cr, colors});
    }

    _ink(color, alpha = 1) {
        const [r, g, b, a] = channels(this.colors[color] ?? color);
        this.cr.setSourceRGBA(r, g, b, a * alpha);
    }

    /** `share` of the wallpaper's colour in `ground`. */
    tint(share, ground) {
        return mix(this.colors.accent, ground, share);
    }

    fill(path, color, alpha) {
        trace(this.cr, path);
        this._ink(color, alpha);
        this.cr.fill();
    }

    line(path, color, width = 1.2, alpha = 1) {
        trace(this.cr, path);
        this._ink(color, alpha);
        this.cr.setLineCap(1);
        this.cr.setLineJoin(1);
        this.cr.setLineWidth(width);
        this.cr.stroke();
    }

    oval(x, y, rx, ry, color, alpha) {
        const {cr} = this;
        cr.save();
        cr.translate(x, y);
        cr.scale(rx, ry);
        cr.newPath();
        cr.arc(0, 0, 1, 0, Math.PI * 2);
        cr.restore();
        this._ink(color, alpha);
        cr.fill();
    }

    /** Blocks on a grid of 8, a letter each: a(ccent), d and e (less of it), g(rey). */
    blocks(rows, x, y) {
        const inks = {a: 'accent', d: this.tint(0.55, '#16181c'), e: this.tint(0.26, '#16181c'), g: '#3a3f49'};
        rows.forEach((row, j) => [...row].forEach((letter, i) => {
            if (!inks[letter])
                return;
            this.cr.rectangle(x + i * 8, y + j * 8, 6.4, 6.4);
            this._ink(inks[letter]);
            this.cr.fill();
        }));
    }
}

/** A picture of `draws` (functions of a Pen) as wide as its place, the piece in the middle of it. */
export function picture(kit, parent, more, ...draws) {
    return kit.draw(parent, more, (cr, width) => {
        cr.translate((width - WIDE) / 2, 0);
        const pen = new Pen(cr, kit.colors);
        draws.forEach(draw => draw?.(pen));
    });
}

/** `draw()` when a card is seen again, and every `often` minutes (0: never) while it is. */
export function whileSeen(often, draw) {
    let timer = 0, seen = false;
    const set = active => {
        if (active === seen)
            return;
        seen = active;
        if (timer)
            GLib.source_remove(timer);
        timer = 0;
        if (!active)
            return;
        draw();
        if (often) {
            timer = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, often * 60, () => {
                draw();
                return GLib.SOURCE_CONTINUE;
            });
        }
    };
    return set;
}

/** The card of a piece of furniture; the same for the cat as furniture() in furniture.js. `often`: minutes between two pictures. */
export function dressed({kit, face: {back, front = null, at: [x, y], name, feel = null}, width, preview}, often) {
    const {actor, sheet, body} = blank(kit), scale = () => St.ThemeContext.get_for_stage(global.stage).scale_factor;
    actor.add_style_class_name('dw-furniture');
    if (name)
        kit.head(body, name);
    const area = picture(kit, null, {x_expand: true, y_expand: true}, back, front);
    sheet.insert_child_below(area, body);
    const setActive = whileSeen(preview ? 0 : often, () => area.queue_repaint());
    return {
        actor, sheet, width,
        setAccent: () => area.queue_repaint(),
        setActive,
        destroy() {
            setActive(false);
            actor.destroy();
        },
        seat: () => ({x: ((width - WIDE) / 2 + x) * scale(), y: y * scale()}),
        front: front && (() => {
            const s = scale(), own = picture(kit, null, {width: WIDE * s, height: Math.max(96, y) * s}, front);
            return Object.assign(own, {spot: {x: x * s, y: y * s}});
        }),
        feel: () => feel,
        sit() {},
    };
}
