// Venom's dialogs (power off, the password box, Alt+F2 and GNOME's others): a heavy drop falls from the island, spreads into the
// box and lets go. Lite's Dialogs finds them and hands them over (mood.hung). The keys go to GNOME's box all along.
import St from 'gi://St';

import {islandRect} from '../growth.js';
import {mood} from '../mood.js';
import {Carry} from './carry.js';
import {dark, spilling} from './menus.js';
import {Look} from './look.js';
import {BACK, LONG, Tar} from './tar.js';
import {Drop, Shown} from './tar-look.js';
import {FULL} from './web.js';

export class Lines extends spilling(Carry) {
    _kinds = [Shown, Look, Drop];
    _hidden = {place: [0, 0, 1, 1], body: [-9, -9, 0, 0], more: [0, 1, 0, 0]};

    _web() {
        return new Tar();
    }

    _numbers(tar, corner) {
        const {body, more, count, ends, ways} = tar.uniforms(corner), {width, height, seed, landed, opening, wet} = tar;
        // a dry one throws no shadow any more
        return {x: width / 2, cut: {body, more}, goo: {body, more, count, ends, ways},
            look: {time: [opening && landed ? FULL - (FULL - 1.2) * wet : 1.2, seed, 0, 0], room: [width / 2, height, corner]}};
    }

    _hold(tar, t) {
        const {opening} = tar, whole = opening ? LONG : BACK;
        tar.put(!opening);
        tar[opening ? 'open' : 'close']();
        for (let at = 0; at < t * whole && tar.step(0.002); at += 0.002);
    }

    enable() {
        super.enable();
        mood.hung = (dialog, box, showing) => this._guard(() => this._toggle(dialog, box, showing)) ?? false;
    }

    disable() {
        mood.hung = null;
        super.disable();
    }

    // the island may become larger or smaller meanwhile: it hangs from where that is now
    _place(state) {
        state.button = state.anchor() ?? state.button;
        super._place(state);
    }

    _toggle(dialog, box, showing) {
        const state = this._states.get(dialog);
        if (!showing) {
            // GNOME starts to fade it out right after this. A closed one that only now is said to be closed has its picture already
            if (state?.web?.opening) {
                this._keep(state);
                this._closed(state);
            } else if (state && !state.web) {
                this._forget(state);
            }
            return !!state;
        }
        if (state?.web?.opening || state && !state.web)
            return true;
        if (!this._able)
            return false;
        this._opened(dialog, {box, style: dark(Math.max(16, box.get_theme_node().get_border_radius(St.Corner.TOPLEFT) / this._scale)),
            anchor: () => islandRect(this._scale)});
        return true;
    }
}
