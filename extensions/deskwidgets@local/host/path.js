// SPDX-License-Identifier: GPL-3.0-or-later
// Draws what an SVG path says (M L H V C Q A Z, places from the corner) with Cairo. Arcs are of circles. Free of GNOME.
const TAKES = {M: 2, L: 2, H: 1, V: 1, C: 6, Q: 4, A: 7, Z: 0};

/** Lays the path `d` in `cr`; filling or stroking it is up to the caller. */
export function trace(cr, d) {
    let x = 0, y = 0, start = [0, 0];
    const line = (to, up) => {
        [x, y] = [to, up];
        cr.lineTo(x, y);
    };
    const draw = {
        M(...at) {
            [x, y] = start = at;
            cr.moveTo(x, y);
        },
        L: line,
        H: to => line(to, y),
        V: to => line(x, to),
        C(a, b, c, e, ...to) {
            [x, y] = to;
            cr.curveTo(a, b, c, e, x, y);
        },
        Q(a, b, ...to) {
            // the same curve with two handles
            const near = (from, handle) => from + (handle - from) * 2 / 3;
            cr.curveTo(near(x, a), near(y, b), near(to[0], a), near(to[1], b), ...to);
            [x, y] = to;
        },
        A(radius, _, _tilt, large, sweep, ...to) {
            const [dx, dy] = [to[0] - x, to[1] - y], far = Math.hypot(dx, dy), r = Math.max(radius, far / 2);
            const off = Math.sqrt(Math.max(0, r * r - far * far / 4)) * (!!large === !!sweep ? -1 : 1);
            const cx = (x + to[0]) / 2 - dy / far * off, cy = (y + to[1]) / 2 + dx / far * off;
            cr[sweep ? 'arc' : 'arcNegative'](cx, cy, r, Math.atan2(y - cy, x - cx), Math.atan2(to[1] - cy, to[0] - cx));
            [x, y] = to;
        },
        Z() {
            cr.closePath();
            [x, y] = start;
        },
    };
    cr.newPath();
    for (const [, letter, rest] of d.matchAll(/([A-Z])([^A-Z]*)/g)) {
        const numbers = (rest.match(/-?\d*\.?\d+/g) ?? []).map(Number), take = TAKES[letter];
        if (take === undefined || (take ? numbers.length % take || !numbers.length : numbers.length))
            throw Error(`path: ${letter}${rest}`);
        for (let i = 0; i < Math.max(1, numbers.length); i += take || 1)
            draw[letter](...numbers.slice(i, i + take));
    }
}
