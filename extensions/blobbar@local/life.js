// The living part of the taskbar: an app buds off the goo and becomes its icon, sinks back in when it closes,
// one that needs you pulses once and leaves a dot, and progress fills an icon
// like liquid. Zorin's buttons are never moved, delayed or resized by any of it: they are at full size from their first
// frame, and only copies of their pictures travel.
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {shaderEffect, effectPoint} from './shader.js';
import {Icons} from './icons.js';
import {Drop, SLOTS, ease} from './drop.js';
import {Liquids} from './liquids.js';
import {rectOf} from './measure.js';
import {Music} from './music.js';

const moves = () => St.Settings.get().enable_animations;

// A picture going under: what is below `level` (a wavy line) is hidden.
const Sink = shaderEffect('Sink', {frame: 2, level: 1, wave: 2}, `
    vec2 p = ${effectPoint('frame')};
    float y = level + (sin(p.x / wave.y * 0.33 + wave.x) * 1.6 + sin(p.x / wave.y * 0.19 - wave.x) * 1.4) * wave.y;
    cogl_color_out *= clamp(y - p.y + 0.5, 0.0, 1.0);
`);

const centre = r => [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2];

export class Life {
    /** `bar` is blobbar's own record of one taskbar; `strength.power` how lively; `wake` starts its frames. */
    constructor(bar, strength, wake) {
        Object.assign(this, {bar, strength, wake});
        this.taskbar = bar.panel.taskbar;
        this.box = this.taskbar._box;
        this.drops = [];
        this.items = new Map();
        this.liquids = new Liquids(this);
        this.urgent = new Map();
        this.icons = new Icons(this.taskbar, () => this.items.values(), icon => this.quietly(() => this.liquids.tell(icon)));
        // copies travel here: over the goo, under the bar's own icons
        this.layer = new St.Widget({reactive: false, name: 'blobbarLife'});
        this.layer.connect('destroy', () => (this.layer = null));
        Main.layoutManager.uiGroup.insert_child_above(this.layer, bar.canvas);
        this.added = this.box.connect('child-added', (_, item) => this.quietly(() => this._add(item, true)));
        for (const item of this.box.get_children())
            this.quietly(() => this._add(item, false));
        this.quietly(() => this._watchAttention());
        this.quietly(() => this.liquids.listen());
        this.music = new Music(bar.menu, () => this.power > 0);
        this.box.connectObject('destroy', () => (this.added = 0), this);
    }

    get power() {
        return this.strength.power;
    }

    get lively() {
        return this.power > 0 && moves() && this.bar.canvas.visible && !Main.overview.visible && !!this.layer;
    }

    /** Whatever goes wrong in here, Zorin's bar goes on. */
    quietly(fn) {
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
            this.quietly(() => this._close(item));
            leave.call(item);
        };
        this.quietly(() => this.icons.add(icon));
        this.quietly(() => this.liquids.tell(icon));
        // a really new one: Zorin makes it at no size, and moves the others about by taking them out and putting them back
        if (!fresh || item.scale_x !== 0 || !this.taskbar._shownInitially || !this.lively)
            return;
        const show = item.show;
        item.show = () => {
            delete item.show;
            // there and clickable at once; only its picture arrives later
            show.call(item, false);
            this.quietly(() => this._open(item));
        };
    }

    _forget(item) {
        const icon = this.items.get(item);
        this.items.delete(item);
        this.icons.forget(icon);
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
        this.icons.show(icon, false);
        const drop = {item, icon, waiting: 0, kind: 'wait'};
        this.drops.push(drop);
        this.wake();
    }

    // A full bar scrolls: a button outside its window gets no drop.
    _inView(rect) {
        const {_scrollView: row} = this.taskbar, view = rectOf(row), x = (rect[0] + rect[2]) / 2;
        // about to be laid out again, as when a name changes, it tells the width it would like: then it ends where the readings begin
        return !view || (x >= view[0] && x <= (row.has_allocation() ? view[2] : this.bar.end));
    }

    _copy(icon, rect) {
        const copy = this.icons.copy(icon);
        copy.set_pivot_point(0.5, 0.5);
        this.layer.add_child(copy);
        const [, , w, h] = copy.get_preferred_size();
        copy.set_size(w, h);
        // a name is as large as it is written
        copy._full = copy instanceof St.Label ? 1 : (rect[2] - rect[0]) / Math.max(1, w);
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
        this.icons.show(icon, false);   // Zorin's own shrinking picture; the item goes in a moment
        this.drops.push(drop);
        this.wake();
    }

    _end(drop, show = true) {
        this.drops = this.drops.filter(d => d !== drop);
        drop.copy?.destroy();
        if (show && drop.kind !== 'close' && this.items.has(drop.item))
            this.icons.show(drop.icon, true);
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
        return this.liquids.step(dt) || this.drops.length > 0;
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
            return this.quietly(() => this._alert(target));
        };
        animator.removeAnimation = (target, name) => {
            this.quietly(() => this._calm(target));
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

    // ── off again ───────────────────────────────────────────────────────────

    /** The strength changed: with it off, everything here is put away and Zorin's own ways return. */
    refresh() {
        if (this.power > 0) {
            for (const icon of this.items.values())
                this.quietly(() => this.liquids.tell(icon));
            return;
        }
        for (const drop of [...this.drops])
            this._end(drop);
        this.liquids.empty();
        for (const bin of [...this.urgent.keys()]) {
            this._calm(bin);
            this.animator?.addAnimation(bin, 'dance');
        }
        this.wake();
    }

    destroy() {
        for (const drop of [...this.drops])
            this.quietly(() => this._end(drop));
        this.quietly(() => this.liquids.destroy());
        for (const bin of [...this.urgent.keys()])
            this.quietly(() => this._calm(bin));
        this.quietly(() => this.icons.destroy());
        if (this.added)
            this.quietly(() => this.box.disconnect(this.added));
        this.quietly(() => this.box.disconnectObject(this));
        for (const item of this.items.keys()) {
            this.quietly(() => {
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
        this.music.destroy();
        this.layer?.destroy();
    }

    /** Tests: what is out now. */
    get count() {
        return {drops: this.drops.length, copies: this.layer?.get_n_children() ?? 0, liquids: this.liquids.size,
            dots: this.urgent.size};
    }
}
