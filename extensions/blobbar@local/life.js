// The living part of the taskbar: an app buds off the goo and becomes its icon, sinks back in when it closes, a
// minimised window drains into its icon, one that needs you pulses once and leaves a dot, and progress fills an icon
// like liquid. Zorin's buttons are never moved, delayed or resized by any of it: they are at full size from their first
// frame, and only copies of their pictures travel.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {shaderEffect, effectPoint} from './shader.js';
import {GENTLE, ISLAND, Spring} from './spring.js';
import {Music} from './music.js';

export const SLOTS = 6;     // drops the shader draws at once; one more app just appears
const FINE = {...GENTLE, eps: 0.004};
const UP = 1300;            // CSS px/s at full strength: throws a new drop clear of the bar
const HOP = 330;            // the small lift before an icon is pulled under
const PULSE = 520;
const PICTURE = 0.72;       // how much of an icon's square Zorin's bar fills with the picture itself

const cut = v => Math.max(0, Math.min(1, v));
const ease = t => (t = cut(t), t * t * (3 - 2 * t));
const moves = () => St.Settings.get().enable_animations;

/** GLSL for `SLOTS` drops, and where to put it in the taskbar's shader. */
export const dropUniforms = {zone: 4, ...Object.fromEntries([...Array(SLOTS).keys()].map(i => [`drop${i}`, 4]))};
export const dropCode = `
    // nothing of this is worked out away from the drops
    if (p.x > zone.x && p.x < zone.z && p.y > zone.y && p.y < zone.w) {
        ${[...Array(SLOTS).keys()].map(i => `if (drop${i}.z > 0.0) d = bud(d, p, drop${i}, p0.y, s);`).join('\n        ')}
    }
`;
export const dropFunctions = `
    // a drop (centre, radius) on a neck q.w wide from the bar's upper edge; the neck thins to nothing and it is free
    float bud(float d, vec2 p, vec4 q, float top, float s) {
        if (abs(p.x - q.x) > q.z + 30.0 * s) return d;
        float b = length(p - q.xy) - q.z;
        float foot = top + 8.0 * s;
        if (q.w > 0.01 && q.y < foot) {
            float grown = smoothstep(0.0, 16.0 * s, foot - q.y);
            float t = clamp((foot - p.y) / (foot - q.y), 0.0, 1.0);
            float w = q.w * grown * (0.35 + 0.65 * pow(abs(2.0 * t - 1.0), 1.6));
            float c = length(p - vec2(q.x, mix(foot, q.y, t))) - w;
            b = smin(b, c, 9.0 * s * min(1.0, q.w / (3.0 * s)) * grown);
        }
        return smin(d, b, 12.0 * s * min(1.0, q.z / (12.0 * s)));
    }
`;

// A picture going under: what is below `level` (a wavy line) is hidden.
const Sink = shaderEffect('Sink', {frame: 2, level: 1, wave: 2}, `
    vec2 p = ${effectPoint('frame')};
    float y = level + (sin(p.x / wave.y * 0.33 + wave.x) * 1.6 + sin(p.x / wave.y * 0.19 - wave.x) * 1.4) * wave.y;
    cogl_color_out *= clamp(y - p.y + 0.5, 0.0, 1.0);
`);

// The part of an icon the liquid has not reached yet is dark; a thin bright line on its surface.
const Liquid = shaderEffect('Liquid', {frame: 2, level: 1, wave: 3}, `
    vec2 p = ${effectPoint('frame')};
    float y = level + sin(p.x / wave.z * 0.34 + wave.x) * wave.y * wave.z;
    float dry = clamp(y - p.y + 0.5, 0.0, 1.0);
    float line = clamp(1.0 - abs(p.y - y) / (1.1 * wave.z), 0.0, 1.0) * step(0.5, level) * step(level, frame.y - 0.5);
    cogl_color_out = vec4(vec3(0.75 * line), max(0.66 * dry, 0.75 * line)) * cogl_color_in.a;
`);

