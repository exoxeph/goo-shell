// Menus: quick settings, the Zorin menu and the other top-bar and taskbar menus grow out of their button as goo.
// GNOME's own open and close still run untouched (they also unblock the menu's input when done); this only hides
// the menu's grey box while it is open and draws a goo body under it that follows where the menu really is.
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {Growth, rectOf} from './growth.js';
import {mood} from './mood.js';
import {CLEAR, Part, opacityAt} from './part.js';
import {ink} from './tone.js';

export class Menus extends Part {
    enable() {
        super.enable();
        this._states = new Map();
        this._scan();
        // menus come and go (tray icons, the taskbar rebuilding its panels): look for new ones now and then
        this._scanner = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1500, () => {
            this._guard(() => this._scan());
            return GLib.SOURCE_CONTINUE;
        });
    }

    disable() {
        if (this._scanner)
            GLib.source_remove(this._scanner);
        this._scanner = 0;
        super.disable();
        for (const state of [...(this._states?.values() ?? [])])
            this._detach(state);
        this._states = null;
    }

    // the menus of the top bar's and the taskbar's buttons
    *_candidates() {
        const panels = new Set([Main.panel, ...(global.zorinTaskbar?.panels ?? []).map(p => p?.panel)]);
        for (const panel of panels) {
            for (const button of Object.values(panel?.statusArea ?? {})) {
                for (const menu of [button?.menu, button?._menu]) {
                    if (menu instanceof PopupMenu.PopupMenu && menu._boxPointer?.bin && menu.box && menu.sourceActor)
                        yield menu;
                }
            }
        }
    }

    _scan() {
        for (const menu of this._candidates()) {
            if (!this._states.has(menu))
                this._attach(menu);
        }
    }

    _attach(menu) {
        const state = {
            menu, bp: menu._boxPointer, growth: null, dressed: false,
            // while closing, the spot the menu left from: its button can move away just then (a bar-style change
            // moves its own button to the other side as its menu closes), and the goo must still drain back
            anchor: () => {
                if (state.held)
                    return state.held;
                const rect = rectOf(menu.sourceActor);
                if (rect)
                    state.last = rect;
                return rect;
            },
            target: () => rectOf(menu.box),
            radius: () => Math.max(12 * this._scale, menu.box.get_theme_node().get_border_radius(St.Corner.TOPLEFT)),
            after: result => this._after(state, result),
            done: () => this._done(state),
        };
        state.ids = [
            menu.connect('open-state-changed', (m, open) => this._guard(() => this._toggle(state, open))),
            // PopupMenu.destroy() frees its box, boxpointer and often its button before it emits 'destroy': by
            // then there is nothing left to give its style back to, only our own goo to put away
            menu.connect('destroy', () => {
                state.gone = true;
                this._detach(state);
            }),
        ];
        this._states.set(menu, state);
        if (menu.isOpen)
            this._toggle(state, true);
    }

    _detach(state) {
        for (const id of state.ids ?? []) {
            try {
                state.menu.disconnect(id);
            } catch {
                // the menu is already gone
            }
        }
        if (!state.gone) {
            this._tint(state, 0);
            this._dress(state, false);
        }
        state.growth?.destroy();
        state.growth = null;
        this._states?.delete(state.menu);
    }

    // where a menu's goo goes: under the bar its button sits on (the taskbar's buttons already sit in blobbar's goo),
    // or, on the top bar (drawn over by Isle's glass), over the bar and under the menu, leaving from the button's edge
    _growthFor(state) {
        if (state.growth)
            return state.growth;
        const group = Main.layoutManager.uiGroup;
        // the top-level piece of the screen an actor belongs to (menus are not always direct children of it)
        const top = actor => {
            while (actor && actor.get_parent() !== group)
                actor = actor.get_parent();
            return actor;
        };
        const chrome = top(state.menu.sourceActor);
        const holder = top(state.bp);
        const inside = chrome !== Main.layoutManager.panelBox;
        const above = [inside ? chrome : null, holder].filter(Boolean);
        const lowest = above.sort((a, b) => group.get_children().indexOf(a) - group.get_children().indexOf(b))[0];
        // nowhere safe to go under the menu: no goo for it, Zorin's own box stays
        if (!lowest)
            throw new Error('the menu is not where GNOME usually puts it');
        state.growth = new Growth({inside, place: canvas => group.insert_child_below(canvas, lowest), mood});
        return state.growth;
    }

    _toggle(state, open) {
        if ([...mood.own].some(take => take(state.menu, open))) {
            // Lite's last goo of it may still be on its way back
            state.growth?.hide();
            this._done(state);
            return;
        }
        if (open) {
            state.held = null;
            const anchor = state.anchor();
            if (!anchor)
                return;
            const growth = this._growthFor(state);
            this._dress(state, true);
            state.menu.box.opacity = 0;
            growth.grow(anchor, state.bp._arrowSide !== St.Side.BOTTOM);
        } else {
            state.held = state.anchor() ?? state.last ?? null;
            state.growth?.swallow();
        }
        this._wake();
    }

    // the menu's own grey box hidden (the goo is its box now) or given back
    _dress(state, on) {
        if (on === state.dressed)
            return;
        const {menu, bp} = state;
        if (on) {
            state.oldStyle = menu.box.get_style();
            menu.box.set_style(`${state.oldStyle ?? ''} ${CLEAR}`);
            if (bp._border)
                bp._border.opacity = 0;
            if (menu.sourceActor && !state.growth?.inside)
                state.oldSourceStyle = menu.sourceActor.get_style();
        } else {
            menu.box.set_style(state.oldStyle ?? null);
            menu.box.opacity = 255;
            if (bp._border)
                bp._border.opacity = 255;
        }
        state.dressed = on;
    }

    // each frame: the menu's contents show once the body is most of the way there; the top-bar button turns to goo
    // as much as the body is there, and back as it is swallowed
    _after(state, {left, grown}) {
        if (state.growth.open)
            state.menu.box.opacity = opacityAt(grown);
        this._tint(state, 2.5 * left);
    }

    _tint(state, amount) {
        const source = state.menu.sourceActor;
        if (!source || !('oldSourceStyle' in state))
            return;
        const alpha = Math.round(Math.max(0, Math.min(1, amount)) * 100) / 100;
        if (alpha === state.tint)
            return;
        state.tint = alpha;
        // the top bar is turned over as a whole
        const goo = `rgba(0, 0, 0, ${alpha})`, own = state.growth?.inside ? ink(goo) : goo;
        source.set_style(alpha > 0
            ? `${state.oldSourceStyle ?? ''} background-color: ${own}; box-shadow: none; border-color: transparent;`
            : state.oldSourceStyle ?? null);
    }

    _done(state) {
        state.held = null;
        this._tint(state, 0);
        delete state.oldSourceStyle;
        state.tint = undefined;
        this._dress(state, false);
    }
}
