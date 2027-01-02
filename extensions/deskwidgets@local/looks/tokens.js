// SPDX-License-Identifier: GPL-3.0-or-later
// The colours of a look, made from the wallpaper's accent. The only place that has them; the stylesheet has shapes and type.
// Free of GNOME.

/** '#rrggbb', 'rgb(…)' or 'rgba(…)' → [r, g, b, a] from 0 to 1. */
export function channels(css) {
    if (css[0] === '#')
        return [1, 3, 5].map(i => parseInt(css.slice(i, i + 2), 16) / 255).concat(1);
    const [r, g, b, a = 1] = css.match(/[\d.]+/g).map(Number);
    return [r / 255, g / 255, b / 255, a];
}

const css = ([r, g, b, a]) => `rgba(${[r, g, b].map(v => Math.round(Math.min(1, Math.max(0, v)) * 255)).join(',')},${Math.round(a * 1000) / 1000})`;
const linear = v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
const gamma = v => v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
const by = (m, v) => m.map(row => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]);

// oklab, https://bottosson.github.io/posts/oklab/
const lab = rgb => by([[0.2104542553, 0.7936177850, -0.0040720468], [1.9779984951, -2.4285922050, 0.4505937099],
    [0.0259040371, 0.7827717662, -0.8086757660]], by([[0.4122214708, 0.5363325363, 0.0514459929],
    [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]], rgb.map(linear)).map(Math.cbrt));
const rgb = v => by([[4.0767416621, -3.3077115913, 0.2309699292], [-1.2684380046, 2.6097574011, -0.3413193965],
    [-0.0041960863, -0.7034186147, 1.7076147010]], by([[1, 0.3963377774, 0.2158037573], [1, -0.1055613458, -0.0638541728],
    [1, -0.0894841775, -1.2914855480]], v).map(x => x ** 3)).map(x => gamma(Math.max(0, x)));

/** `share` (0 to 1) of `a` in `b`, as CSS's color-mix(in oklab, …) does it: what is more see-through counts for less. */
export function mix(a, b, share) {
    const [x, y] = [channels(a), channels(b)], [p, q] = [x[3] * share, y[3] * (1 - share)], alpha = p + q;
    if (!alpha)
        return css([0, 0, 0, 0]);
    const [u, v] = [lab(x.slice(0, 3)), lab(y.slice(0, 3))];
    return css([...rgb(u.map((c, i) => (c * p + v[i] * q) / alpha)), alpha]);
}

const luminance = color => by([[0.2126, 0.7152, 0.0722]], channels(color).slice(0, 3).map(linear))[0];

/** How well one is read on the other, 1 to 21 (WCAG); both without transparency. */
export function contrast(a, b) {
    const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
    return (high + 0.05) / (low + 0.05);
}

// body, raised and edge as [share of the accent, colour]
const DARK = {
    stealth: {body: [0.05, '#0b0c0f'], up: [0.09, '#16181c'], edge: [0.09, 'rgba(255,255,255,0.06)'], shadow: 'rgba(0,0,0,0.28)',
        hi: '#e6e7ea', mid: '#9b9fa9', low: '#777c87'},
    smoke: {body: [0.07, 'rgba(12,13,16,0.66)'], up: [0, 'rgba(255,255,255,0.1)'], edge: [0, 'rgba(255,255,255,0.075)'], shadow: null,
        hi: '#e6e7ea', mid: '#b8bcc6', low: '#969ca8'},
    terminal: {body: [0.03, 'rgba(9,10,12,0.93)'], up: [0, '#30343c'], edge: [0.3, '#2a2d34'], shadow: null,
        hi: '#e6e7ea', mid: '#9b9fa9', low: '#777c87'},
};
// what lies deeper, wood, lines on the wallpaper itself, and what is late or wrong
const DARK_MORE = {deep: '#060708', wood: '#2a2d34', rim: 'rgba(255,255,255,0.42)', thin: 'rgba(255,255,255,0.2)', bad: '#ff8b8e', warn: '#ffb35c'};
const LIGHT_MORE = {deep: '#cfd2d9', wood: '#b9bec8', rim: 'rgba(0,0,0,0.5)', thin: 'rgba(0,0,0,0.25)', bad: '#b9323a', warn: '#96590a'};
const LIGHT = {
    stealth: {body: [0.04, '#f7f8fa'], up: [0.1, '#e4e6eb'], edge: [0.12, 'rgba(0,0,0,0.07)'], shadow: 'rgba(0,0,0,0.13)',
        hi: '#17191d', mid: '#565b66', low: '#6d727d'},
    smoke: {body: [0.06, 'rgba(251,252,254,0.9)'], up: [0, 'rgba(0,0,0,0.09)'], edge: [0, 'rgba(255,255,255,0.4)'], shadow: null,
        hi: '#17191d', mid: '#484d57', low: '#5d626d'},
    terminal: {body: [0.03, 'rgba(249,249,247,0.95)'], up: [0, '#d5d7dc'], edge: [0.35, '#c3c6cd'], shadow: null,
        hi: '#17191d', mid: '#565b66', low: '#6d727d'},
};

const solid = (color, alpha = 1) => css([...channels(color).slice(0, 3), alpha]);

/** `color` as it looks on `ground`. */
export function over(color, ground) {
    const [front, back] = [channels(color), channels(ground)], a = front[3];
    return css([0, 1, 2].map(i => front[i] * a + back[i] * (1 - a)).concat(1));
}

/** The body of a look one sees through, only as dense as words on it need over `ground`. */
export function dense({body, mid}, ground, most = 0.86) {
    let alpha = channels(body)[3];
    while (alpha < most && contrast(mid, over(solid(body, alpha), ground)) < 4.5)
        alpha = Math.min(most, alpha + 0.02);
    return solid(body, alpha);
}

/** The accent as it can be read on `body`: only as much darker or lighter as it has to be, and as colourful as it was. */
function legible(accent, body, light) {
    const [l, a, b] = lab(channels(accent).slice(0, 3));
    let color = accent;
    for (let to = l; contrast(color, body) < 3 && to > 0.2 && to < 0.98;) {
        to += light ? -0.02 : 0.02;
        color = css([...rgb([to, a, b]), 1]);
    }
    return color;
}

/** {accent, onAccent, body, up, edge, shadow, hi, mid, low} for the look `skin`; null for Original, which has its own ways. */
export function tokens(skin, accent, light = false) {
    const from = (light ? LIGHT : DARK)[skin];
    if (!from)
        return null;
    const body = mix(accent, from.body[1], from.body[0]), a = legible(accent, solid(body), light);
    // `shut`: the body where nothing can be seen through it
    return Object.freeze({...from, ...light ? LIGHT_MORE : DARK_MORE,
        glass: mix(accent, light ? 'rgba(248,249,252,0.74)' : 'rgba(16,17,21,0.62)', 0.16), body, shut: solid(body, Math.max(0.92, channels(body)[3])), solid: solid(body), accent: a, onAccent: contrast('#101114', a) >= contrast('#ffffff', a) ? '#101114' : '#ffffff',
        up: mix(accent, from.up[1], from.up[0]), edge: mix(accent, from.edge[1], from.edge[0])});
}
