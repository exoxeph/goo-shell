// Venom's volume and brightness: the bar is a tube of liquid. Its front leans the way it is pushed, wet and black while it
// moves, rocks once and settles straight. It always stands at the value; GNOME's slider does all the work underneath.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';

import {effectPoint, shaderEffect} from './shader.js';
import {Spring} from './spring.js';
import {Strength} from './strength.js';

const WHOLE = 0.3;          // seconds after it appears in which a change is only the slider being filled in
const MOST = 1.6;

// front: where the fill ends, how far it leans, how wet it is, and the scale. At rest it is what GNOME draws.
const Lean = shaderEffect('Slosh', {frame: 2, front: 4}, `
    vec2 p = ${effectPoint('frame')};
    float s = front.w, r = frame.y * 0.5, y = p.y - r, h = y / frame.y;
    float off = (front.y * 26.0 * h + min(abs(front.y), 1.0) * 14.0 * (0.25 - 2.0 * h * h)) * s;
    vec4 full = texture2D(cogl_sampler0, (vec2(4.0, r) + 2.0) / (frame + 3.0));
    vec4 empty = texture2D(cogl_sampler0, (vec2(frame.x - 3.0, r) + 2.0) / (frame + 3.0));
    float bar = clamp(r - length(vec2(max(abs(p.x - frame.x * 0.5) - frame.x * 0.5 + r, 0.0), y)) + 0.5, 0.0, 1.0);
    float q = p.x + off - front.x + r;                                   // the fill ends in a half circle
    float c = sqrt(max(r * r - y * y, 0.0)), d = c - q, x = (d / s - 5.0) / 6.0, in_ = clamp(d * max(c / r, 0.2) + 0.5, 0.0, 1.0);
    float wet = front.z * in_ * (1.0 - smoothstep(5.0, 12.0, d / s));
    float shine = exp(-pow((x + 0.45) / 0.22, 2.0)) * (0.35 + 0.65 * smoothstep(-0.45, 0.25, -h)) * 0.75 + exp(-pow((x - 0.5) / 0.3, 2.0)) * 0.10;
    vec4 all = mix(empty, full, in_);
    all.rgb = mix(all.rgb, (vec3(0.004, 0.005, 0.008) + vec3(0.72, 0.84, 1.0) * shine) * all.a, wet);
    cogl_color_out = all * bar * cogl_color_in.a;
`, '', () => false);

export function slosh(slider) {
    const dir = Gio.File.new_for_uri(import.meta.url).get_parent(), strength = new Strength(dir, null);
    const tilt = new Spring(0, {stiffness: 240, damping: 11, eps: 0.01});
    let effect = null, speed = 0, was = 0, last = 0, since = 0;
    const clock = new Clutter.Timeline({actor: slider, duration: 1000, repeat_count: -1});
    const rest = () => {
        clock.stop();
        if (effect)
            slider.remove_effect(effect);
        effect = null;
        speed = 0;
        tilt.reset(0);
    };
    const share = () => slider.value / (slider.maximum_value || 1);
    const end = () => share() * (slider.width - slider.height) + slider.height;      // where GNOME's fill ends
    clock.connect('new-frame', () => {
        const now = GLib.get_monotonic_time(), dt = Math.min(0.05, Math.max(0.001, (now - last) / 1e6)), at = share();
        last = now;
        speed += ((at - was) / dt - speed) * (1 - Math.exp(-dt * 40));
        was = at;
        tilt.target = Math.max(-MOST, Math.min(MOST, speed));
        const still = tilt.step(dt);
        if (still && Math.abs(speed) < 0.02 || !slider.mapped) {
            rest();
            return;
        }
        const stir = Math.min(1, Math.max(0, (Math.abs(tilt.value) + Math.abs(speed) * 0.6 - 0.02) / 0.48));
        effect.setUniforms({frame: slider.get_size(), front: [end(), tilt.value, stir * stir * (3 - 2 * stir),
            St.ThemeContext.get_for_stage(global.stage).scale_factor]});
        slider.queue_redraw();
    });
    slider.connect('notify::mapped', () => {
        since = GLib.get_monotonic_time();
        was = share();
        rest();
    });
    slider.connect('notify::value', () => {
        const now = GLib.get_monotonic_time();
        if (effect)
            return;
        if (!slider.mapped || now - since < WHOLE * 1e6 || !strength.venom || !St.Settings.get().enable_animations ||
            slider.get_text_direction() === Clutter.TextDirection.RTL) {
            was = share();
            return;
        }
        last = now - 16000;
        effect = new Lean();
        effect.setUniforms({frame: slider.get_size(), front: [end(), 0, 0, 1]});
        slider.add_effect(effect);
        clock.start();
    });
    slider.connect('destroy', () => {
        clock.stop();
        effect = null;
        strength.destroy();
    });
}
