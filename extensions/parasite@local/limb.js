// What the reactions draw with: goo that belongs to Isle's island. Out of its flat lower edge can come a soft swelling
// or a sharp spike, up to three reaching strands, and one drop of a body. Never above that edge, so never over the
// island, unless `edge` lets it (a body that is still where a notification was).
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {islandActor, rectOf} from './growth.js';
import {mood} from './mood.js';
import {effectPoint, shaderEffect, shapes} from './shader.js';
import {isLight} from './tone.js';
import {Look, SKIN, never} from './venom/look.js';
import {sky} from './venom/sky.js';

// root: the island's flat edge (x1, y, x2) and scale; swell: x, half width, depth, sharpness; body: a rounded box;
// look: its corner, neck half width, melt, ripple; tip: where a strand ends, and how thick; tone: edge cut on (1/0),
// time, strand life, opacity
const UNIFORMS = {frame: 2, root: 4, swell: 4, body: 4, look: 4, tip0: 3, tip1: 3, tip2: 3, tone: 4};
const SHAPE = `
    vec2 p = ${effectPoint('frame')};
    float s = root.w;
    float edge = root.y;
    float cx = (root.x + root.z) * 0.5;
    float d = 1e5;
    float seen = 0.0;
    if (abs(swell.z) > 0.01) {
        float u = (p.x - swell.x) / max(swell.y, 1.0);
        float soft = exp(-u * u * 2.4);
        float spike = exp(-abs(u) * 5.0);
        float h = mix(soft, spike, swell.w);
        float slope = swell.z / max(swell.y, 1.0) * mix(2.4 * abs(u) * 2.0 * soft, 5.0 * spike, swell.w);
        d = (p.y - edge - swell.z * h) / sqrt(1.0 + slope * slope);
        seen = smoothstep(0.02, 0.08, h);
    }
    if (body.z > body.x) {
        float b = box(p, body, look.x);
        if (look.y > 0.1) {
            // the neck: a waist from the island's edge into the body
            float top = edge - 2.0 * s, low = max(top + 1.0, (body.y + body.w) * 0.5);
            float t = clamp((p.y - top) / (low - top), 0.0, 1.0);
            float w = look.y * (0.4 + 0.6 * pow(abs(2.0 * t - 1.0), 1.6));
            float n = max(abs(p.x - mix(cx, (body.x + body.z) * 0.5, t)) - w, max(top - p.y, p.y - low));
            b = smin(b, n, look.z);
            b = smin(b, box(p, vec4(cx - look.y * 1.8, edge - 6.0 * s, cx + look.y * 1.8, edge + 0.5), 3.0 * s), look.z);
        }
        b += (sin(p.x * 0.045 / s + tone.y * 3.1) + sin(p.y * 0.05 / s - tone.y * 2.3)) * 1.6 * s * look.w;
        d = min(d, b);
        seen = 1.0;
    }
    float r = max(tip0.z, max(tip1.z, tip2.z));
    if (r > 0.1) {
        d = min(d, reach(p, tip0, 0.0, cx, edge, s));
        d = smin(d, reach(p, tip1, 1.0, cx, edge, s), 10.0 * s);
        d = smin(d, reach(p, tip2, 2.0, cx, edge, s), 10.0 * s);
        seen = 1.0;
    }
`;
const PARTS = `
    ${shapes}
    float reach(vec2 p, vec3 tip, float i, float cx, float edge, float s) {
        if (tip.z < 0.1) return 1e5;
        float from = cx + (i - 1.0) * (root.z - root.x) * 0.24;
        float top = edge - 2.0 * s;
        float len = max(tip.y - top, 1.0);
        float t = clamp((p.y - top) / len, 0.0, 1.0);
        float sway = sin(t * 5.0 + i * 2.3 + tone.y * 3.0) * sin(t * 3.14159) * 6.0 * s * tone.z;
        float x = mix(from, tip.x, t * t * (3.0 - 2.0 * t)) + sway;
        float w = tip.z * (0.42 + 0.9 * pow(1.0 - t, 3.0));
        float lean = 1.5 * abs(tip.x - from) / len;
        float c = max((abs(p.x - x) - w) / sqrt(1.0 + lean * lean), max(top - p.y, p.y - tip.y));
        return smin(c, length(p - tip.xy) - tip.z, 5.0 * s);
    }
`;

const Limb = shaderEffect('Limb', UNIFORMS, `${SHAPE}
    float fill = clamp(0.5 - d, 0.0, 1.0) * seen;
    float rim = fill - clamp(0.5 - (d + 1.2 * s), 0.0, 1.0) * seen;
    float below = clamp(p.y - edge + 0.5, 0.0, 1.0);
    fill *= mix(1.0, below, tone.x);
    // no hairline where it joins the island
    rim *= smoothstep(1.0 * s, 5.0 * s, p.y - edge);
    cogl_color_out = vec4(vec3(0.08 * max(rim, 0.0)), fill) * tone.w;
`, PARTS);

