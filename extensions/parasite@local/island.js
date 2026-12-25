// Isle paints and picks its own face. This narrow sheet lives immediately behind it.
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {ISLAND, SLOW, Spring} from './goo.js';
import {mood} from './mood.js';
import {Part} from './part.js';
import {effectPoint, shaderEffect} from './shader.js';

// Sample the stretch between the moving lip and its trailing mass. As in Windows,
// seeking backwards and stepping forward must give the same frame.
const DURATION = 0.46;
const samples = [0];
const lip = new Spring(0, {...ISLAND, eps: 0.0001});
const mass = new Spring(0, {...SLOW, eps: 0.0001});
lip.target = mass.target = 1;
for (let i = 1; i <= 120; i++) {
    lip.step(DURATION / 120);
    mass.step(DURATION / 120);
    const drain = Math.max(0, (i - 84) / 36);
    samples.push(Math.max(0, lip.value - mass.value) * (1 - drain * drain * (3 - 2 * drain)));
}

function stretch(t) {
    const at = t * (samples.length - 1);
    const i = Math.min(Math.floor(at), samples.length - 2);
    return 3 * (samples[i] + (samples[i + 1] - samples[i]) * (at - i));
}

// In logical pixels about the bottom centre. All distances away from the skin,
// including the blending radii and the wobble, go to zero together.
const Drips = shaderEffect('Island', {frame: 2, body: 4, motion: 4}, `
    float s = motion.w;
    vec2 p = (${effectPoint('frame')} - body.xy) / s;
    float r = body.w;
    vec2 q = vec2(abs(p.x) - body.z, p.y) + r;
    float skin = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
    float a = motion.x;
    float phase = motion.y;
    float span = max(0.0, body.z - r);
    float wave = sin(0.053 * p.x + phase) + sin(0.089 * p.x - phase * 0.7);
    float corner = (abs(p.x) - span) / 23.0;
    float d = skin - a * (3.3 + 1.45 * wave + 9.0 / (1.0 + corner * corner));
    for (int i = 0; i < 3; i++) {
        float side = float(i) - 1.0;
        float outer = abs(side);
        float f = phase + 2.7 * side;
        float rootX = side * span - (1.0 - outer) * span * 0.13;
        float reach = min(32.0, span * 0.18);
        float tipX = rootX + a * (sin(f) * 8.0 - side * reach * motion.z);
        float depth = a * (54.0 - 16.0 * outer + 6.0 * side + 5.0 * sin(f));
        float t = clamp(p.y / max(depth, 0.001), 0.0, 1.0);
        float bend = sin(3.14159 * t) * sin(f + t * 4.0) * 6.0 * a;
        float x = mix(rootX, tipX, smoothstep(0.0, 1.0, t)) + bend;
        float waist = a * (5.5 + 14.0 * pow(abs(2.0 * t - 1.0), 2.0));
        float strand = max(abs(p.x - x) - waist, max(-p.y, p.y - depth));
        float bead = length(p - vec2(tipX, depth)) - a * (17.0 - 3.0 * outer);
        d = melt(d, melt(strand, bead, 9.0 * a), 18.0 * a);
    }
    float fill = clamp(0.5 - d * s, 0.0, 1.0);
    float rim = fill - clamp(0.5 - (d + 1.2) * s, 0.0, 1.0);
    float coverage = smoothstep(0.0, 0.045, a) * smoothstep(-12.0, -2.0, p.y);
    cogl_color_out = vec4(vec3(0.08 * rim), fill) * coverage;
`, `
    float melt(float x, float y, float k) {
        float h = max(k - abs(x - y), 0.0);
        return min(x, y) - 0.25 * h * h / max(k, 0.001);
    }
`);

export function geometry(actor) {
    const {_width: w, _height: h, _islandFraction: offset} = actor;
    if (typeof actor._box !== 'function' || typeof w?.settled !== 'boolean' ||
        typeof h?.settled !== 'boolean' ||
        ![w.value, h.value, w.target, h.target, w.velocity, h.velocity, offset,
            actor.x, actor.y, actor._shoulder?.value].every(Number.isFinite))
        return null;
    const {left, right, radius} = actor._box(Math.max(0, h.value)) ?? {};
    if (![left, right, radius].every(Number.isFinite) || radius < 0 || right < left ||
        Math.abs(left - Math.max(0, actor._shoulder.value)) > 0.01 ||
        Math.abs(right - left - Math.max(0, w.value)) > 0.01)
        return null;
    return {
        x: actor.x + offset + (left + right) / 2, y: actor.y + h.value,
        width: right - left, height: h.value, radius,
        // Include speed so passing through the target during overshoot doesn't pinch off the drops.
        remaining: Math.hypot(w.target - w.value, h.target - h.value, w.velocity / 12, h.velocity / 12),
        toWidth: w.target, toHeight: h.target, moving: !w.settled || !h.settled,
    };
}

export class Island extends Part {
    enable() {
        super.enable();
        this._states = new Map();
        this._settings = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        this._changed = this._settings.connect('changed::enable-animations', () =>
            this._guard(() => this._reset()));
        const group = this._group = Main.layoutManager.uiGroup;
        const added = ['child-added', 'actor-added'].find(name =>
            GObject.signal_lookup(name, group.constructor.$gtype));
        if (!added || !group.insert_child_below || !group.set_child_below_sibling)
            throw new Error('Cannot watch the island layer');
        this._added = group.connect(added, (_, actor) => this._guard(() => this._watch(actor)));
        for (const actor of group.get_children())
            this._watch(actor);
    }

