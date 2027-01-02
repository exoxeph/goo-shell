// SPDX-License-Identifier: GPL-3.0-or-later
// What Lite's goo is painted with in each look of the wallpaper. Free of GNOME.

const NOTHING = [0, 0, 0, 0];

/** '#rrggbb' or 'rgba(…)' → [r, g, b, a] from 0 to 1, multiplied by a as the graphics card wants it. */
export function ready(css) {
    const [r, g, b, a = 1] = css[0] === '#' ? [1, 3, 5].map(i => parseInt(css.slice(i, i + 2), 16)) : css.match(/[\d.]+/g).map(Number);
    return [r, g, b].map(v => v / 255 * a).concat(a);
}

/** The shader's numbers for {colors}: `ink` the body, `line` its edge, `turned` whether the light theme turns them over (a look's colours
 * are made for the theme already). `body`: which of its colours; `solid` for goo that hides an app. Without `colors`: Original, wet black. */
export function paint(dress, light, body = 'shut') {
    const colors = dress?.colors;
    if (!colors)
        return {ink: [0, 0, 0, 1], line: [0.08, 0.08, 0.08, 1], turned: light ? 1 : 0};
    return {ink: ready(colors[body]), line: colors.edge ? ready(colors.edge) : NOTHING, turned: 0};
}

/** GLSL for a body that covers `fill` of the pixel, with its edge on `rim` of it. Needs the uniforms `ink` and `line`. */
export const painted = (fill, rim) => `(ink * ${fill} + (line - ink * line.a) * ${rim})`;
