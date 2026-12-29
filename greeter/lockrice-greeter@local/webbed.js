// Venom's lock screen: lines from the notch to where the clock will be, goo running down them, dry; four cords stay and hold
// it. Unlocking, it runs back up. The clock shows where the goo has dried; the password box is GNOME's own, over the goo, and is
// never touched or waited for. Anything going wrong here: Lite's shape from there on (goo.js).
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {Scene} from './goo.js';
import {ink, isLight} from './tone.js';
import {Look} from './venom/look.js';
import {NIGHT, coloursOf} from './venom/sky.js';
import {LOCK, Spill} from './venom/spill.js';
import {Dry, Flow} from './venom/spill-look.js';
import {clamp} from './venom/strand.js';
import {FULL} from './venom/web.js';

const HALF = 2;             // the sheet is this much smaller than what it covers
const PACE = 1.4;           // as it was designed is this much slower than 'normal', which hurries everything
const CORNER = 40, ROOM = 50;

/** The lock screen's picture. */
export const WALLPAPER = () => GLib.build_filenamev([GLib.get_home_dir(), 'Pictures', 'lockscreen-cat.png']);

let sheet = null, drawn = 0;

/** Has the graphics card get the goo ready, on a dot nobody can see. */
export function warmUp() {
    if (sheet)
        return;
    const own = sheet = new St.Widget({width: 8, height: 8, reactive: false, style: 'background-color: black;'});
    for (const Kind of [Dry, Look, Flow])
        own.add_effect(new Kind());
    Main.layoutManager.uiGroup.add_child(own);
    drawn = global.stage.connect('after-paint', () => own.mapped && coolDown());
}

export function coolDown() {
    if (drawn)
        global.stage.disconnect(drawn);
    drawn = 0;
    sheet?.destroy();
    sheet = null;
}

/** `there`: what it holds has been there before, as after the login screen. */
export function sceneFor(venom, monitor, scale, {there = false} = {}) {
    if (venom && St.Settings.get().enable_animations) {
        try {
            const scene = new Webbed(monitor, scale);
            scene.there = there;
            return scene;
        } catch (e) {
            console.log(`lockrice: Lite instead: ${e.message}`);
        }
    }
    return new Scene(monitor, scale);
}

class Webbed extends Scene {
    // Lite's shape draws the notch; the slab is what the goo leaves
    _build() {
        const all = new St.Widget({reactive: false});
        this._slab = new St.Widget({reactive: false, visible: false,
            style: `background-color: ${ink('#000')}; border-radius: ${CORNER}px;`});
        this._goo = new St.Widget({reactive: false, visible: false, style: 'background-color: black;', scale_x: HALF, scale_y: HALF});
        this._effects = [new Look(), new Flow()];
        this._effects.forEach(effect => this._goo.add_effect(effect));
        for (const child of [this._slab, this._goo, super._build()])
            all.add_child(child);
        this._web = new Spill(LOCK);
        this._cuts = new Map();
        this._stir = 0;
        this._sky = NIGHT;
        const cancel = new Gio.Cancellable();
        all.connect('destroy', () => {
            cancel.cancel();
            this._cuts.clear();
        });
        coloursOf(Gio.File.new_for_path(WALLPAPER()), cancel).then(colours => (this._sky = colours));
        return all;
    }

    /** What lies on it and shows only where the goo has dried. */
    carry(actor) {
        this._carried = actor;
        actor.connect('destroy', () => {
            this._cuts.delete(actor);
            this._carried = null;
        });
    }

    setBody(rect, from = null) {
        if (this._lite)
            return super.setBody(rect, from);
        const fresh = !!rect && (!this._hasBody || !!from);
        super.setBody(rect, fresh ? rect : null);
        if (fresh) {
            this._web = new Spill(LOCK);
            if (from || this.there)
                this._web.put(true);
        }
        if (rect) {
            this._web.open();
        } else if (this._hasBody) {
            this._body.forEach(spring => (spring.target = spring.value));       // it does not shrink: the goo takes it back
            this._web.close();
        }
        return undefined;
    }