// A minimised window's last goo: a body shrinking into its icon on a tapering tail.
const Drain = shaderEffect('Drain', {frame: 2, body: 4, icon: 3, look: 3}, `
    vec2 p = ${effectPoint('frame')};
    float s = look.y;
    vec2 h = (body.zw - body.xy) * 0.5;
    vec2 c = body.xy + h;
    float r = min(min(h.x, h.y), 26.0 * s);
    vec2 q = abs(p - c) - h + r;
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
    d += (sin(p.x * 0.05 / s + look.x * 9.0) + sin(p.y * 0.043 / s - look.x * 7.0)) * 1.8 * s * min(1.0, min(h.x, h.y) / (20.0 * s));
    float t = clamp((p.y - c.y) / max(icon.y - c.y, 1.0), 0.0, 1.0);
    float x = mix(c.x, icon.x, t * t * (3.0 - 2.0 * t)) + sin(t * 7.0 + look.x * 8.0) * 5.0 * s * t * (1.0 - t) * 4.0;
    float w = mix(min(h.x * 0.6, 26.0 * s), icon.z, pow(t, 0.55)) * (0.45 + 0.55 * abs(2.0 * t - 1.0));
    float tail = max(abs(p.x - x) - w, max(c.y - p.y, p.y - icon.y)) * 0.8;
    float k = 20.0 * s * look.z;
    float m = max(k - abs(d - tail), 0.0) / max(k, 0.001);
    d = min(d, tail) - m * m * k * 0.25;
    float fill = clamp(0.5 - d, 0.0, 1.0);
    float rim = fill - clamp(0.5 - (d + 1.2 * s), 0.0, 1.0);
    cogl_color_out = vec4(vec3(0.08 * rim), fill) * look.z;
`);

export function rectOf(actor) {
    if (!actor?.mapped)
        return null;
    const [x, y] = actor.get_transformed_position();
    const [w, h] = actor.get_transformed_size();
    return Number.isFinite(x) && Number.isFinite(y) && w > 1 && h > 1 ? [x, y, x + w, y + h] : null;
}

const centre = r => [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2];

class Drop {
    /** `kind`: open, close or pulse. `at`: where it is; `slot`: where it belongs (both centres on screen). */
    constructor(kind, at, slot, power, s) {
        const go = 0.55 + 0.45 * power;
        Object.assign(this, {kind, slot, s, t: 0, neck: kind === 'open' ? 1 : 0, under: 0});
        this.x = new Spring(at[0], ISLAND);
        this.y = new Spring(at[1], ISLAND);
        this.x.target = slot[0];
        this.y.target = slot[1];
        this.y.speed = -{open: UP, close: HOP, pulse: PULSE}[kind] * go * s;
        this.r = new Spring((kind === 'open' ? 9 : 16) * s, kind === 'open' ? ISLAND : GENTLE);
        this.r.target = (kind === 'open' ? 18 : 16) * s;
        this.size = new Spring(kind === 'open' ? 0.3 : 1, FINE);
        this.size.target = kind === 'open' ? 0.82 : 1;
    }

    get up() {
        return this.slot[1] - this.y.value;
    }

    step(dt) {
        const {s} = this;
        this.t += dt;
        for (const spring of [this.x, this.y, this.r, this.size])
            spring.step(dt);
        if (this.kind === 'close') {
            this.under = ease((this.t - 0.07) / 0.17);
            if (this.t > 0.07) {
                this.y.target = this.slot[1] + 9 * s;
                this.size.target = 0.45;
            }
            if (this.t > 0.1)
                this.r.target = 0;
            this.done = this.under >= 1 && this.r.value < 7 * s;   // by now wholly inside the bar
            return;
        }
        this.neck = Math.min(this.neck, 1 - cut((this.up / s - 16) / 27));
        // home again: the drop melts into the bar and leaves the icon standing
        if (this.y.speed > 0 && this.up < 10 * s) {
            this.landed = true;
            this.r.target = 0;
            this.r.config = GENTLE;
            this.size.target = 1;
        }
        this.done = this.landed && this.r.value < 4 * s && this.size.settled && this.y.settled && this.x.settled;
    }
}

