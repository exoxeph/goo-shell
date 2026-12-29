// Venom's menus: the app windows' motion, small. Threads leave the button, goo runs along them, closes and dries into the menu.
// The GitHub panel has a way of its own (github.js). Lite's Menus finds the menus and hands them over (mood.own).
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import St from 'gi://St';

import {rectOf} from '../growth.js';
import {mood} from '../mood.js';
import {ink} from '../tone.js';
import {Carry} from './carry.js';
import {Look} from './look.js';
import {PACE} from './sheet.js';
import {MENU, Spill} from './spill.js';
import {Dry, Flow} from './spill-look.js';
import {FULL} from './web.js';

/** Black as the goo, where GNOME's box is grey. */
export const dark = radius => ink(`background-color: #000; border-color: transparent; box-shadow: none; border-radius: ${radius}px;`);

/** For parts whose numbers are a Spill of the kind `_kind`. */
export const spilling = Base => class extends Base {
    _kinds = [Dry, Look, Flow];
    // a box that shows nothing yet
    _hidden = {place: [0, 0, 1, 1], pane: [1, 1], run: [0, 0, 1, 0], shape: [0, 0, 1, 0], calm: 0};

    _make(state, size) {
        state.web ??= this._web();
        this._lay(state, size);
        state.web.open();
    }

    _web() {
        return new Spill(this._kind);
    }

    _lay({web}, {width, height, pill}) {
        const below = pill[1] + pill[3] > height;
        web.lay(width, height, [(pill[0] + pill[2] - width) / 2, below ? pill[1] + 4 : pill[3] - 4], below);
    }

    _draw(state, size, corner) {
        this._lay(state, size);
        return this._numbers(state.web, corner);
    }

    _numbers(web, corner) {
        const {pane, run, ends, ways} = web.uniforms(), shape = [corner, web.seed, web.band, web.start];
        return {x: pane[0] / 2, cut: {pane, run, shape, calm: 0}, goo: {pane, run, shape, stir: 0, ends, ways},
            look: {time: [1.2 + (FULL - 1.2) * web.calm, web.seed, 0, 0], room: [pane[0] / 2, pane[1], corner]}};
    }

    _step(state, dt) {
        return super._step(state, dt / PACE);
    }

    _hold(web, t) {
        const [up, down] = web.kind.took, whole = web.opening ? up : down;
        web.t = 0;
        for (let at = 0; at < t * whole && web.step(0.002); at += 0.002);
    }
};

export class MenuCarry extends Carry {
    enable() {
        super.enable();
        this._own = (menu, open) => this._guard(() => this._toggle(menu, open)) ?? false;
        mood.own.add(this._own);
    }

    disable() {
        mood.own.delete(this._own);
        super.disable();
    }

    // a menu was opened or closed; whether that is for this part
    _toggle(menu, open) {
        const state = this._states.get(menu);
        if (!open) {
            if (state)
                this._closed(state);
            return !!state;
        }
        if (!this._takes(menu) || !this._able) {
            if (state)
                this._forget(state);
            return false;
        }
        const now = this._opened(menu, {box: menu.box, border: menu._boxPointer._border, style: this._style?.(menu),
            anchor: () => rectOf(menu.sourceActor)});
        if (!now.close) {
            // it is gone from the screen by the time it says that it has closed
            const close = menu.close;
            now.close = animate => {
                this._guard(() => menu.isOpen && this._keep(now));
                close.call(menu, animate);
            };
            menu.close = now.close;
        }
        return true;
    }

    _forget(state) {
        if (state.key.close === state.close)
            delete state.key.close;
        super._forget(state);
    }
}

export class Spills extends spilling(MenuCarry) {
    _kind = MENU;

    _takes(menu) {
        return menu !== Main.panel.statusArea['codepulse@local']?.menu;
    }

    _style(menu) {
        return dark(Math.max(12, menu.box.get_theme_node().get_border_radius(St.Corner.TOPLEFT) / this._scale));
    }
}
