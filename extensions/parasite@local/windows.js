// GNOME moves the window. We just borrow its shadow margins and watch the frame go by.
import Gio from 'gi://Gio';
import Meta from 'gi://Meta';
import St from 'gi://St';

import {rectOf} from './growth.js';
import {mood} from './mood.js';
import {paint, painted} from './paint.js';
import {Part} from './part.js';
import {effectPoint, shaderEffect} from './shader.js';
import {ISLAND, Spring} from './spring.js';
import {isLight} from './tone.js';
import {Wears} from './wears.js';

const LIMIT = 6;

const OPEN = 0.52;
const CLOSE = 0.47;
const SEAL = 0.105 / CLOSE;

// The lip swells as the film peels away. Sample the spring once so scrubbing time
// backwards gives the same shape as playing it forwards.
function stroke() {
    const spring = new Spring(0, {...ISLAND, eps: 0.001});
    const samples = [0];
    spring.target = 1;
    for (let i = 1; i <= 120; i++) {
        spring.step(OPEN / 120);
        const drain = Math.max(0, (i / 120 - 0.68) / 0.32);
        samples.push(spring.value * (1 - drain * drain * (3 - 2 * drain)));
    }
    return samples;
}

const STROKE = stroke();

function amount(t) {
    const at = t * (STROKE.length - 1);
    const i = Math.min(Math.floor(at), STROKE.length - 2);
    return STROKE[i] + (STROKE[i + 1] - STROKE[i]) * (at - i);
}

// Windows: a sheet with a hole in it. On close the hole seals first, then the
// whole sheet rounds off and sinks. On open the hole grows right through the lip.
const Rim = shaderEffect('Rim', {frame: 2, bounds: 4, pulse: 4, film: 2, ink: 4, line: 4}, `
    vec2 p = ${effectPoint('frame')};
    float t = pulse.x;
    bool closing = pulse.y > 0.5;
    float s = pulse.z;
    float sink = smoothstep(0.0, 1.0, film.y);
    float lip = closing ? smoothstep(0.0, 0.16, t) * (1.0 - sink) : pulse.w;
    vec2 h = (bounds.zw - bounds.xy) * 0.5;
    vec2 v = p - (bounds.xy + h);
    v.y -= h.y * 0.72 * sink;
    // The sides give first, leaving a round drop near the bottom.
    vec2 sizeNow = mix(h, vec2(min(h.x, h.y)), sink) * (1.0 - sink);
    vec2 u = v / max(sizeNow, vec2(1.0));
    float r = mix(11.0 * s, min(sizeNow.x, sizeNow.y), sink);
    float wave = sin(v.x / s * 0.055 + t * 11.0) + sin(v.y / s * 0.043 - t * 9.0);
    float x = u.x + 0.035 * sin(t * 12.0);
    float drops = bead(x + 0.62, 0.08) + 0.58 * bead(x + 0.13, 0.14)
        + 0.85 * bead(x - 0.47, 0.065);
    float drip = drops * smoothstep(0.35, 0.95, u.y);
    float outer = closing ? 5.0 + 2.2 * wave + 7.0 * drip : 8.0 + 2.5 * wave + 19.0 * drip;
    float dist = skin(v, sizeNow, r) - outer * s * lip;

    if (film.x > 0.0) {
        float a = film.x;
        float depth = closing ? 0.0 : 16.0 * s * lip;
        vec2 opening = (h - min(h * 0.4, vec2(depth))) * a;
        float roundness = mix(min(opening.x, opening.y), 11.0 * s, a);
        float front = skin(v, opening, roundness);
        float down = drops * smoothstep(0.25, 0.85, -u.y / max(a, 0.01));
        float motion = closing ? 4.0 * a * (1.0 - a) : lip;
        motion = min(motion, 0.4 * min(opening.x, opening.y) / (36.0 * s));
        front += (5.0 * wave + 26.0 * down) * s * motion;
        dist = max(dist, -front);
    }
    float fill = clamp(0.5 - dist, 0.0, 1.0);
    float rim = fill - clamp(0.5 - dist - 1.2 * s, 0.0, 1.0);
    float coverage = closing ? smoothstep(0.0, 0.025, t) : 1.0;
    coverage *= 1.0 - smoothstep(0.93, 1.0, t);
    cogl_color_out = ${painted('fill', 'rim')} * coverage;
`, `
    float skin(vec2 v, vec2 extent, float radius) {
        float r = min(radius, min(extent.x, extent.y));
        vec2 q = abs(v) - extent + r;
        return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
    }
    float bead(float x, float w) {
        return 1.0 / (1.0 + x * x / (w * w));
    }
`);

// The actor includes shadows. Carry the four insets through GNOME's scale about its pivot.
function frameOf(actor) {
    const rect = rectOf(actor);
    if (!rect)
        return null;
    const win = actor.meta_window;
    const b = win.get_buffer_rect();
    const f = win.get_frame_rect();
    if (!(b.width && b.height && f.width && f.height))
        return null;
    const sx = (rect[2] - rect[0]) / b.width;
    const sy = (rect[3] - rect[1]) / b.height;
    const x = rect[0] + (f.x - b.x) * sx;
    const y = rect[1] + (f.y - b.y) * sy;
    return [x, y, x + f.width * sx, y + f.height * sy];
}

