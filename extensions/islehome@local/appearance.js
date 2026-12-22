// SPDX-License-Identifier: GPL-3.0-or-later
import Cairo from 'cairo';
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {box, center, icon, label} from './widgets.js';

const styles = new Map([['grouped', 'Grouped'], ['spread', 'Spread'], ['capsule', 'One island'], ['bezel', 'Bezel']]);

// Let Bar Styles save and apply the choice, just as it does from the panel.
// Its timer uses the in-memory mode and never reads the file back.
function choice() {
    const bar = Main.extensionManager.lookup('barstyles@local')?.stateObj;
    if (!bar?._button || Main.panel.statusArea['barstyles@local'] !== bar._button ||
        !styles.has(bar._mode) || (!(bar._items instanceof Map) && !Array.isArray(bar._items)))
        return null;
    const keys = [...styles.keys()];
    const next = keys[(keys.indexOf(bar._mode) + 1) % keys.length];
    const item = bar._items instanceof Map ? bar._items.get(next)
        : bar._items.find(pair => Array.isArray(pair) && pair[0] === next)?.[1];
    return typeof item?.activate === 'function' ? {mode: bar._mode, item} : null;
}

// A small live diagram of the panel against a dusk landscape.
function preview(area, mode) {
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

export function appearance(settings) {
    const backdrop = new St.Widget({layout_manager: new Clutter.BinLayout(), x_expand: true, y_expand: true});
    const drawing = new St.DrawingArea({x_expand: true, y_expand: true});
    backdrop.add_child(drawing);
    const footer = box('ih-preview-footer');
    footer.y_align = Clutter.ActorAlign.END;
    const lines = box('', true);
    lines.y_align = center;
    const title = label('Bar style', 'isle-home-row-title');
    const detail = label('', 'ih-detail');
    lines.add_child(title);
    lines.add_child(detail);
    footer.add_child(icon('view-grid-symbolic'));
    footer.add_child(lines);
    footer.add_child(icon('go-next-symbolic', 13));
    backdrop.add_child(footer);
    const button = new St.Button({style_class: 'ih-preview', can_focus: true, child: backdrop});
    let mode;
    drawing.connect('repaint', () => preview(drawing, mode));
    function refresh() {
        const selected = choice();
        mode = selected?.mode;
        title.text = selected ? 'Bar style' : 'Isle settings';
        detail.text = selected ? styles.get(mode) : 'Appearance and pages';
        button.accessible_name = title.text + ', ' + detail.text;
        drawing.queue_repaint();
    }
    button.connect('clicked', () => {
        const selected = choice();
        if (selected) {
            try {
                selected.item.activate(Clutter.get_current_event?.() ?? null);
                refresh();
                return;
            } catch (error) {
                console.warn('islehome: Bar style unavailable (' + error.message + ')');
            }
        }
        settings();
    });
    return {button, refresh};
}