export class Life {
    /** `bar` is blobbar's own record of one taskbar; `strength.power` how lively; `wake` starts its frames. */
    constructor(bar, strength, wake) {
        Object.assign(this, {bar, strength, wake});
        this.taskbar = bar.panel.taskbar;
        this.box = this.taskbar._box;
        this.drops = [];
        this.items = new Map();
        this.liquids = new Map();
        this.urgent = new Map();
        // copies travel here: over the goo, under the bar's own icons
        this.layer = new St.Widget({reactive: false, name: 'blobbarLife'});
        this.layer.connect('destroy', () => (this.layer = null));
        Main.layoutManager.uiGroup.insert_child_above(this.layer, bar.canvas);
        this.added = this.box.connect('child-added', (_, item) => this._quietly(() => this._add(item, true)));
        for (const item of this.box.get_children())
            this._quietly(() => this._add(item, false));
        this._quietly(() => this._watchAttention());
        this._quietly(() => this._watchMonitor());
        this.music = new Music(bar.menu, () => this.power > 0);
        this.box.connectObject('destroy', () => (this.added = 0), this);
    }

    get power() {
        return this.strength.power;
    }

    get lively() {
        return this.power > 0 && moves() && this.bar.canvas.visible && !Main.overview.visible && !!this.layer;
    }

    _quietly(fn) {
        try {
            return fn();
        } catch (e) {
            console.log(`blobbar: ${e.message}\n${e.stack}`);
            return undefined;
        }
    }

    // ── apps coming and going ───────────────────────────────────────────────

    _add(item, fresh) {
        const icon = item.child?._delegate;
        if (!icon?.app || !icon.icon?._iconBin || typeof item.animateOutAndDestroy !== 'function' || this.items.has(item))
            return;
        this.items.set(item, icon);
        item.connectObject('destroy', () => this._forget(item), this);
        const leave = item.animateOutAndDestroy;
        item.animateOutAndDestroy = () => {
            delete item.animateOutAndDestroy;
            this._quietly(() => this._close(item));
            leave.call(item);
        };
        this._quietly(() => this._progress(icon));
        // a really new one: Zorin makes it at no size, and moves the others about by taking them out and putting them back
        if (!fresh || item.scale_x !== 0 || !this.taskbar._shownInitially || !this.lively)
            return;
        const show = item.show;
        item.show = () => {
            delete item.show;
            // there and clickable at once; only its picture arrives later
            show.call(item, false);
            this._quietly(() => this._open(item));
        };
    }

    _forget(item) {
        const icon = this.items.get(item);
        this.items.delete(item);
        this.liquids.delete(icon);
        this.urgent.delete(icon?.icon?._iconBin);
        for (const drop of this.drops.filter(d => d.item === item && d.kind !== 'close'))
            this._end(drop);
    }

    _open(item) {
        const icon = this.items.get(item);
        if (!icon || !this.lively || this.drops.length >= SLOTS)
            return;
        // it takes its place in the next layout: the drop starts then (see step)
        icon.icon._iconBin.opacity = 0;
        const drop = {item, icon, waiting: 0, kind: 'wait'};
        this.drops.push(drop);
        this.wake();
    }

    // A full bar scrolls: a button outside its window gets no drop.
    _inView(rect) {
        const view = rectOf(this.taskbar._scrollView);
        const x = (rect[0] + rect[2]) / 2;
        return !view || (x >= view[0] && x <= view[2]);
    }

    _copy(icon, rect) {
        const copy = icon.app.create_icon_texture(this.taskbar.iconSize);
        copy.set_pivot_point(0.5, 0.5);
        this.layer.add_child(copy);
        const [, , w, h] = copy.get_preferred_size();
        copy.set_size(w, h);
        copy._full = (rect[2] - rect[0]) / Math.max(1, w);
        return copy;
    }

    _start(waiting, rect) {
        const s = this.bar.scale;
        const slot = centre(rect);
        // it leaves the goo where the goo ends, a little before its own place
        const drop = Object.assign(new Drop('open', [slot[0] - 26 * s, slot[1]], slot, this.power, s),
            {item: waiting.item, icon: waiting.icon});
        drop.copy = this._copy(waiting.icon, rect);
        drop.copy.opacity = 0;
        return drop;
    }

