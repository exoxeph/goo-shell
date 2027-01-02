// SPDX-License-Identifier: GPL-3.0-or-later
// Progress of downloads and copies: it fills an app's icon like liquid.
import Clutter from 'gi://Clutter';
import St from 'gi://St';

import {FINE, cut} from './drop.js';
import {rectOf} from './measure.js';
import {shaderEffect, effectPoint} from './shader.js';
import {Spring} from './spring.js';

const PICTURE = 0.72;       // how much of an icon's square Zorin's bar fills with the picture itself
const moves = () => St.Settings.get().enable_animations;

// The part of an icon the liquid has not reached yet is dark; a thin bright line on its surface.
const Liquid = shaderEffect('Liquid', {frame: 2, level: 1, wave: 3}, `
    vec2 p = ${effectPoint('frame')};
    float y = level + sin(p.x / wave.z * 0.34 + wave.x) * wave.y * wave.z;
    float dry = clamp(y - p.y + 0.5, 0.0, 1.0);
    float line = clamp(1.0 - abs(p.y - y) / (1.1 * wave.z), 0.0, 1.0) * step(0.5, level) * step(level, frame.y - 0.5);
    cogl_color_out = vec4(vec3(0.75 * line), max(0.66 * dry, 0.75 * line)) * cogl_color_in.a;
`);

/** The liquids that stand now, each under its icon; `life` is the taskbar's (life.js). */
export class Liquids extends Map {
    constructor(life) {
        super();
        this.life = life;
    }

    // Zorin's taskbar already hears what apps say about downloads and copies, but only shows the count.
    listen() {
        this.monitor = this.life.bar.panel.panelManager?.notificationsMonitor;
        if (typeof this.monitor?.getState !== 'function' || typeof this.monitor.emit !== 'function') {
            this.monitor = null;
            return;
        }
        const emit = this.monitor.emit;
        this.monitor.emit = (name, ...args) => {
            const result = emit.call(this.monitor, name, ...args);
            if (String(name).startsWith('update-')) {
                for (const icon of this.life.items.values()) {
                    if (name === `update-${icon.app.id}`)
                        this.life.quietly(() => this.tell(icon));
                }
            }
            return result;
        };
        for (const icon of this.life.items.values())
            this.tell(icon);
    }

    tell(icon) {
        const state = this.monitor?.getState(icon.app);
        const value = this.life.power > 0 && state?.['progress-visible'] && Number.isFinite(state.progress)
            ? cut(state.progress) : null;
        let liquid = this.get(icon);
        if (this.life.icons.tell(icon, value)) {
            liquid?.actor.destroy();
            return;
        }
        if (value === null) {
            if (liquid && !liquid.leaving) {
                // done, or given up: the rest of the way, then gone
                liquid.leaving = true;
                liquid.level.target = 1;
                this.life.wake();
            }
            return;
        }
        if (!liquid) {
            const actor = new St.Widget({reactive: false, style: 'background-color: black;'});
            const effect = new Liquid();
            actor.add_effect(effect);
            const host = icon._dtpIconContainer;
            if (!host || !this.life.layer)
                return;
            // over the picture, under Zorin's count
            const badge = icon._numberOverlayBin;
            if (badge?.get_parent() === host)
                host.insert_child_below(actor, badge);
            else
                host.add_child(actor);
            actor.set({x_align: Clutter.ActorAlign.START, y_align: Clutter.ActorAlign.START, x_expand: true, y_expand: true});
            actor.connect('notify::mapped', () => actor.mapped && this.life.wake());
            liquid = {icon, actor, picture: icon.icon._iconBin, effect, level: new Spring(0, FINE), time: 0};
            actor.connect('destroy', () => {
                liquid.gone = true;
                if (this.get(icon) === liquid)
                    this.delete(icon);
            });
            this.set(icon, liquid);
        }
        liquid.leaving = false;
        liquid.level.target = value;
        if (!moves())
            liquid.level.reset(value);
        this.life.wake();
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
            wave: [speed > 0 ? liquid.time * 7 : 0, 1.6 * speed, this.life.bar.scale]});
        if (level.settled && liquid.leaving) {
            actor.destroy();
            return false;
        }
        // out of sight (a fullscreen window) nothing moves; it is drawn again once it shows
        return side > 0 && !level.settled;
    }

    /** One frame; returns whether any still moves. */
    step(dt) {
        let moving = false;
        for (const liquid of this.values())
            moving = this._flow(liquid, dt) || moving;
        return moving;
    }

    empty() {
        for (const {actor} of [...this.values()])
            actor.destroy();
    }

    destroy() {
        if (this.monitor)
            delete this.monitor.emit;
        this.empty();
    }
}
