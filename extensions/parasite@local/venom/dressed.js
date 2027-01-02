// SPDX-License-Identifier: GPL-3.0-or-later
// The parts of Venom that follow the look of the wallpaper: what lies on the desktop itself, and app windows. Their goo is made of what
// the look is made of (finish.js).
import {ready} from '../paint.js';
import {Wears} from '../wears.js';
import {finishOf} from './finish.js';
import {wall} from './wall.js';

const ROUND = {original: 18, stealth: 22, smoke: 16, terminal: 7};       // corners of a panel, as in deskpods' slim-shape.js

const rgb = css => ready(css).slice(0, 3);

/** `Base`, a Wet, that follows the look. */
export const dressed = Base => class extends Base {
    enable() {
        super.enable();
        this._wears = new Wears(() => this._guard(() => this._dress()));
    }

    disable() {
        this._wears?.destroy();
        this._wall?.release();
        this._wears = this._wall = null;
        super.disable();
    }

    /** The look's colours (deskwidgets, looks/tokens.js); null in Original. */
    get _colors() {
        return this._wears?.now?.colors ?? null;
    }

    get _skin() {
        return this._wears?.now?.skin ?? 'original';
    }

    get _round() {
        return ROUND[this._skin] ?? ROUND.stealth;
    }

    // what runs already keeps the goo it was started with
    _dress() {
        const glass = this._wears?.now?.skin === 'smoke';
        if (!glass) {
            this._wall?.release();
            this._wall = null;
        } else {
            this._wall ??= wall(() => this._guard(() => this._dress()));
        }
        this._finish = finishOf(this._wears?.now?.skin, this._wall?.texture);
        this._heat();
    }

    /** Lights a sheet. `place`: where on it things are measured from, `more`: Look's other numbers. */
    _lit({frame: actor, effects: [look], over, fine, finish, size: {frame, place: [, , unit]}}, place, more) {
        const {_colors: colors, _dots: dots} = this, light = this._light(), {screen} = more;
        look.setUniforms({frame, place, ...light, ...finish.dark && {light: 0}, ...more});
        if (finish.Over && colors) {
            over.setUniforms({frame: actor.get_size().map(v => v * dots), at: [screen[0] - place[0] / unit, screen[1] - place[1] / unit, fine],
                dots: this._scale * dots, accent: rgb(colors.accent), paper: rgb(colors.solid), bright: rgb(colors.hi)});
        }
    }
};