    _close(item) {
        const icon = this.items.get(item);
        const flying = this.drops.find(d => d.item === item);
        const bin = icon?.icon?._iconBin;
        const rect = flying?.rect ?? rectOf(bin);
        if (flying && flying.kind !== 'close')
            this._end(flying, false);
        if (!rect || !this._inView(rect) || !this.lively || this.drops.length >= SLOTS)
            return;
        const s = this.bar.scale;
        const slot = centre(rect);
        const drop = Object.assign(new Drop('close', slot, slot, this.power, s), {item, icon, rect});
        // still on its way in: it turns back from where it is, as big as it is
        if (flying?.copy) {
            drop.x.value = flying.x.value;
            drop.y.value = flying.y.value;
            drop.y.speed = Math.max(0, flying.y.speed);
            drop.r.value = flying.r.value;
            drop.size.value = flying.size.value;
        }
        drop.copy = this._copy(icon, rect);
        drop.sink = new Sink();
        drop.copy.add_effect(drop.sink);
        bin.opacity = 0;    // Zorin's own shrinking picture; the item goes in a moment
        this.drops.push(drop);
        this.wake();
    }

    _end(drop, show = true) {
        this.drops = this.drops.filter(d => d !== drop);
        drop.copy?.destroy();
        if (show && drop.kind !== 'close' && this.items.has(drop.item))
            drop.icon.icon._iconBin.opacity = 255;
    }

    /** The right end the goo must keep while something is still sinking there (or -Infinity). */
    get reach() {
        return Math.max(-Infinity, ...this.drops.filter(d => d.kind === 'close').map(d => d.slot[0] + 34 * d.s));
    }

    /** One frame; returns whether anything still moves. `into` is the shader's uniforms, `origin` the canvas's place. */
    step(dt, into, origin) {
        const s = this.bar.scale;
        for (const drop of [...this.drops]) {
            if (drop.kind === 'wait') {
                const rect = rectOf(drop.icon.icon._iconBin);
                if (rect && !this._inView(rect)) {
                    this._end(drop);
                } else if (rect && !drop.item.needs_allocation?.() && drop.waiting++ > 0) {
                    const real = this._start(drop, rect);
                    real.rect = rect;
                    this.drops[this.drops.indexOf(drop)] = real;
                } else if (drop.waiting > 30 || !this.items.has(drop.item)) {
                    this._end(drop);
                } else {
                    drop.waiting++;
                }
                continue;
            }
            // the slot may move as others come and go: the drop heads for where it is now
            if (drop.kind !== 'close') {
                const rect = rectOf(drop.icon.icon._iconBin);
                if (rect) {
                    drop.rect = rect;
                    drop.slot = centre(rect);
                    drop.x.target = drop.slot[0];
                    drop.y.target = drop.slot[1];
                }
            }
            drop.step(dt);
            if (drop.done || !this.lively) {
                this._end(drop);
                continue;
            }
            const {copy} = drop;
            if (!copy)
                continue;
            const size = drop.size.value * copy._full;
            copy.set_position(drop.x.value - copy.width / 2, drop.y.value - copy.height / 2);
            copy.set_scale(size, size);
            if (drop.kind === 'open') {
                copy.opacity = Math.round(255 * ease((drop.t - 0.02) / 0.09));
            } else {
                const h = copy.height;
                drop.sink.setUniforms({frame: [copy.width, h], wave: [drop.slot[0], s],
                    level: h + 6 * s - drop.under * (h + 12 * s)});
            }
        }
        const none = [0, 0, 0, 0];
        const zone = [Infinity, Infinity, -Infinity, -Infinity];
        for (let i = 0; i < SLOTS; i++) {
            const d = this.drops[i];
            if (!d?.r || d.r.value <= 0.05) {
                into[`drop${i}`] = none;
                continue;
            }
            const [x, y, r] = [d.x.value - origin[0], d.y.value - origin[1], d.r.value];
            into[`drop${i}`] = [x, y, r, 11 * s * d.neck * (d.kind === 'open' ? 1 : 0)];
            zone[0] = Math.min(zone[0], x - r - 32 * s);
            zone[1] = Math.min(zone[1], y - r - 14 * s);
            zone[2] = Math.max(zone[2], x + r + 32 * s);
            zone[3] = Math.max(zone[3], y + r + 60 * s);
        }
        into.zone = zone[2] > zone[0] ? zone : none;
        let moving = this.drops.length > 0;
        for (const liquid of this.liquids.values())
            moving = this._flow(liquid, dt) || moving;
        return moving;
    }

