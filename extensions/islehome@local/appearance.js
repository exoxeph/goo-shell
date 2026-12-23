// SPDX-License-Identifier: GPL-3.0-or-later
import Cairo from 'cairo';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {box, center, icon, label} from './widgets.js';

const styles = new Map([['grouped', 'Grouped'], ['spread', 'Spread'], ['capsule', 'Island'], ['bezel', 'Bezel']]);

// The bar styles (barstyles@local) and the wallpaper picker (deskwidgets@local), when they are running.
function bar() {
    const state = Main.extensionManager.lookup('barstyles@local')?.stateObj;
    return typeof state?.select === 'function' && styles.has(state.mode) ? state : null;
}
const looks = () => Main.extensionManager.lookup('deskwidgets@local')?.stateObj?.looks ?? null;

// the dusk landscape shown when there is no wallpaper preview to put behind the bar
function landscape(cr) {
    const sky = new Cairo.LinearGradient(0, 0, 0, 136);
    sky.addColorStopRGB(0, 0.20, 0.30, 0.58);
    sky.addColorStopRGB(0.48, 0.73, 0.52, 0.69);
    sky.addColorStopRGB(0.81, 1, 0.66, 0.46);
    sky.addColorStopRGB(1, 0.75, 0.35, 0.39);
    cr.setSource(sky);
    cr.paint();
    cr.setSourceRGB(1, 0.84, 0.67);
    cr.arc(204, 85, 20, 0, 2 * Math.PI);
    cr.fill();
    function ridge(color, points) {
        cr.setSourceRGB(...color);
        cr.moveTo(0, 196);
        for (const [x, y] of points)
            cr.lineTo(x, y);
        cr.lineTo(280, 196);
        cr.closePath();
        cr.fill();
    }
    ridge([0.36, 0.34, 0.58], [[0, 90], [42, 112], [80, 83], [89, 86], [115, 61],
        [150, 95], [163, 90], [195, 115], [251, 80], [280, 93]]);
    ridge([0.23, 0.24, 0.45], [[0, 114], [80, 83], [59, 111], [91, 93], [115, 61],
        [108, 88], [121, 83], [113, 109], [160, 124], [203, 107], [244, 123], [280, 103]]);
    ridge([0.12, 0.15, 0.30], [[0, 100], [62, 119], [96, 137], [163, 130], [222, 111],
        [253, 93], [280, 79]]);
    ridge([0.065, 0.08, 0.16], [[0, 119], [73, 140], [121, 151], [204, 140], [280, 109]]);
}

// A small live diagram of the panel against a dusk landscape.
function preview(area, mode, bare) {
    const [width, height] = area.get_surface_size();
    const cr = area.get_context();
    try {
        if (width <= 0 || height <= 0)
            return;
        cr.scale(width / 280, height / 196);
        const quarter = Math.PI / 2;
        for (const [x, y, start] of [[268, 12, -1], [268, 184, 0], [12, 184, 1], [12, 12, 2]])
            cr.arc(x, y, 12, start * quarter, (start + 1) * quarter);
        cr.closePath();
        cr.clip();
        if (!bare)
            landscape(cr);

        const capsule = (x, y, w, h) => {
            const r = h / 2;
            cr.arc(x + w - r, y + r, r, -Math.PI / 2, Math.PI / 2);
            cr.arc(x + r, y + r, r, Math.PI / 2, 1.5 * Math.PI);
            cr.closePath();
            cr.fill();
        };
        const offset = mode === 'spread' || mode === 'bezel' ? 12 : 44;
        cr.setSourceRGBA(0.02, 0.025, 0.05, 0.92);
        if (mode === 'bezel') {
            // Trace the screen's inset corners, then hang the island below the band.
            cr.setSourceRGB(0, 0, 0);
            cr.moveTo(0, 0);
            cr.lineTo(280, 0);
            cr.arcNegative(268, 45, 12, 0, -quarter);
            cr.arcNegative(12, 45, 12, -quarter, -Math.PI);
            cr.closePath();
            cr.fill();
            capsule(102, 21, 76, 24);
        } else if (mode === 'capsule') {
            capsule(39, 12, 202, 21);
        } else {
            capsule(offset, 12, 46, 21);
            capsule(102, 12, 76, 21);
            capsule(234 - offset, 12, 46, 21);
        }
        cr.setSourceRGBA(1, 1, 1, 0.90);
        capsule(126, 21, 28, 3);
        for (const x of [offset + 10, 244 - offset]) {
            for (let i = 0; i < 3; i++)
                capsule(x + i * 10, 20, 5, 5);
        }
    } finally {
        cr.$dispose();
    }
}

