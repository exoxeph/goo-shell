// Each edge runs downwards. The same cubics are flattened for the Wayland
// input region. Coordinates and scan lines are in logical surface pixels.
export function seed(id) {
    let hash = 17;
    for (const ch of id)
        hash = (Math.imul(hash, 31) + ch.codePointAt(0)) >>> 0;
    return hash % 7 - 3;
}

/** How far a resting pod's head hangs below its middle. */
export const sag = id => seed(id + 'sag') * 2.5;

export function outline({y, w, h, id, mouth, ridge, naming}) {
    const top = y - h / 2, bottom = y + h / 2;
    const d = seed(id);
    const flesh = points => ({edge: points, paths: [[[0, points[0][1]], ...points, [0, points.at(-1).at(-1)]]]});
    // Folded pods: soft folds of the same skin, heaped like slack flesh. Round
    // tips, shallow valleys, no two the same length.
    if (ridge) {
        const tip = w + d * 1.4;
        return flesh([[3, y - h * 1.3],
            [3, y - h * .5, tip * .45, y - h * .8, tip * .75, y - h * .55],
            [tip + 2, y - h * .3, tip + 2, y + h * .45, tip * .75, y + h * .6],
            [tip * .5, y + h * .72, 11, y + h * .35, 11, y + h * .7],
            [10, y + h * .95, 3, y + h, 3, y + h * 1.3]]);
    }
    // A resting pod: a pinched neck, then a heavy head that hangs a little, never two alike.
    if ((w <= 140 || naming) && mouth == null && h >= 60) {
        const hang = y + sag(id), reach = w + d * 1.6;
        return flesh([[3, top - 20 - d * 2],
            [3, top + 2, reach * .22, top + 11 + d, reach * .46, top + 8 + d],
            [reach * .74, top + 2 + d, reach + 1, top + h * .2, reach, hang],
            [reach - 1, hang + h * .3, reach * .72, bottom + 4 - d, reach * .42, bottom - 7],
            [reach * .2, bottom - 14 + d, 3, bottom - 6, 3, bottom + 17 + d * 2]]);
    }
    const r = Math.min(h * .37, w * .46, mouth == null ? 27 : 14);
    const a = Math.min(24 + d, h * .4), b = Math.min(18 - d, h * .4);
    const root = Math.max(3, Math.min(w - r, 23 + d));
    const start = [3, top - a];
    const upper = [
        [3, top - a * .23, root * .51, top, root, top],
        [w - r, top],
        [w - r * .23, top, w, top + r * .32, w, top + r],
    ];
    const lower = [
        [w, bottom - r * .28, w - r * .39, bottom, w - r, bottom],
        [root, bottom],
        [root * .45, bottom, 3, bottom + b * .24, 3, bottom + b],
    ];
    // the open panel's lip is swollen, not ruled
    let middle = w > 140 && mouth == null ? [[w + 9 + d, y - h * .12, w + 3, y + h * .2, w, bottom - r]] : [[w, bottom - r]], rim;
    if (mouth != null && !ridge && h >= 76) {
        const radius = Math.min(12, h / 2 - r);
        const m = Math.max(top + r + radius, Math.min(mouth, bottom - r - radius));
        const lip = [[w, m - radius],
            [w + 5, m - radius * .5, w - 9, m - 8, w - 9, m],
            [w - 9, m + 8, w + 5, m + radius * .5, w, m + radius]];
        middle = [...lip, ...middle];
        rim = [...lip, [w - 2, m + radius],
            [w + 1, m + radius * .5, w - 11, m + 8, w - 11, m],
            [w - 11, m - 8, w + 1, m - radius * .5, w - 2, m - radius]];
    }
    const edge = [start, ...upper, ...middle, ...lower];
    const fill = points => [[0, points[0][1]], ...points, [0, points.at(-1).at(-1)]];
    if (w > 140 && !rim) {
        return {edge, paths: [fill([start, ...upper, ...middle, ...lower])]};
    }
    return {edge, paths: [fill(edge)], rim};
}

// Skin stretched between neighbours: thick when they are close, thinning as they part.
export function web(previous, next) {
    const top = previous.y + previous.h / 2 - 14;
    const end = next.y - next.h / 2 + 14;
    const gap = end - top;
    if (gap <= 0 || gap > 110 || previous.ridge || next.ridge) return null;
    const x = Math.min(previous.w * .4, next.w * .4, 30);
    const neck = Math.max(4, x - (gap - 20) * .5);
    const edge = [[x, top], [neck, top + gap * .3, neck, end - gap * .3, x, end]];
    return {edge, paths: [[[0, top], ...edge, [0, end]]]};
}

function trace(widths, edge) {
    let [x, y] = edge[0];
    function line(u, v) {
        for (let j = Math.max(0, Math.ceil(y - .5)); j < widths.length && j + .5 < v; j++) {
            const w = Math.round(x + (u - x) * (j + .5 - y) / (v - y));
            widths[j] = Math.max(widths[j], w);
        }
        x = u;
        y = v;
    }
    for (const p of edge.slice(1)) {
        if (p.length === 2) {
            line(...p);
            continue;
        }
        const x0 = x, y0 = y;
        for (let i = 1; i <= 16; i++) {
            const t = i / 16, s = 1 - t;
            const point = (a, b, c, d) => s ** 3 * a + 3 * s * t * (s * b + t * c) + t ** 3 * d;
            line(point(x0, p[0], p[2], p[4]), point(y0, p[1], p[3], p[5]));
        }
    }
}

export function region(height, shapes) {
    const widths = new Uint16Array(height).fill(3);
    for (const shape of shapes)
        trace(widths, shape.edge);
    const runs = [];
    for (let y = 0; y < height;) {
        const start = y++;
        while (widths[y] === widths[start]) y++;
        runs.push({x: 0, y: start, width: widths[start], height: y - start});
    }
    return runs;
}

// A trailing thread from the spine to the moving lip. The return curve
// thickens at each attachment. Trace both sides separately for click-through.
export function thread(x, start, end, thickness = 3) {
    const mid = (start + end) / 2;
    const path = [[2, start], [9, mid, x * .76, mid, x, end],
        [x, end + thickness * 2], [x * .76, mid, 9, mid + thickness, 2, start + thickness * 3]];
    return path;
}

export function threadRegion(path) {
    const lines = [];
    const points = [];
    let [x, y] = path[0];
    for (const p of path.slice(1)) {
        if (p.length === 6) {
            for (let i = 0; i < 32; i++) {
                const t = i / 32, s = 1 - t;
                const f = (a, b, c, d) => s ** 3 * a + 3 * s * t * (s * b + t * c) + t ** 3 * d;
                points.push([f(x, p[0], p[2], p[4]), f(y, p[1], p[3], p[5])]);
            }
        }
        [x, y] = p.slice(-2);
        points.push([x, y]);
    }
    const ys = points.map(p => p[1]);
    for (let j = Math.floor(Math.min(...ys)); j < Math.max(...ys); j++) {
        const cuts = [];
        let [u, v] = points.at(-1);
        for (const [a, b] of points) {
            if ((v > j + .5) !== (b > j + .5))
                cuts.push(Math.round(u + (a - u) * (j + .5 - v) / (b - v)));
            u = a;
            v = b;
        }
        cuts.sort((a, b) => a - b);
        for (let k = 1; k < cuts.length; k += 2)
            lines.push({x: cuts[k - 1], y: j, width: cuts[k] - cuts[k - 1], height: 1});
    }
    return lines;
}