    // ── needs attention ─────────────────────────────────────────────────────

    // Zorin shakes an icon every three seconds until it is looked at. Here: one pulse, and a dot that stays.
    _watchAttention() {
        const animator = this.taskbar.iconAnimator;
        if (typeof animator?.addAnimation !== 'function' || typeof animator.removeAnimation !== 'function' ||
            !Array.isArray(animator._animations?.dance))
            return;
        this.animator = animator;
        const {addAnimation: add, removeAnimation: remove} = animator;
        animator.addAnimation = (target, name) => {
            if (name !== 'dance' || !(this.power > 0))
                return add.call(animator, target, name);
            return this._quietly(() => this._alert(target));
        };
        animator.removeAnimation = (target, name) => {
            this._quietly(() => this._calm(target));
            return remove.call(animator, target, name);
        };
        if (this.power > 0) {
            for (const {target} of [...animator._animations.dance]) {
                remove.call(animator, target, 'dance');
                this._alert(target);
            }
        }
    }

    _alert(bin) {
        if (this.urgent.has(bin))
            return;
        const icon = [...this.items.values()].find(i => i.icon._iconBin === bin);
        const dot = new St.Widget({style_class: 'blobbar-dot', reactive: false});
        const parent = icon?._dtpIconContainer;
        if (parent) {
            dot.x_align = Clutter.ActorAlign.END;
            dot.y_align = Clutter.ActorAlign.START;
            dot.x_expand = dot.y_expand = true;
            // Zorin's own number says it already
            const badge = icon._numberOverlayBin;
            if (badge)
                badge.bind_property_full('visible', dot, 'visible', 2 /* SYNC_CREATE */, (_, v) => [true, !v], null);
            parent.add_child(dot);
        }
        dot.connect('destroy', () => (dot._gone = true));
        this.urgent.set(bin, dot);
        const rect = rectOf(bin);
        if (!icon || !rect || !this.lively || this.drops.length >= SLOTS)
            return;
        const slot = centre(rect);
        this.drops.push(Object.assign(new Drop('pulse', slot, slot, this.power, this.bar.scale), {icon, rect,
            item: [...this.items].find(([, i]) => i === icon)[0]}));
        bin.set_pivot_point(0.5, 0.5);
        const by = 1 + 0.22 * this.power;
        bin.ease({scale_x: by, scale_y: by, duration: 150, mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onStopped: () => bin.ease({scale_x: 1, scale_y: 1, duration: 420, mode: Clutter.AnimationMode.EASE_OUT_BACK})});
        this.wake();
    }

    _calm(bin) {
        const dot = this.urgent.get(bin);
        this.urgent.delete(bin);
        if (dot && !dot._gone)
            dot.destroy();
    }

    // ── progress ────────────────────────────────────────────────────────────

    // Zorin's taskbar already hears what apps say about downloads and copies, but only shows the count.
    _watchMonitor() {
        this.monitor = this.bar.panel.panelManager?.notificationsMonitor;
        if (typeof this.monitor?.getState !== 'function' || typeof this.monitor.emit !== 'function') {
            this.monitor = null;
            return;
        }
        const emit = this.monitor.emit;
        this.monitor.emit = (name, ...args) => {
            const result = emit.call(this.monitor, name, ...args);
            if (String(name).startsWith('update-')) {
                for (const icon of this.items.values()) {
                    if (name === `update-${icon.app.id}`)
                        this._quietly(() => this._progress(icon));
                }
            }
            return result;
        };
        for (const icon of this.items.values())
            this._progress(icon);
    }

