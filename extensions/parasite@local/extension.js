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
import {setSpeed, setStrength, setStyle} from './mood.js';
import {toned} from './tone.js';
import {Apps} from './venom/windows.js';
import {Barbs} from './venom/barbs.js';
import {Lines} from './venom/dialogs.js';
import {Falls} from './venom/falls.js';
import {Flood} from './venom/flood.js';
import {Github} from './venom/github.js';
import {Grab} from './venom/grasp.js';
import {Venom} from './venom/island.js';
import {Spills} from './venom/menus.js';
import {Bar} from './venom/panel.js';
import {Tide} from './venom/tide.js';
import {Pods} from './venom/desk.js';
import {Stretch} from './venom/preview.js';

// what a part follows besides its own switch; Venom's parts draw what they have an own way for, and Lite's the rest
const FOLLOWS = {reactions: ['reactions', 'strength'], venom: ['style', 'island'], barbs: ['style', 'island'],
    github: ['style', 'menus'], grab: ['style', 'switcher'], flood: ['style'], bar: ['style'], stretch: ['style'], pods: ['style'],
    apps: ['style', 'windows'], spills: ['style', 'menus'], lines: ['style', 'dialogs'], falls: ['style'], tide: ['style']};

export default toned(class Parasite extends Extension {
    enable() {
        if (this._on)           // GNOME can tell it twice to start, or to stop, when its rounds of restarts overlap
            return;
        this._on = true;
        this._parts = [];
        this._settings = this.getSettings();
        this._signals = [];
        for (const [key, set] of [['strength', setStrength], ['speed', setSpeed], ['style', setStyle]]) {
            const read = () => set(this._settings.get_string(key));
            read();
            this._signals.push(this._settings.connect(`changed::${key}`, read));
        }
        for (const Part of [Menus, Switcher, Dialogs, Windows, Island, Reactions, Github, Spills, Lines, Falls, Tide, Grab, Flood, Bar, Stretch, Pods, Apps, Venom, Barbs]) {
            const key = Part.name.toLowerCase();
            const sync = () => this._sync(Part, key);
            for (const name of FOLLOWS[key] ?? [key])
                this._signals.push(this._settings.connect(`changed::${name}`, sync));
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
        for (const id of this._signals)
            this._settings.disconnect(id);
        this._signals = [];
        this._settings = null;
        for (const part of this._parts)
            this._quietly(() => part.disable());
        this._parts = [];
        delete globalThis.__parasiteTest;
    }

    _wanted(key) {
        if (FOLLOWS[key]?.[0] === 'style')
            return this._settings.get_string('style') === 'venom' && FOLLOWS[key].slice(1).every(name => this._settings.get_boolean(name));
        return this._settings.get_boolean(key) && !(key === 'reactions' && this._settings.get_string('strength') === 'off');
    }

    _sync(Part, key) {
        const active = this._parts.find(part => part.name === key);
        if (!this._wanted(key)) {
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

    /** For the dashboard: Venom's way of opening one of its pages (venom/flood.js), or null. */
    flood(page) {
        return this._parts?.find(part => part.name === 'flood')?.pool(page) ?? null;
    }

    /** For the bar styles: Venom's goo for the top bar (venom/panel.js), or null. */
    bar(page) {
        return this._parts?.find(part => part.name === 'bar')?.pane(page) ?? null;
    }

    /** For the taskbar's look: Venom's goo for previews that open (venom/preview.js), or null. */
    stretch(page) {
        return this._parts?.find(part => part.name === 'stretch')?.pane(page) ?? null;
    }

    /** For the desktop pods: Venom's goo for those that open (venom/desk.js), or null. */
    pods(page) {
        return this._parts?.find(part => part.name === 'pods')?.pane(page) ?? null;
    }

    /** For what hangs from the island: whether Venom's goo opens or closes `box` (venom/falls.js). */
    falls(box, opening, options) {
        return this._parts?.find(part => part.name === 'falls')?.toggle(box, opening, options) ?? false;
    }

    /** For the wallpaper picker: whether Venom's goo brings the new picture `actor` (venom/tide.js). */
    tide(actor, options) {
        return this._parts?.find(part => part.name === 'tide')?.bring(actor, options) ?? false;
    }

    /** For the taskbar's own drops: whether Venom takes this window down (venom/windows.js). */
    sinks(actor) {
        return this._parts?.find(part => part.name === 'apps')?.takes(actor) ?? false;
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
});
