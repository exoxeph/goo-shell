// SPDX-License-Identifier: GPL-3.0-or-later
// Strands that reach for a file and hook round it, in numbers and free of GNOME. In the looks of the wallpaper they are all there is of it.
import {clamp, held, mix} from './strand.js';

// each: how far aside where it is rooted, and at the file; how thick; how far it sags
const STRANDS = [[-15, -9, 3.4, -8], [0, 0, 5.2, 4], [14, 10, 3, 9], [6, -3, 2.2, -14]];
const LONG = 175;           // no strand is longer
const [NEAR, FAR] = [48, 170];

/** How eagerly it is reached for, from 0 to 1, that far away. */
export function wish(far) {
    const v = clamp((far - NEAR) / (FAR - NEAR));
    return 1 - v * v * (3 - 2 * v);
}

/** Strands (strand.js) from `root` to a file at `at`; `k`: how far they are out. */
export function snatch(root, at, k) {
    const [dx, dy] = [at[0] - root[0], at[1] - root[1]], long = Math.hypot(dx, dy);
    if (k < 0.02 || long < 1)
        return [];
    const [x, y] = [dx / long, dy / long], to = (from, on, aside) => [from[0] + x * on - y * aside, from[1] + y * on + x * aside];
    const out = clamp(k * 1.25), share = Math.min(out * long, LONG) / long, holds = out > 0.97 && share === out;
    return STRANDS.flatMap(([aside, there, thick, sag]) => {
        const a = to(root, -3, aside), end = to(at, -13, there), b = [mix(a[0], end[0], share), mix(a[1], end[1], share)];
        const line = held(a, b, thick, 46, sag * (1 - out * 0.5), 1.5);
        // round the file, to behind it
        return holds && aside && thick > 2.5 ? [line, [[...b, ...to(at, 17, there * 0.4)], [2.6, -0.5, Math.sign(there) * 9, 1]]] : [line];
    });
}