    _progress(icon) {
        const state = this.monitor?.getState(icon.app);
        const value = this.power > 0 && state?.['progress-visible'] && Number.isFinite(state.progress)
            ? cut(state.progress) : null;
        let liquid = this.liquids.get(icon);
        if (value === null) {
            if (liquid && !liquid.leaving) {
                // done, or given up: the rest of the way, then gone
                liquid.leaving = true;
                liquid.level.target = 1;
                this.wake();
            }
            return;
        }
        if (!liquid) {
            const actor = new St.Widget({reactive: false, style: 'background-color: black;'});
            const effect = new Liquid();
            actor.add_effect(effect);
            const host = icon._dtpIconContainer;
            if (!host || !this.layer)
                return;
            // over the picture, under Zorin's count
            const badge = icon._numberOverlayBin;
            if (badge?.get_parent() === host)
                host.insert_child_below(actor, badge);
            else
                host.add_child(actor);
            actor.set({x_align: Clutter.ActorAlign.START, y_align: Clutter.ActorAlign.START, x_expand: true, y_expand: true});
            actor.connect('notify::mapped', () => actor.mapped && this.wake());
            liquid = {icon, actor, picture: icon.icon._iconBin, effect, level: new Spring(0, FINE), time: 0};
            actor.connect('destroy', () => {
                liquid.gone = true;
                if (this.liquids.get(icon) === liquid)
                    this.liquids.delete(icon);
            });
            this.liquids.set(icon, liquid);
        }
        liquid.leaving = false;
        liquid.level.target = value;
        if (!moves())
            liquid.level.reset(value);
        this.wake();
    }

    _flow(liquid, dt) {
        const {actor, effect, level} = liquid;
        if (liquid.gone)
            return false;
        level.step(dt);
        if (!moves())
            level.reset(level.target);
        liquid.time += dt;
        // exactly over the picture (a square in the middle of its actor, which has room around it), however Zorin lays the two out
        const to = rectOf(liquid.picture);
        const side = to ? Math.round(Math.min(to[2] - to[0], to[3] - to[1]) * PICTURE) : 0;
        if (side && actor.width !== side)
            actor.set_size(side, side);
        const at = rectOf(actor);
        if (to && at) {
            actor.translation_x += Math.round((to[0] + to[2] - side) / 2 - at[0]);
            actor.translation_y += Math.round((to[1] + to[3] - side) / 2 - at[1]);
        }
        const [w, h] = [side, side];
        const speed = Math.min(1, Math.abs(level.speed) * 3);
        // it only ripples while it rises
        effect.setUniforms({frame: [Math.max(1, w), Math.max(1, h)], level: h * (1 - level.value),
            wave: [speed > 0 ? liquid.time * 7 : 0, 1.6 * speed, this.bar.scale]});
        if (level.settled && liquid.leaving) {
            actor.destroy();
            return false;
        }
        // out of sight (a fullscreen window) nothing moves; it is drawn again once it shows
        return side > 0 && !level.settled;
    }

    // ── off again ───────────────────────────────────────────────────────────

    /** The strength changed: with it off, everything here is put away and Zorin's own ways return. */
    refresh() {
        if (this.power > 0) {
            for (const icon of this.items.values())
                this._quietly(() => this._progress(icon));
            return;
        }
        for (const drop of [...this.drops])
            this._end(drop);
        for (const liquid of [...this.liquids.values()])
            liquid.actor.destroy();
        for (const bin of [...this.urgent.keys()]) {
            this._calm(bin);
            this.animator?.addAnimation(bin, 'dance');
        }
        this.wake();
    }

    destroy() {
        for (const drop of [...this.drops])
            this._quietly(() => this._end(drop));
        for (const liquid of [...this.liquids.values()])
            this._quietly(() => liquid.actor.destroy());
        for (const bin of [...this.urgent.keys()])
            this._quietly(() => this._calm(bin));
        if (this.added)
            this._quietly(() => this.box.disconnect(this.added));
        this._quietly(() => this.box.disconnectObject(this));
        for (const item of this.items.keys()) {
            this._quietly(() => {
                item.disconnectObject(this);
                delete item.animateOutAndDestroy;
                delete item.show;
            });
        }
        this.items.clear();
        if (this.animator) {
            delete this.animator.addAnimation;
            delete this.animator.removeAnimation;
        }
        if (this.monitor)
            delete this.monitor.emit;
        this.music.destroy();
        this.layer?.destroy();
    }

    /** Tests: what is out now. */
    get count() {
        return {drops: this.drops.length, copies: this.layer?.get_n_children() ?? 0, liquids: this.liquids.size,
            dots: this.urgent.size};
    }
}

