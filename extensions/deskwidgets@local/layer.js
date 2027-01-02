// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Signals} from './signals.js';

// Zorin desktopManager.js names new grids by monitor. desktopGrid.js
// replaces that title with the DING position and flags on resize.
function desktop(win) {
    return win.get_window_type() === Meta.WindowType.DESKTOP ||
        /^(Desktop Icons [0-9]+|@!-?\d+,-?\d+;BDHF)$/.test(win.get_title() ?? '');
}

// Pods that stand about the desktop (deskpods, fence.js) go over the widgets: one let go there could not be reached again.
const isPod = win => /^Desk Pod /.test(win.get_title() ?? '');
// The ones at the edge too, which open over the desktop; everywhere else their window lets the mouse through.
const isStrip = win => win.get_title() === 'Desk Pods';

export class Layer {
    _signals = new Signals();
    _windows = new Signals();
    actor = new Clutter.Actor({name: 'deskwidgets', layout_manager: new Clutter.FixedLayout()});

    constructor(refresh) {
        this._refresh = refresh;
        this.actor.hide();
        global.window_group.add_child(this.actor);
        for (const [source, events] of [
            [global.display, ['in-fullscreen-changed', 'workareas-changed']],
            [global.workspace_manager, ['active-workspace-changed']],
            [global.window_group, ['child-added', 'child-removed']],
            [Main.layoutManager, ['monitors-changed']],
            [Main.overview, ['showing', 'hidden']],
        ]) {
            for (const event of events)
                this._signals.on(source, event, () => this.queue());
        }
        this._signals.on(this.actor, 'notify::mapped', () => this.queue());
        // A restack leaves Mutter's window group with our layer above every window. Waiting for the queued pass
        // paints one frame of widgets over a maximised app (they flicker), so put it back before this returns.
        this._signals.on(global.display, 'restacked', () => this._sync());
        this.queue();
    }

    queue() {
        if (this._idle)
            return;
        this._idle = GLib.idle_add(GLib.PRIORITY_HIGH_IDLE, () => {
            this._idle = 0;
            this._sync();
            return GLib.SOURCE_REMOVE;
        });
    }

    _sync() {
        const group = global.window_group;
        const children = group.get_children().filter(a => a !== this.actor);
        let index = children.indexOf(Main.layoutManager._backgroundGroup) + 1;
        let ceiling = children.length;
        let strip = -1;
        const covers = [];
        const workspace = global.workspace_manager.get_active_workspace();
        this._windows.clear();
        children.forEach((actor, i) => {
            const win = actor.get_meta_window?.();
            if (!win)
                return;
            for (const signal of ['notify::title', 'notify::minimized',
                'notify::maximized-horizontally', 'notify::maximized-vertically'])
                this._windows.on(win, signal, () => this.queue());
            if (isPod(win)) {
                ceiling = Math.min(ceiling, i);
                return;
            }
            if (isStrip(win)) {
                strip = i;
                return;
            }
            if (desktop(win)) {
                index = i + 1;
                return;
            }
            if (!win.located_on_workspace(workspace) || !win.showing_on_its_workspace())
                return;
            ceiling = Math.min(ceiling, i);
            if (win.is_maximized?.() ?? win.get_maximized() === Meta.MaximizeFlags.BOTH) {
                this._windows.on(win, 'position-changed', () => this.queue());
                this._windows.on(win, 'size-changed', () => this.queue());
                covers.push(win.get_frame_rect());
            }
        });
        // never under Zorin's icons, whose window takes every click
        if (strip >= index)
            ceiling = Math.min(ceiling, strip);
        index = Math.min(index, ceiling);
        if (group.get_children()[index] !== this.actor)
            group.set_child_at_index(this.actor, index);
        this.actor.set_size(global.stage.width, global.stage.height);
        const monitor = Main.layoutManager.primaryIndex;
        this.actor.visible = !!Main.layoutManager.primaryMonitor && !Main.overview.visible &&
            !global.display.get_monitor_in_fullscreen(monitor);
        this._refresh(this.actor.visible && this.actor.mapped, covers);
    }

    /** Where windows lie over the desktop now. */
    windows() {
        const workspace = global.workspace_manager.get_active_workspace();
        return global.get_window_actors().map(actor => actor.get_meta_window())
            .filter(win => win && !desktop(win) && win.located_on_workspace(workspace) && win.showing_on_its_workspace())
            .map(win => win.get_frame_rect());
    }

    order() {
        return global.window_group.get_children().map(actor => {
            const win = actor.get_meta_window?.();
            if (win)
                return (desktop(win) ? 'desktop:' : 'window:') + (win.get_wm_class() || win.get_title());
            return actor === Main.layoutManager._backgroundGroup ? 'background' : actor.name || 'actor';
        });
    }

    destroy() {
        this._signals.clear();
        this._windows.clear();
        if (this._idle)
            GLib.Source.remove(this._idle);
        this.actor.destroy();
    }
}
