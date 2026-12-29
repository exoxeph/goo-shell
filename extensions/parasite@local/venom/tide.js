// SPDX-License-Identifier: GPL-3.0-or-later
// A new wallpaper in Venom: threads leave the island for the edges of the screen, goo runs along them over the old picture, and
// dries into the new one. The wallpaper picker (deskwidgets, looks/wave.js) puts that there and asks for this.
import {spilling} from './menus.js';
import {Wet} from './sheet.js';
import {Spill, TIDE} from './spill.js';

const FINE = 2;             // logical pixels to one that is lit: it is as large as the screen, and gone in a second

export class Tide extends spilling(Wet) {
    enable() {
        super.enable();
        this._states = new Map();
    }

    disable() {
        super.disable();
        for (const state of [...this._items()])
            this._forget(state);
    }

    /** `actor`, the new picture, covers a monitor: the goo brings it from `origin` (in its pixels), and then `done()`. */
    bring(actor, {origin, done}) {
        return this._guard(() => {
            if (!this._able)
                return false;
            const s = this._scale, [wide, high] = [actor.width / s, actor.height / s], web = new Spill(TIDE), [Dried, Look, Height] = this._kinds;
            web.lay(wide, high, [origin[0] / s - wide / 2, origin[1] / s]);
            web.open();
            const state = {actor, web, done, wide, high, cut: new Dried(), sheet: this._stretched([new Look(), new Height()], wide, high, 4, Math.max(1, wide / 1920) * FINE), growth: {shown: true, canvas: null}};
            this._states.set(actor, state);
            actor.add_effect(state.cut);
            state.sheet.frame.set_position(actor.x, actor.y);
            actor.get_parent().insert_child_above(state.sheet.frame, actor);
            state.gone = actor.connect('destroy', () => {       // called off
                this._states.delete(actor);
                state.sheet.frame.destroy();
            });
            this._place(state);
            this._wake();
            return true;
        }) ?? false;
    }

    _forget(state) {
        const {actor, cut, sheet, done, gone} = state;
        this._states.delete(actor);
        actor.disconnect(gone);
        actor.remove_effect(cut);
        sheet.frame.destroy();
        done();
    }

    _step(state, dt) {
        if (!state.web.step(dt) && this._frozen === null) {
            this._forget(state);
            return false;
        }
        this._place(state);
        return true;
    }

    _place(state) {
        const {actor, web, wide, high, cut, sheet} = state, {frame, place: [, , z, texel]} = sheet.size, s = this._scale;
        const {cut: dried, goo, look} = this._numbers(web, 0), [light, height] = sheet.effects, place = [wide / 2 * z, 0, z, texel];
        cut.setUniforms({...dried, frame: actor.get_size(), place: [actor.width / 2, 0, s, s * this._dots]});
        actor.queue_redraw();
        height.setUniforms({...goo, frame, place});
        light.setUniforms({...look, ...this._light(), frame, place, screen: [wide / 2, 0, wide, high]});
        sheet.canvas.queue_redraw();
    }

    // tests only
    freeze(t) {
        this._frozen = t;
        this._clock?.stop();
        for (const state of this._items()) {
            this._hold(state.web, t);
            this._guard(() => this._place(state));
        }
    }
}