function arrow(name, accessible, fn) {
    const button = new St.Button({style_class: 'ih-wall-arrow', can_focus: true, accessible_name: accessible,
        child: icon(name, 12), y_align: Clutter.ActorAlign.START});
    button.connect('clicked', () => {
        try {
            fn();
        } catch (error) {
            console.warn('islehome: wallpaper (' + error.message + ')');
        }
    });
    return button;
}

// Wallpaper & feel: the wallpaper itself with the top bar drawn on it. ‹ › change the wallpaper right here; a click
// opens the picker (Super+W). Without the picker it cycles the bar style, and without that it opens Isle's settings.
export function appearance(settings, collapse = null) {
    const backdrop = new St.Widget({layout_manager: new Clutter.BinLayout(), x_expand: true, y_expand: true});
    const wallpaper = new St.Widget({style_class: 'ih-wall', x_expand: true, y_expand: true});
    const drawing = new St.DrawingArea({x_expand: true, y_expand: true});
    backdrop.add_child(wallpaper);
    backdrop.add_child(drawing);
    const arrows = box('ih-wall-arrows');
    arrows.y_align = Clutter.ActorAlign.START;
    arrows.add_child(arrow('go-previous-symbolic', 'Previous wallpaper', () => looks()?.step(-1)));
    arrows.add_child(new St.Widget({x_expand: true}));
    arrows.add_child(arrow('go-next-symbolic', 'Next wallpaper', () => looks()?.step(1)));
    backdrop.add_child(arrows);
    const footer = box('ih-preview-footer');
    footer.y_align = Clutter.ActorAlign.END;
    const lines = box('', true);
    lines.y_align = center;
    const title = label('Wallpaper & feel', 'isle-home-row-title');
    const detail = label('', 'ih-detail');
    lines.add_child(title);
    lines.add_child(detail);
    const dot = new St.Widget({style_class: 'ih-accent-dot', y_align: center});
    footer.add_child(dot);
    footer.add_child(lines);
    footer.add_child(icon('go-next-symbolic', 13));
    backdrop.add_child(footer);
    const button = new St.Button({style_class: 'ih-preview', can_focus: true, child: backdrop});
    let mode, bare = false, run = 0, unwatch = null;
    drawing.connect('repaint', () => preview(drawing, mode, bare));
    async function refresh() {
        const styles_ = bar();
        const picker = looks();
        mode = styles_?.mode;
        arrows.visible = dot.visible = !!picker;
        if (picker && !unwatch)
            unwatch = picker.watch(() => refresh());
        const style = styles_ ? styles.get(mode) : null;
        if (picker) {
            title.text = 'Wallpaper & feel';
            detail.text = [style, picker.feel === 'auto' ? 'Colour from wallpaper' : 'Pinned colour'].filter(Boolean).join('  ·  ');
        } else {
            title.text = styles_ ? 'Bar style' : 'Isle settings';
            detail.text = styles_ ? style : 'Appearance and pages';
        }
        button.accessible_name = title.text + ', ' + detail.text;
        const mine = ++run;
        const path = picker?.current;
        const look = path ? await picker.look(path) : null;
        const accent = picker ? await picker.accent() : null;
        if (mine !== run)
            return;
        bare = !!look;
        wallpaper.style = look ? `background-image: url("file://${look.thumb}");` : null;
        dot.style = accent ? `background-color: ${accent};` : null;
        drawing.queue_repaint();
    }
    button.connect('clicked', () => {
        const picker = looks();
        if (picker) {
            collapse?.();
            // once Isle has let go of the keyboard
            GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
                try {
                    picker.picker.open();
                } catch (error) {
                    console.warn('islehome: wallpaper picker unavailable (' + error.message + ')');
                }
                return GLib.SOURCE_REMOVE;
            });
            return;
        }
        const styles_ = bar();
        if (styles_) {
            const keys = [...styles.keys()];
            styles_.select(keys[(keys.indexOf(styles_.mode) + 1) % keys.length]);
            refresh();
            return;
        }
        settings();
    });
    button.connect('destroy', () => {
        run++;
        unwatch?.();
        unwatch = null;
    });
    return {button, refresh};
}