    _more(dt) {
        if (this._lite || !this._hasBody)
            return false;
        const speed = Math.hypot(...this._body.map(spring => spring.speed)) / this.scale;
        const stir = this._web.up ? 0.5 * clamp((speed - 40) / 900) : 0, was = this._stir;
        this._stir += clamp(stir - was, -dt * 4, dt * 9);
        return this._web.step(dt / PACE) || this._stir > 0;
    }

    _swallowed() {
        return this._lite ? super._swallowed() : this._web.bare;
    }

    _draw() {
        if (this._lite)
            return super._draw();
        try {
            const notch = this.notchRect(), body = this._hasBody ? this._body.map(spring => spring.value) : null;
            // at rest nothing of it moves: nothing to draw again
            const now = [...notch, ...body ?? [], this._radius.value, this._web.front, this._web.t, this._web.thin, this._stir, this._sky === NIGHT, this.canvas.mapped].join();
            if (now === this._drawnAs)
                return undefined;
            this._drawnAs = now;
            this._paint(notch, null);
            this._weave(notch, body);
        } catch (e) {
            console.log(`lockrice: Lite from here on: ${e.message}\n${e.stack}`);
            this._lite = true;
            this._goo.hide();
            this._slab.hide();
            this._uncut();
            super._draw();
        }
        return undefined;
    }

    _uncut() {
        for (const [actor, cut] of this._cuts)
            actor.remove_effect(cut);
        this._cuts.clear();
    }

    _weave(notch, body) {
        const {_goo: goo, _slab: slab, _web: web} = this, s = this.scale;
        goo.visible = slab.visible = !!body;
        if (!body)
            return this._uncut();
        const [left, top, right, bottom] = body, middle = (left + right) / 2, wide = (right - left) / s, high = (bottom - top) / s;
        const parent = this.canvas, [px, py] = parent.get_transformed_position().map(v => v || 0);
        web.lay(wide, high, [((notch[0] + notch[2]) / 2 - middle) / s, (notch[3] - 4 * s - top) / s]);
        slab.set_position(Math.round(left - px), Math.round(top - py));
        slab.set_size(Math.round(right - left), Math.round(bottom - top));
        const {pane, run, ends, ways} = web.uniforms(), shape = [CORNER, web.seed, web.band, web.start], dots = Math.ceil(slab.get_resource_scale() || 1);
        // all of it dry: nothing between you and it
        if (web.up && web.calm === 1 && !this._stir) {
            this._uncut();
        } else {
            for (const actor of [slab, this._carried]) {
                if (actor && !this._cuts.has(actor)) {
                    this._cuts.set(actor, new Dry());
                    actor.add_effect(this._cuts.get(actor));
                }
            }
            for (const [actor, cut] of this._cuts) {
                const [x, y] = actor === slab ? [left, top] : actor.get_transformed_position();
                const at = [x, y].every(Number.isFinite) ? [middle - x, top - y] : [0, 0];
                cut.setUniforms({frame: actor.get_size(), place: [...at, s, s * dots], pane, run, shape, calm: 0});
                actor.queue_redraw();
            }
        }
        const room = ROOM * s, x = Math.floor(Math.min(left, notch[0]) - room), y = Math.floor(notch[1]), unit = s / HALF;
        const size = [Math.ceil((Math.max(right, notch[2]) + room - x) / HALF), Math.ceil((bottom + room - y) / HALF)];
        goo.set_position(x - px, y - py);
        goo.set_size(...size);
        const place = {frame: size, place: [(middle - x) / HALF, (top - y) / HALF, unit, unit * dots]}, [look, flow] = this._effects, m = this.monitor;
        flow.setUniforms({...place, pane, run, shape, stir: this._stir, ends, ways});
        look.setUniforms({...place, sky: this._sky, light: isLight() ? 1 : 0, time: [1.2 + (FULL - 1.2) * web.calm, web.seed, 0, 0],
            room: [wide / 2, high, CORNER], screen: [(middle - m.x) / s, (top - m.y) / s, m.width / s, m.height / s]});
        goo.queue_redraw();
        return undefined;
    }
}