/** An app's window or dialog. Desktop icons, Zorin's and ours, are ordinary windows for a moment before they are put on the desktop. */
export const isApp = win => [Meta.WindowType.NORMAL, Meta.WindowType.DIALOG].includes(win.get_window_type()) &&
    !win.is_override_redirect() && !win.is_fullscreen() && !/^Desk Pod|@!-?\d+,-?\d+;BDHF/.test(win.get_title() ?? '');

export class Windows extends Part {
    enable() {
        super.enable();
        this._wears = new Wears(() => {});
        this._states = new Set();
        this._ids = [];
        this._settings = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        const wm = global.window_manager;
        if (!wm?.connect || !global.window_group?.insert_child_above)
            throw new Error("GNOME's windows are not where they used to be");
        for (const signal of ['map', 'destroy']) {
            this._ids.push(wm.connect(signal, (manager, actor) =>
                this._guard(() => this._watch(actor, signal === 'destroy'))));
        }
        this._changed = this._settings.connect('changed::enable-animations', () =>
            this._guard(() => this._clear()));
    }

    disable() {
        for (const id of this._ids ?? [])
            global.window_manager.disconnect(id);
        if (this._changed)
            this._settings.disconnect(this._changed);
        super.disable();
        this._wears?.destroy();
        this._wears = null;
        this._clear();
    }

    _watch(actor, closing) {
        if (!this._settings.get_boolean('enable-animations'))
            return;
        for (const state of this._states) {
            if (state.actor === actor)
                this._remove(state);
        }
        if (this._states.size >= LIMIT || actor.get_parent() !== global.window_group)
            return;
        const win = actor.meta_window;
        if (!win)
            return;
        if (!win.get_frame_rect || !win.get_buffer_rect || !win.get_window_type)
            throw new Error('cannot measure a window frame');
        if (!isApp(win) || mood.apps?.(actor, closing))
            return;

        const effect = new Rim();
        effect.setUniforms(paint(this._wears.now, isLight(), 'solid'));
        const canvas = new St.Widget({reactive: false, visible: false, style: 'background-color: black;'});
        const state = {actor, closing, effect, ids: [], t: 0, growth: {canvas, shown: true}};
        this._states.add(state);
        canvas.add_effect(effect);
        global.window_group.insert_child_above(canvas, actor);
        state.ids.push(actor.connect('destroy', () => {
            state.actor = null;
            if (!closing)
                this._guard(() => this._remove(state));
            else if (!this._manual && this._frozen === null)
                this._guard(() => this._step(state, 0));
        }));
        // A frozen stroke still follows GNOME's own animation.
        for (const prop of ['scale-x', 'scale-y', 'opacity', 'allocation']) {
            state.ids.push(actor.connect(`notify::${prop}`, () => {
                if (this._manual || this._frozen !== null)
                    this._guard(() => this._step(state, 0));
                else if (!closing && actor.opacity > 0)
                    this._wake();
            }));
        }
        this._step(state, 0);
        this._wake();
    }

    // The hole and the skin share one clock. If Shell cuts its fade short, seal the
    // hole immediately. A test can still scrub the whole stroke after the actor is gone.
    _step(state, dt) {
        const {actor, closing, growth: {canvas}} = state;
        if (actor?.meta_window) {
            state.frame = frameOf(actor) ?? state.frame;
            if (actor.get_parent() === global.window_group && actor.get_next_sibling() !== canvas)
                global.window_group.set_child_above_sibling(canvas, actor);
        }
        // Map can wait for Activities to get out of the way.
        if (!closing && !this._manual && this._frozen === null && actor?.opacity === 0)
            return false;
        state.t = this._frozen ?? Math.min(1, state.t + dt / (closing ? CLOSE : OPEN));
        if (closing && !this._manual && this._frozen === null && (!actor || actor.opacity === 0))
            state.t = Math.max(SEAL, state.t);
        const t = state.t;
        if (state.frame && global.window_group.mapped)
            this._draw(state, t);
        if (t >= 1 && this._frozen === null) {
            this._remove(state);
            return false;
        }
        return true;
    }

    _draw(state, t) {
        const {canvas} = state.growth;
        // Leave the body whole through the end of the fade, then let it sink.
        const hole = state.closing ? Math.max(0, 1 - t / SEAL) : Math.min(1, t / 0.62);
        const sink = state.closing ? Math.max(0, (t - 0.32) / 0.68) : 0;
        const [x, y, right, bottom] = state.frame;
        const s = this._scale;
        const pad = 38 * s;
        const left = Math.floor(x) - pad;
        const top = Math.floor(y) - pad;
        const size = [Math.ceil(right) + pad - left, Math.ceil(bottom) + pad - top];
        const [px, py] = global.window_group.get_transformed_position();
        canvas.set_position(left - px, top - py);
        canvas.set_size(...size);
        state.effect.setUniforms({
            frame: size,
            bounds: [x - left, y - top, right - left, bottom - top],
            pulse: [t, state.closing ? 1 : 0, s, amount(t)],
            film: [hole, sink],
        });
        canvas.show();
    }

    freeze(t) {
        this._frozen = Math.max(0, Math.min(1, t));
        this._clock?.stop();
        this._guard(() => this._frame(0));
    }

    unfreeze() {
        this._frozen = null;
        this._wake();
    }

    _remove(state) {
        this._states.delete(state);
        if (state.actor) {
            for (const id of state.ids)
                state.actor.disconnect(id);
        }
        state.growth.canvas.destroy();
    }

    _clear() {
        for (const state of this._items())
            this._remove(state);
    }
}
