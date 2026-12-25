// Parasite: Zorin's own shell pieces become the goo, one part at a time. A part that goes wrong turns itself off
// and leaves Zorin's normal version in place; the others carry on.
import GLib from 'gi://GLib';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {Menus} from './menus.js';
import {Switcher} from './switcher.js';
import {Dialogs} from './dialogs.js';
import {Windows} from './windows.js';
import {Island} from './island.js';
import {Reactions} from './reactions.js';
import {setSpeed, setStrength} from './mood.js';

export default class Parasite extends Extension {
    enable() {
        if (this._on)           // GNOME can tell it twice to start, or to stop, when its rounds of restarts overlap
            return;
        this._on = true;
        this._parts = [];
        this._settings = this.getSettings();
        this._signals = [];
        const strength = () => setStrength(this._settings.get_string('strength'));
        strength();
        this._signals.push(this._settings.connect('changed::strength', strength));
        const speed = () => setSpeed(this._settings.get_string('speed'));
        speed();
        this._signals.push(this._settings.connect('changed::speed', speed));
        for (const Part of [Menus, Switcher, Dialogs, Windows, Island, Reactions]) {
            const key = Part.name.toLowerCase();
            const sync = () => this._sync(Part, key);
            this._signals.push(this._settings.connect('changed::' + key, sync));
            if (Part === Reactions)
                this._signals.push(this._settings.connect('changed::strength', sync));
            sync();
        }
        // the headless test driver (it sets SHOT_OUT) steers the animation frame by frame
        if (GLib.getenv('SHOT_OUT'))
            globalThis.__parasiteTest = this;
    }

    disable() {
        if (!this._on)
            return;
        this._on = false;
        for (const id of this._signals ?? [])
            this._settings.disconnect(id);
        this._signals = [];
        this._settings = null;
        for (const part of this._parts ?? [])
            this._quietly(() => part.disable());
        this._parts = [];
        delete globalThis.__parasiteTest;
    }

    _sync(Part, key) {
        const active = this._parts.find(part => part.name === key);
        if (!this._settings.get_boolean(key) || (Part === Reactions && this._settings.get_string('strength') === 'off')) {
            if (active)
                this._drop(active);
            return;
        }
        if (active)
            return;

        // Register first so a guarded failure during startup can drop this instance too.
        const part = new Part(key, failed => this._drop(failed));
        this._parts.push(part);
        try {
            part.enable();
        } catch (e) {
            console.log(`parasite: ${key} could not start: ${e.message}`);
            this._drop(part);
        }
    }

    _drop(part) {
        if (!this._parts?.includes(part))
            return;
        this._parts = this._parts.filter(p => p !== part);
        this._quietly(() => part.disable());
    }

    _quietly(fn) {
        try {
            fn();
        } catch (e) {
            console.log(`parasite: ${e.message}`);
        }
    }

    // tests only
    freeze(t) {
        this._parts.forEach(p => p.freeze?.(t));
    }

    unfreeze() {
        this._parts.forEach(p => p.unfreeze?.());
    }

    manual(on) {
        this._parts.forEach(p => p.manual?.(on));
    }

    advance(dt) {
        return this._parts.reduce((busy, p) => p.advance?.(dt) || busy, false);
    }

    get shownCount() {
        return this._parts.reduce((n, p) => n + (p.shownCount ?? 0), 0);
    }

    get partNames() {
        return this._parts.map(p => p.name);
    }
}