// Venom's: the same shapes as a height picture that Look lights. Deep inside a large body it is dry, and plain black.
const Limb2 = shaderEffect('VenomLimb', {...UNIFORMS, place: 4}, `${SHAPE}
    float cover = clamp(0.5 - d, 0.0, 1.0) * seen * mix(1.0, clamp(p.y - edge + 0.5, 0.0, 1.0), tone.x), deep = max(-d, 0.0) / s;
    cover *= max(smoothstep(0.0, 3.0 * s, p.y - edge), smoothstep(2.0, 6.0, deep));       // no line along the island
    float cord = fbm(vec2(p.x / s * 0.045 + 1.1 * vn(p / s * 0.03), p.y / s * 0.016 - tone.y * 0.35));
    float high = (1.0 - exp(-deep / 5.0)) * 11.0 + cord * 22.0 * smoothstep(0.0, 16.0, deep);
    cogl_color_out = picture(high * cover, cover * tone.w, smoothstep(18.0, 46.0, deep), 0.0);
`, `${SKIN}${PARTS}`, never);

export const NOTHING = {swell: [0, 1, 0, 0], body: [0, 0, 0, 0], look: [0, 0, 1, 0], tip0: [0, 0, 0], tip1: [0, 0, 0],
    tip2: [0, 0, 0], tone: [1, 0, 0, 1]};

/** Isle's island when it hangs from the top edge and is fully there, else null: reactions need it. */
export function hangingIsland() {
    const actor = islandActor();
    return actor?.mapped && actor.opacity === 255 && actor._pillGap === null && rectOf(actor) ? actor : null;
}

/** A canvas for one reaction, just under the island or, with `over`, just above it. */
export class Limbs {
    constructor(island, over = false) {
        this.canvas = new St.Widget({reactive: false, visible: false, name: 'parasiteReaction',
            style: 'background-color: black;'});
        this.island = island;
        this._over = null;
        if (mood.venom) {
            this.sky = sky();
            this.canvas.add_effect(this.light = new Look());
        }
        this.effect = this.sky ? new Limb2() : new Limb();
        this.canvas.add_effect(this.effect);
        this.canvas.connect('destroy', () => {
            this.gone = true;
            this.sky?.release();
        });
        const group = Main.layoutManager.uiGroup;
        if (over)
            group.insert_child_above(this.canvas, island);
        else
            group.insert_child_below(this.canvas, island);
    }

    /** `area`: what to cover on screen; the rest is in screen terms too, as the shader's uniforms. */
    draw(area, root, s, values) {
        if (this.gone)
            return;
        const [x1, y1, x2, y2] = area.map(Math.round);
        const v = {...NOTHING, ...values};
        const move = ([x, y, ...rest]) => [x - x1, y - y1, ...rest];
        const box = r => r[2] > r[0] ? [r[0] - x1, r[1] - y1, r[2] - x1, r[3] - y1] : [0, 0, 0, 0];
        this.canvas.set_position(x1, y1);
        this.canvas.set_size(Math.max(1, x2 - x1), Math.max(1, y2 - y1));
        const frame = [Math.max(1, x2 - x1), Math.max(1, y2 - y1)];
        if (this.sky) {
            const middle = (root[0] + root[2]) / 2, m = Main.layoutManager.primaryMonitor;
            const place = [middle - x1, root[1] - y1, s, s * Math.ceil(this.canvas.get_resource_scale() || 1)];
            this.effect.setUniforms({place});
            this.light.setUniforms({frame, place, sky: this.sky.colours, light: isLight() ? 1 : 0, time: [1.2, 7, 0, 0], room: [0, 0, 0],
                screen: [(middle - m.x) / s, (root[1] - m.y) / s, m.width / s, m.height / s]});
            this.canvas.queue_redraw();
        }
        this.effect.setUniforms({
            frame,
            root: [root[0] - x1, root[1] - y1, root[2] - x1, s],
            swell: [v.swell[0] - x1, ...v.swell.slice(1)], body: box(v.body), look: v.look,
            tip0: move(v.tip0), tip1: move(v.tip1), tip2: move(v.tip2), tone: v.tone,
        });
        this.canvas.show();
    }

    /** Draws just above `actor` (another child of uiGroup), or with null back under the island. */
    above(actor) {
        if (this.gone || actor === this._over || !this.island.get_parent())
            return;
        this._over = actor;
        const group = Main.layoutManager.uiGroup;
        if (actor?.get_parent() === group)
            group.set_child_above_sibling(this.canvas, actor);
        else
            group.set_child_below_sibling(this.canvas, this.island);
    }

    destroy() {
        if (!this.gone)
            this.canvas.destroy();
    }
}
