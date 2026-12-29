// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 zickrian

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';

import {isLight} from './tone.js';

// GNOME 46 and 47 name their snippet hooks themselves; later ones use Cogl's.
const FRAGMENT = Shell.SnippetHook?.FRAGMENT ?? Cogl.SnippetHook.FRAGMENT;

/** GLSL for where the pixel drawn is on an actor `size` big at whole pixels, in its units: the effect's texture is 3
 * pixels larger than the actor, 2 of them before it (Clutter's `_clutter_actor_box_enlarge_for_effects`). */
export const effectPoint = size => `(cogl_tex_coord_in[0].xy * (${size} + 3.0) - 2.0)`;

/** GLSL for a box with round corners, and for two shapes melting into each other. */
export const shapes = `float box(vec2 p, vec4 r, float rad) {
        vec2 c = (r.xy + r.zw) * 0.5;
        vec2 h = (r.zw - r.xy) * 0.5;
        rad = min(rad, min(h.x, h.y));
        vec2 q = abs(p - c) - h + rad;
        return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - rad;
    }
    float smin(float a, float b, float k) {
        float h = clamp(0.5 + 0.5 * (b - a) / max(k, 0.001), 0.0, 1.0);
        return mix(b, a, h) - k * h * (1.0 - h);
    }`;

// The light theme: what was drawn, its brightness turned over. Twice gives back what it was.
const TURN = `
    if (turned > 0.5)
        cogl_color_out.rgb += cogl_color_out.a - max(cogl_color_out.r, max(cogl_color_out.g, cogl_color_out.b))
            - min(cogl_color_out.r, min(cogl_color_out.g, cogl_color_out.b));
`;

/** Sets the uniforms in `values` ({name: a number, or an array for a vec}) that changed; redraws if any did. */
function setUniforms(effect, values) {
    let changed = false;
    for (const [name, value] of Object.entries(values)) {
        const list = typeof value === 'number' ? [value] : value;
        const old = effect._values[name];
        if (old && old.length === list.length && old.every((each, i) => each === list[i]))
            continue;
        effect._values[name] = [...list];
        const [size, many] = [effect._sizes[name] ?? list.length].flat();
        if (effect._locations) {
            effect.set_uniform_float(effect._locations[name], size, list);
        } else if (many) {      // GNOME 51 takes no lists, only one of its places after another
            for (let i = 0; i * size < list.length; i++)
                effect.set_uniform_float(`${name}[${i}]`, size, list.slice(i * size, (i + 1) * size));
        } else {
            effect.set_uniform_float(name, size, list);
        }
        changed = true;
    }
    if (changed)
        effect.queue_repaint();
}

/** A class of effect named `name` running `code` per pixel, with `uniforms` ({name: 1 to 4 floats, or [that, how many]}) and `functions`
 * declared before it. Its `setUniforms` takes the values that may have changed. `turn` says when its colours are turned over. */
export function shaderEffect(name, uniforms, code, functions = '', turn = isLight) {
    uniforms = {...uniforms, turned: 1};
    code += TURN;
    const types = Object.entries(uniforms).map(([uniform, type]) => {
        const [size, count] = [type].flat();
        return `uniform ${size === 1 ? 'float' : `vec${size}`} ${uniform}${count ? `[${count}]` : ''};`;
    });
    const declarations = `${types.join('\n')}\n${functions}`;
    // GNOME knows classes by name, and each add-on brings its own
    const GTypeName = `Goo${import.meta.url.match(/([\w-]+)@local\//)[1].replace(/\W/g, '')}Shader${name}`;
    if (Shell.GLSLEffect) {
        return GObject.registerClass({GTypeName}, class extends Shell.GLSLEffect {
            _init() {
                super._init();
                this._values = {};
                this._sizes = uniforms;
                this._locations = Object.fromEntries(Object.keys(uniforms).map(uniform => [uniform, this.get_uniform_location(uniform)]));
                this.setUniforms({turned: turn() ? 1 : 0});      // always: the card keeps what the last effect of the kind set
            }

            vfunc_build_pipeline() {
                this.add_glsl_snippet(FRAGMENT, declarations, code, false);
            }

            setUniforms(values) {
                setUniforms(this, values);
            }
        });
    }
    return GObject.registerClass({GTypeName}, class extends Clutter.ShaderEffect {
        _init() {
            super._init();
            this._values = {};
            this._sizes = uniforms;
            this.setUniforms({turned: turn() ? 1 : 0});      // always: the card keeps what the last effect of the kind set
        }

        vfunc_get_static_snippet() {
            return Cogl.Snippet.new(Cogl.SnippetHook.FRAGMENT, declarations, code);
        }

        setUniforms(values) {
            setUniforms(this, values);
        }
    });
}