/** Minimised windows drain into their icons. One for all bars: GNOME says which window, and where its icon is. */
export class Drains {
    constructor(bars, strength) {
        this.bars = bars;
        this.strength = strength;
        this.list = new Set();
        this.id = global.window_manager.connect('minimize', (_, actor) => {
            try {
                this._start(actor);
            } catch (e) {
                console.log(`blobbar: ${e.message}`);
            }
        });
    }

    _start(actor) {
        const power = this.strength.power;
        const win = actor.meta_window;
        if (!(power > 0) || !moves() || !win || Main.overview.visible || this.list.size >= 4 ||
            actor.get_parent() !== global.window_group || win.is_fullscreen() ||
            Main.extensionManager.lookup('parasite@local')?.stateObj?.sinks?.(actor))
            return;
        const [ok, geom] = win.get_icon_geometry();
        const f = win.get_frame_rect();
        // only into an icon that is on one of our bars
        if (!ok || geom.width < 2 || ![...this.bars()].some(bar => bar.canvas.visible && geom.y >= bar.top - 20 &&
            bar.panel.monitor?.index === win.get_monitor()))
            return;
        const s = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const mid = [geom.x + geom.width / 2, geom.y + geom.height / 2];
        const canvas = new St.Widget({reactive: false, style: 'background-color: black;', name: 'blobbarDrain'});
        const effect = new Drain();
        canvas.add_effect(effect);
        // Behind the window as it shrinks away: the goo is what it leaves, never a cover over it.
        global.window_group.insert_child_below(canvas, actor);
        const wide = Math.min(f.width * 0.5, 260 * s) * (0.2 + 0.4 * power), tall = Math.min(f.height * 0.4, (90 + 90 * power) * s);
        const cx = f.x + f.width / 2, low = Math.min(f.y + f.height - 6 * s, mid[1] - 30 * s);
        const body = [cx - wide, low - tall, cx + wide, low].map(v => new Spring(v, ISLAND));
        const end = 6 * s;
        [mid[0] - end, mid[1] - end, mid[0] + end, mid[1] + end].forEach((v, i) => (body[i].target = v));
        // the lower edge goes first and drags the rest after it
        body[3].speed = 900 * s;
        const drain = {canvas, effect, body, mid, s, t: 0};
        drain.clock = new Clutter.Timeline({actor: global.stage, duration: 1000, repeat_count: -1});
        drain.last = GLib.get_monotonic_time();
        drain.clock.connect('new-frame', () => {
            try {
                this._step(drain);
            } catch (e) {
                console.log(`blobbar: ${e.message}`);
                this._end(drain);
            }
        });
        canvas.connect('destroy', () => (drain.gone = true));
        this.list.add(drain);
        this._step(drain);
        drain.clock.start();
    }

    _step(drain) {
        const now = GLib.get_monotonic_time();
        const dt = Math.min(0.05, Math.max(0, (now - drain.last) / 1e6));
        drain.last = now;
        const quick = dt * this.strength.hurry;
        drain.t += quick;
        const {body, mid, s} = drain;
        body.forEach(spring => spring.step(quick));
        const b = body.map(spring => spring.value);
        const size = Math.max(b[2] - b[0], b[3] - b[1]);
        if (drain.t > 1.2 || size < 16 * s || drain.gone)
            return this._end(drain);
        const pad = 30 * s;
        const all = [Math.min(b[0], mid[0]) - pad, Math.min(b[1], mid[1]) - pad, Math.max(b[2], mid[0]) + pad, mid[1] + pad]
            .map(Math.round);
        drain.canvas.set_position(all[0], all[1]);
        drain.canvas.set_size(all[2] - all[0], all[3] - all[1]);
        drain.effect.setUniforms({frame: [all[2] - all[0], all[3] - all[1]],
            body: [b[0] - all[0], b[1] - all[1], b[2] - all[0], b[3] - all[1]],
            icon: [mid[0] - all[0], mid[1] - all[1], 7 * s], look: [drain.t, s, cut((size - 16 * s) / (30 * s))]});
    }

    _end(drain) {
        drain.clock.stop();
        this.list.delete(drain);
        if (!drain.gone)
            drain.canvas.destroy();
    }

    destroy() {
        global.window_manager.disconnect(this.id);
        for (const drain of [...this.list])
            this._end(drain);
    }
}
