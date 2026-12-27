// How the goo of Venom's taskbar previews is drawn (stretch.js tells how far it is): the height picture that Look lights.
import {shaderEffect} from '../shader.js';
import {FLESH, LAID} from './flesh.js';
import {POINT, never} from './look.js';

// panel: where it is now; neck: the middle of the cords at the bar, their middle at the panel, half their width there, and at
// the bar; pull: how closed the cords are, how far the panel is dry, their waist, how rough the panel is; state: the seed, the
// upper edge of the bar, inside which the goo is as flat as the bar.
export const Cords = shaderEffect('VenomCords', {frame: 2, place: 4, panel: 4, neck: 4, pull: 4, state: 2}, `
    vec2 p = ${POINT};
    vec3 goo = max(cords(p), top(p));
    float out_ = smoothstep(state.y + 8.0, state.y - 3.0, p.y);
    goo.xz *= out_;
    vec2 thread = vec2(0.0);${LAID}`, `${FLESH}
    // the middle of the cord at (-1 to 1 across them all) and half the width of them all, so far up
    vec2 cord(float at, float u) {
        u = clamp(u, 0.0, 1.0);
        float half_ = mix(neck.w, neck.z, pow(u, 1.6)) * (1.0 - pull.z * 1.9 * u * (1.0 - u));
        return vec2(mix(neck.x, neck.y, u * u * (3.0 - 2.0 * u)) + at * half_, half_);
    }
    vec3 cords(vec2 p) {
        float low = panel.y + panel.w - 12.0, bot = state.y + 9.0, seed = state.x, high = max(bot - low, 1.0);
        if (p.y <= low || p.y >= bot)
            return vec3(0.0);
        float u = (bot - p.y) / high, inside = -1000.0, end = pow(abs(2.0 * u - 1.0), 2.4);
        for (int i = 0; i < 5; i++) {
            vec2 one = h2(vec2(float(i) * 3.7, seed));
            float at = (float(i) - 2.0 + 0.7 * (one.x - 0.5)) / 2.3;
            vec2 here = cord(at, u);
            float lean = (cord(at, u + 0.02).x - cord(at, u - 0.02).x) / (0.04 * max(high, 24.0)), each = here.y / 5.0;
            // as thick as makes one skin of them all, or thin, and then thicker where it holds
            float thick = mix(1.1 + 1.5 * one.y + each * 1.15 * end, each * 1.5, smoothstep(0.42, 1.1, pull.x));
            inside = smax(inside, thick - abs(p.x - here.x) / sqrt(1.0 + lean * lean), 3.5);
        }
        // while they are short they lie nearly flat, and would stick out at the sides
        vec2 all = cord(0.0, u);
        inside = min(inside, min(all.y + 2.0, panel.z * 0.5 - 6.0) - abs(p.x - all.x));
        float cover = clamp(inside * place.w + 0.5, 0.0, 1.0), lies = smoothstep(2.0, 12.0, p.y - low);     // they lie down in the panel
        return vec3((1.0 - exp(-max(inside, 0.0) / 2.6)) * 11.0 * lies, 1.0, lies) * cover;
    }
    vec3 top(vec2 p) {
        float seed = state.x, inside = -box(p, panel, min(20.0, panel.w * 0.5));
        if (inside < -9.0)
            return vec3(0.0);
        inside += pull.w * (vn(p / 24.0 + seed) - 0.5);
        vec2 c = (p - panel.xy - panel.zw * 0.5) / panel.zw;
        float dry = smoothstep(-0.09, 0.09, pull.y - length(c) + 0.16 * (vn(p / 30.0 + seed) - 0.5)), edge = max(inside, 0.0);
        vec3 g = skin(vec2(p.x, p.y * 0.9), 1.0, max(1.0 - dry, 0.92 * exp(-edge / 2.6)), inside, vec2(48.0), seed);
        return vec3(g.x + 9.0 * (1.0 - exp(-edge / 7.0)) * g.y * (1.0 - dry * step(4.0, edge)), g.yz);
    }
`, never);
