// The numbers Venom's strands are made of, free of GNOME. A strand is [[from x, y, to x, y], [how thick where it holds, its
// neck, how far it sags, how fast it thins]]; a neck below 0 is the far end of one that has let go. flesh.js draws them.
import {Spring} from '../spring.js';

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const ease = (a, b, v) => {
    v = clamp((v - a) / (b - a));
    return v * v * (3 - 2 * v);
};
/** What [[at, value]…] say at `t`, eased from each to the next. */
export const keyed = (list, t) => {
    const i = list.findIndex(([at]) => at > t);
    if (i <= 0)
        return i ? list.at(-1)[1] : list[0][1];
    const [[a, from], [b, to]] = [list[i - 1], list[i]];
    return mix(from, to, ease(a, b, t));
};
export const spring = (x, stiffness, damping, eps = 0.05) => new Spring(x, {stiffness, damping, eps});

/** A place on the edge of a box, `f` of the way round. */
export function onEdge([x, y, w, h], f) {
    const l = 2 * (w + h) * f;
    if (l < w)
        return [x + l, y];
    if (l < w + h)
        return [x + w, y + l - w];
    return l < 2 * w + h ? [x + 2 * w + h - l, y + h] : [x, y + 2 * (w + h) - l];
}

/** Held at both ends: its neck is thinner the further it is stretched. */
export function held(a, b, thick, rest, sag, foot = 2.6) {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [[...a, ...b], [thick * foot, thick * clamp(rest / Math.max(long, 1), 0.1), sag, thick * 2.2]];
}

/** One that has let go: from `from` thick to `to`. */
export const loose = (a, b, from, to) => [[...a, ...b], [from, -to, 0, 1]];

/** `n` times `size` numbers for a shader, the missing ones 0. */
export const pad = (list, n, size) => Array.from({length: n}, (_, i) => list[i] ?? Array(size).fill(0)).flat();
