// SPDX-License-Identifier: GPL-3.0-or-later
// Where Zorin's taskbar has its things now, and so where the goo behind them belongs.
import Meta from 'gi://Meta';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const GAP = 2, PAD = 10;    // CSS px: pill inset, pill padding

export function rectOf(actor) {
    if (!actor?.mapped)
        return null;
    const [x, y] = actor.get_transformed_position();
    const [w, h] = actor.get_transformed_size();
    return Number.isFinite(x) && Number.isFinite(y) && w > 1 && h > 1 ? [x, y, x + w, y + h] : null;
}

// left and right ends, on screen, of what is really drawn inside an actor
function reach(actor, ends) {
    if (!actor?.visible || !actor.mapped)
        return;
    const children = actor.get_children();
    const leaf = !children.length || actor instanceof St.Button || actor.has_style_class_name?.('panel-button') ||
        actor.has_style_class_name?.('dash-item-container');
    if (!leaf) {
        children.forEach(child => reach(child, ends));
        return;
    }
    const [x] = actor.get_transformed_position();
    const [width] = actor.get_transformed_size();
    if (width > 1 && Number.isFinite(x)) {
        ends[0] = Math.min(ends[0], x);
        ends[1] = Math.max(ends[1], x + width);
    }
}

function windowAtBar(monitor, top, scale) {
    const workspace = global.workspace_manager.get_active_workspace();
    const margin = 12 * scale;
    return global.get_window_actors().some(actor => {
        const w = actor.meta_window;
        if (!w || w.minimized || !w.showing_on_its_workspace() || w.get_workspace() !== workspace ||
            w.get_window_type() !== Meta.WindowType.NORMAL || w.is_hidden?.())
            return false;
        const r = w.get_frame_rect();
        const maximized = w.is_maximized?.() ?? w.get_maximized() === Meta.MaximizeFlags.BOTH;
        return r.x < monitor.x + monitor.width && r.x + r.width > monitor.x &&
            (maximized || w.is_fullscreen() || r.y + r.height >= top - margin);
    });
}

/** Puts into blobbar's record of one taskbar: its place, its canvas's, and what the goo is to grow to (`goal`). */
export function measure(bar, scale) {
    const {panel, canvas} = bar;
    const monitor = panel.monitor;
    // about to be laid out again, as while an app comes in, it tells the height it would like, not the one it has
    const row = bar.row = panel.panel.mapped && !panel.panel.has_allocation() && bar.row || rectOf(panel.panel);
    canvas.visible = Boolean(row) && panel.panelBox.visible && !Main.overview.visible;
    if (!canvas.visible || !monitor)
        return;
    // the canvas: the bar plus the room the previews may take above it
    // only as tall as the bar plus the previews' own room, so each frame stays cheap
    const room = Math.min(monitor.height, Math.round(monitor.y + monitor.height - bar.menu.y + 24 * scale));
    canvas.set_position(monitor.x, monitor.y + monitor.height - room);
    canvas.set_size(monitor.width, room);
    bar.origin = [monitor.x, monitor.y + monitor.height - room];
    bar.top = row[1];

    const left = [Infinity, -Infinity], right = [Infinity, -Infinity];
    reach(panel._leftBox, left);
    reach(panel.taskbar?._box, left);
    reach(panel._centerBox, right);
    reach(panel._rightBox, right);
    reach(panel._showDesktopButton, right);
    reach(panel.statusArea?.activities?.container, right);
    bar.end = right[0];
    const gap = GAP * scale, pad = PAD * scale;
    const y1 = row[1] + gap, y2 = row[3] - gap;
    bar.scale = scale;
    // what is sinking keeps its goo until it is under
    left[1] = Math.max(left[1], Math.min(bar.crew?.reach ?? -Infinity, monitor.x + monitor.width) - pad);
    const pill = ([a, b], low, high) => b > a
        ? [Math.max(low, a - pad), y1, Math.min(high, b + pad), y2] : null;
    const edgeL = monitor.x + gap, edgeR = monitor.x + monitor.width - gap;
    bar.goal = {
        pills: [pill(left, edgeL, edgeR), pill(right, edgeL, edgeR)],
        hover: null,
    };
    // a window down at the bar: the two pills reach for each other and melt into one bar, so no strip of
    // wallpaper shows between them; on a clear desktop they part again
    if (windowAtBar(monitor, row[1], scale) && bar.goal.pills.every(Boolean)) {
        const mid = monitor.x + monitor.width / 2;
        bar.goal.pills = [[edgeL, y1, mid + 60 * scale, y2], [mid - 60 * scale, y1, edgeR, y2]];
    }

    const [px, py] = global.get_pointer();
    if (py >= row[1] && py <= row[3]) {
        for (const icon of panel.taskbar?._box?.get_children() ?? []) {
            const r = rectOf(icon);
            if (r && px >= r[0] && px <= r[2]) {
                bar.goal.hover = [r[0] + 3 * scale, r[2] - 3 * scale];
                break;
            }
        }
    }
}
