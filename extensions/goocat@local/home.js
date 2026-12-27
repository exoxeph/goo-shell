// SPDX-License-Identifier: GPL-3.0-or-later
// The bar the cat lives on: the primary screen's Zorin taskbar, else the top bar. It only looks. Nothing is ever put into
// the bar, so neither the taskbar nor its goo is laid out anew because of the cat.
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Signals} from './signals.js';

const TASKBAR = 'zorin-taskbar@zorinos.com';

function rect(actor) {
    if (!actor?.mapped)
        return null;
    const [x, y] = actor.get_transformed_position(), [w, h] = actor.get_transformed_size();
    return Number.isFinite(x) && w > 1 && h > 1 ? [x, y, x + w, y + h] : null;
}

// left and right ends of what is really drawn inside `actor`; its boxes are often wider than their content
function ends(actor, into) {
    if (!actor?.visible || !actor.mapped)
        return;
    const children = actor.get_children();
    if (children.length && !(actor instanceof St.Button) && !['panel-button', 'dash-item-container'].some(c => actor.has_style_class_name?.(c))) {
        children.forEach(child => ends(child, into));
        return;
    }
    const r = rect(actor);
    if (r) {
        into[0] = Math.min(into[0], r[0]);
        into[1] = Math.max(into[1], r[2]);
    }
}

export class Home {
    _signals = new Signals();
    _parts = new Signals();
    _tries = 0;

    constructor(changed) {
        this._changed = changed;
        this._signals.on(Main.layoutManager, 'monitors-changed', () => this._again());
        this._signals.on(Main.extensionManager, 'extension-state-changed', (_, ext) => {
            if (ext.uuid === TASKBAR || ext.uuid.startsWith('isle@'))
                this._again();
        });
        this._again();
    }

    // looks up the bar's parts afresh, a moment after they changed
    _again() {
        this._bar = null;
        this._tries = 0;
        this._soon();
    }

    _soon(ms = 250) {
        if (this._timer)
            return;
        this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            this._timer = 0;
            this._changed();
            return GLib.SOURCE_REMOVE;
        });
    }

    _find() {
        const all = global.zorinTaskbar?.panels ?? [];
        const panel = all.find(p => p?.isPrimary) ?? all[0];
        const long = r => r && r[2] - r[0] > 3 * (r[3] - r[1]);
        // the taskbar is there before its panels are: give it a few seconds before settling for the top bar
        if (global.zorinTaskbar && !rect(panel?.panel) && this._tries++ < 12) {
            this._soon(500);
            return null;
        }
        if (panel?.panel && panel.clipContainer && long(rect(panel.panel))) {
            return {row: panel.panel, over: panel.clipContainer, moves: [panel.panelBox, panel.clipContainer], monitor: panel.monitor,
                boxes: [panel._leftBox, panel.taskbar?._box, panel._centerBox, panel._rightBox, panel._showDesktopButton]};
        }
        const bar = Main.panel;
        if (!long(rect(bar)))
            return null;
        return {row: bar, over: Main.layoutManager.panelBox, moves: [Main.layoutManager.panelBox], monitor: Main.layoutManager.primaryMonitor,
            boxes: [bar._leftBox, bar._centerBox, bar._rightBox]};
    }

    _watch(bar) {
        this._parts.clear();
        const soon = () => this._soon(), again = () => this._again();
        // Zorin's taskbar may come (back) after we settled for the top bar, as when several add-ons are switched at once
        if (bar.row === Main.panel)
            this._parts.on(Main.layoutManager.uiGroup, 'child-added', () => global.zorinTaskbar && again());
        if (global.zorinTaskbar?.connect)
            this._parts.on(global.zorinTaskbar, 'panels-created', again);
        for (const actor of new Set([bar.row, ...bar.moves, ...bar.boxes].filter(Boolean))) {
            this._parts.on(actor, 'notify::allocation', soon);
            this._parts.on(actor, 'destroy', () => {
                this._parts.forget(actor);
                again();
            });
        }
        for (const actor of bar.boxes.filter(Boolean))
            this._parts.on(actor, 'notify::translation-x', soon);     // our bar styles slide a group aside for a wide island
        for (const actor of bar.moves.filter(Boolean)) {
            for (const what of ['visible', 'translation-y'])
                this._parts.on(actor, `notify::${what}`, soon);
        }
    }

    /** {from, to, top, bottom, taken, over}, or null while there is no bar to sit on. */
    measure() {
        const found = this._bar ?? this._find();
        if (!found)
            return null;
        if (found !== this._bar)
            this._watch(this._bar = found);
        const row = rect(found.row), {monitor} = found;
        // a bar that slid away is not there
        if (!row || !monitor || row[3] < monitor.y + 4 || row[1] > monitor.y + monitor.height - 4)
            return null;
        const taken = found.boxes.map(box => {
            const into = [Infinity, -Infinity];
            ends(box, into);
            return into;
        });
        const island = Main.layoutManager.uiGroup.get_children().find(a => a.name === 'isleIsland');
        const at = rect(island);
        if (at && at[1] < row[3] && at[3] > row[1])
            taken.push([at[0], at[2]]);
        return {row: found.row, from: row[0], to: row[2], top: row[1], bottom: row[3], over: found.over, island,
            low: row[1] > monitor.y + monitor.height / 2, taken: taken.filter(([a, b]) => b > a)};
    }

    destroy() {
        if (this._timer)
            GLib.source_remove(this._timer);
        this._timer = 0;
        this._signals.clear();
        this._parts.clear();
        this._bar = null;
    }
}
