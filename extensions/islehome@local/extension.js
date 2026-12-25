// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import {attach, inspect, rulesFor} from './home.js';
import {widgetTab} from './widgetTab.js';
import {state} from './models.js';
import {Signals, current} from './signals.js';

const uuid = 'isle@zickrian.github.io';

export default class IsleHome extends Extension {
    enable() {
        if (this._on)           // GNOME can tell it twice to start, or to stop, when its rounds of restarts overlap
            return;
        this._on = true;
        this._settings = this.getSettings();
        this._signals = new Signals();
        this._panelSignals = new Signals(source => {
            if (this._pill === source)
                this._pill = null;
            this._queuePanel();
        });
        this._generation = 0;
        this._token = {};
        this._failed = new WeakSet();
        this._logged = false;
        this._signals.connect(this._settings, 'changed', (_, key) => {
            if (key !== 'pill-click')
                this._refresh();
        });
        this._signals.connect(Main.extensionManager, 'extension-state-changed', (_, extension) => {
            if (extension.uuid === uuid)
                this._queue();
        });

        // Isle builds across several idle turns. The island joins uiGroup
        // just before the last one. Let it finish wiring its own signals.
        const group = Main.layoutManager.uiGroup;
        const added = ['child-added', 'actor-added'].find(name =>
            GObject.signal_lookup(name, group.constructor.$gtype));
        if (added) {
            this._signals.connect(group, added, (_, actor) => {
                if (actor.name === 'isleIsland')
                    this._queue();
            });
        }
        this._signals.connect(Main.sessionMode, 'updated', () => this._queuePanel());
        this._syncPanel();
        if (GLib.getenv('SHOT_OUT') !== null) {
            this._test = {
                widgetTab: () => this._target?.widgets?.tab,
                openHome: () => this._open(),
                cards: () => (this._target?.home._shown ?? []).map(name => name === 'idleMusic' ? 'music' : name),
                layout: () => this._target?.measure?.() ?? null,
                state,
            };
            globalThis.__isleHomeTest = this._test;
        }
        this._queue();
    }

    _queuePanel() {
        if (this._panelIdle || !this._settings)
            return;
        this._panelIdle = GLib.idle_add(GLib.PRIORITY_LOW, () => {
            this._panelIdle = 0;
            this._syncPanel();
            return GLib.SOURCE_REMOVE;
        });
    }

    _syncPanel() {
        this._panelSignals.clear();
        this._pill = null;
        const pill = current(Main.panel.statusArea.quickSettings);
        if (!Main.sessionMode.isLocked && pill instanceof St.Widget &&
            typeof pill.menu?.toggle === 'function') {
            this._pill = pill;
            this._panelSignals.connect(pill, 'captured-event', (_, event) => this._press(event));
            // Panel creates the indicators asynchronously. Coalesce the
            // menu's batch of additions into one lookup after setup.
            const grid = current(pill.menu._grid);
            if (grid instanceof Clutter.Actor)
                this._panelSignals.connect(grid, 'child-added', () => this._queuePanel());
        }
        for (const name of ['controls', 'actions'])
            this._target?.home._cards.get(name)?.rebind?.();
    }

    _queue() {
        if (this._idle || !this._settings)
            return;
        this._idle = GLib.idle_add(GLib.PRIORITY_LOW, () => {
            this._idle = 0;
            this._find().catch(error => this._warn(error.message));
            return GLib.SOURCE_REMOVE;
        });
    }

    async _find() {
        const token = this._token;
        const generation = ++this._generation;
        const extension = Main.extensionManager.lookup(uuid);
        const controller = extension?.stateObj?._controller;
        if (controller && controller === this._target?.controller) {
            const {view, home} = this._target;
            if (controller._expanded === view && view.pageNamed?.('home') === home)
                return;
        }
        this._detach();
        if (!controller || controller._destroying || this._failed.has(controller)) {
            if (extension?.stateObj && !('_controller' in extension.stateObj) && extension.state === 1)
                this._warn('controller');
            return;
        }
        if (controller._building)
            return;
        try {
            const rules = await rulesFor(extension);
            if (this._token !== token || this._generation !== generation ||
                controller !== extension.stateObj?._controller || controller._destroying)
                return;
            const target = inspect(controller);
            this._target = target;
            target.signals = new Signals(() => {
                // The view is being destroyed. Its cards go with it.
                if (this._target === target) {
                    this._target = null;
                    target.widgets?.destroy();
                    target.signals.clear();
                    this._queue();
                }
            });
            target.signals.connect(target.island, 'captured-event', (_, event) =>
                this._press(event, true));
            target.signals.watch(target.home);
            attach(target, this._settings, rules, error => this._fail(controller, error));
            target.widgets = widgetTab(target);
            this._refresh();
        } catch (error) {
            if (this._token === token && this._generation === generation)
                this._fail(controller, error);
        }
    }

    _refresh() {
        const target = this._target;
        if (!target)
            return;
        try {
            target.refresh();
        } catch (error) {
            this._fail(target.controller, error);
        }
    }

    _press(event, grabbed = false) {
        if (!this._pill || event.type() !== Clutter.EventType.BUTTON_PRESS ||
            event.get_button() !== Clutter.BUTTON_PRIMARY)
            return Clutter.EVENT_PROPAGATE;
        // Isle's modal grab gets outside presses first and normally forwards
        // them straight to menu.toggle(), skipping the pill's event handler.
        if (grabbed) {
            const actor = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, ...event.get_coords());
            if (!actor || !this._pill.contains(actor))
                return Clutter.EVENT_PROPAGATE;
        }
        const mode = this._settings.get_string('pill-click');
        if (mode === 'nothing' || (mode === 'island-home' && this._open()))
            return Clutter.EVENT_STOP;
        return Clutter.EVENT_PROPAGATE;
    }

    _open() {
        const target = this._target;
        if (!target)
            return false;
        const {controller, island, home, view} = target;
        try {
            if (controller._destroying || !island.visible || !home.available ||
                Main.extensionManager.lookup(uuid)?.stateObj?._controller !== controller ||
                view.pageNamed('home') !== home || Main.sessionMode.isLocked)
                return false;
            controller.expand('home');
            if (view.page !== home || !this._target)
                return false;
            controller._holdOpen();
            return true;
        } catch (error) {
            this._fail(controller, error);
            return false;
        }
    }

    _warn(reason) {
        if (!this._logged)
            console.warn(`islehome: Isle changed (${reason}), leaving Home as it is`);
        this._logged = true;
    }

    _fail(controller, error) {
        this._warn(error.message);
        this._failed.add(controller);
        if (this._target?.controller === controller)
            this._detach();
    }

    _detach() {
        const target = this._target;
        this._target = null;
        if (!target)
            return;
        try {
            target.signals.clear();
            target.widgets?.destroy();
            target.restore?.();
        } catch (error) {
            this._warn(error.message);
        }
    }

    disable() {
        if (!this._on)
            return;
        this._on = false;
        this._token = null;
        if (this._idle)
            GLib.Source.remove(this._idle);
        this._idle = 0;
        if (this._panelIdle)
            GLib.Source.remove(this._panelIdle);
        this._panelIdle = 0;
        this._panelSignals.clear();
        this._signals.clear();
        this._detach();
        this._settings = this._pill = null;
        if (this._test && globalThis.__isleHomeTest === this._test)
            delete globalThis.__isleHomeTest;
        this._test = null;
    }
}