    disable() {
        super.disable();
        if (this._added)
            this._group.disconnect(this._added);
        if (this._changed)
            this._settings.disconnect(this._changed);
        for (const state of this._items())
            this._remove(state);
    }

    _items() {
        return this._states?.values() ?? [];
    }

    _watch(actor) {
        if (actor.name !== 'isleIsland' || !(actor instanceof St.Widget) ||
            this._states.has(actor) || actor.get_parent() !== this._group ||
            !GObject.signal_lookup('geometry-changed', actor.constructor.$gtype))
            return;
        const box = geometry(actor);
        if (!box)
            return;
        const canvas = new St.Widget({visible: false, reactive: false, style: 'background-color: black;'});
        const state = {actor, box, ids: [], growth: {canvas, shown: false}};
        this._states.set(actor, state);
        state.effect = new Drips();
        canvas.add_effect(state.effect);
        canvas.connect('destroy', () => (canvas._gone = true));
        this._group.insert_child_below(canvas, actor);
        const listen = (signal, fn) => state.ids.push(actor.connect(signal, () => this._guard(fn)));
        listen('destroy', () => this._remove(state));
        listen('notify::mapped', () => this._sync(state));
        listen('notify::opacity', () => this._sync(state));
        listen('geometry-changed', () => this._sync(state));
    }

    _sync(state) {
        const {actor, growth, box: old} = state;
        const box = geometry(actor);
        if (!box || actor.get_parent() !== this._group) {
            this._remove(state);
            return;
        }
        state.box = box;
        if (!actor.mapped || actor.opacity !== 255 || !this._settings.get_boolean('enable-animations') ||
            box.width <= 1 || box.height <= 1 || mood.swallowing) {
            this._hide(state);
            return;
        }
        // A new destination starts a stroke. Spring overshoot, movement of the
        // whole island, and changes of shoulder alone never start another one.
        const dw = box.toWidth - old.toWidth;
        const dh = box.toHeight - old.toHeight;
        if (box.moving && old.width > 1 && old.height > 1 && (dw || dh)) {
            // Carry the current shape through a reversal instead of dropping it
            // for one frame. Keep the texture the same size across the stroke.
            state.start = growth.shown && this._frozen === null ? state.motion : null;
            state.width = Math.max(old.width, box.width, box.toWidth);
            state.direction = dw + dh < 0 ? -1 : 1;
            state.strength = Math.min(1, Math.hypot(dw, dh) / (150 * this._scale));
            state.t = 0;
            growth.shown = true;
            this._wake();
        }
        if (growth.shown)
            this._step(state, 0);
    }

    _step(state, dt) {
        const {actor, box, growth: {canvas}} = state;
        if (actor.get_parent() !== this._group) {
            this._remove(state);
            return false;
        }
        state.t = this._frozen ?? Math.min(1, state.t + dt * mood.pace / DURATION);
        const t = state.t;
        const carry = Math.max(0, 1 - 4 * t) ** 2;
        const [amount, phase, direction] = state.start ?? [0, 0, state.direction];
        // The Part clock limits long frames to 50 ms, whereas Isle can advance
        // further. Drain with the last few pixels of travel even on a slow frame.
        // A test may deliberately hold a stroke after Isle has reached its target.
        const live = this._frozen === null && !this._manual;
        const s = this._scale;
        const limit = live ? Math.min(1, box.remaining / (18 * s)) : 1;
        const a = Math.min(1, stretch(t) * state.strength + amount * carry) * limit;
        if ((t >= 1 && this._frozen === null) || (live && !box.moving)) {
            this._hide(state);
            return false;
        }
        state.motion = [a, phase + 9 * t, state.direction + (direction - state.direction) * carry];
        if (a <= 0) {
            canvas.hide();
            return true;
        }
        if (actor.get_previous_sibling() !== canvas)
            this._group.set_child_below_sibling(canvas, actor);
        const width = Math.ceil(Math.max(state.width, box.width) + 104 * s);
        const frame = [width, 100 * s];
        const x = Math.floor(box.x - width / 2);
        const y = Math.floor(box.y - 12 * s);
        canvas.set_position(x, y);
        canvas.set_size(...frame);
        state.effect.setUniforms({
            frame, body: [box.x - x, box.y - y, box.width / (2 * s), box.radius / s],
            motion: [...state.motion, s],
        });
        canvas.show();
        return true;
    }

    freeze(t) {
        this._frozen = Math.max(0, Math.min(1, t));
        this._clock?.stop();
        this._guard(() => this._frame(0));
    }

    unfreeze() {
        this._frozen = null;
        if (this._guard(() => this._frame(0)))
            this._wake();
    }

    _hide(state) {
        state.growth.shown = false;
        state.growth.canvas.hide();
        if (!this.shownCount)
            this._clock?.stop();
    }

    _reset() {
        this._clock?.stop();
        for (const state of this._items())
            this._hide(state);
    }

    _remove(state) {
        this._states.delete(state.actor);
        for (const id of state.ids)
            state.actor.disconnect(id);
        // at shutdown GNOME may have destroyed it already
        if (!state.growth.canvas._gone)
            state.growth.canvas.destroy();
        if (!this.shownCount)
            this._clock?.stop();
    }
}
