export const clamp = (x, lo, hi) => Math.max(lo, Math.min(x, hi));
export const pitch = 96;
export const panelHeight = 286;

export function capacity(height, count, expanded = false) {
    // Reserve both stacks even at the ends so scrolling never changes page size.
    const room = height - 68 - (expanded ? panelHeight - 84 : 0);
    const plain = Math.floor(room / pitch);
    const slots = count > plain ? Math.floor((room - 2 * 80) / pitch) : plain;
    return Math.min(count, Math.max(1, slots));
}

export function reveal(first, slots, count, index) {
    return clamp(clamp(first, index - slots + 1, index), 0, count - slots);
}

function page(height, count, first, open) {
    const slots = capacity(height, count, open >= 0);
    const extra = open >= 0 ? panelHeight - 84 : 0;
    const free = height - slots * pitch - extra - 48;
    const reserve = count > slots ? clamp((free - 12) / 2, 0, 80) : 0;
    let y = Math.min(108, (free - reserve * 2) / 2 + reserve);
    const rows = [];
    function stack(start, end, top) {
        const n = end - start;
        const visible = Math.min(n, 6);
        const more = n - visible;
        const dy = Math.min(10, reserve / (visible + (more ? 2 : 0) || 1));
        for (let k = 0; k < visible; k++) {
            const i = top ? end - 1 - k : start + k;
            rows.push({i, y: y + (top ? -1 : 1) * (k + .5) * dy,
                h: dy * .78, w: 35 - k * 3, ridge: top ? -1 : 1});
        }
        if (more)
            rows.push({i: top ? end - 7 : start + 6, y: y + (top ? -1 : 1) * (visible + 1) * dy,
                h: dy * 1.85, w: 34, more, ridge: top ? -1 : 1});
    }
    stack(0, first, true);
    for (let i = first; i < first + slots; i++) {
        const h = i === open ? panelHeight : 84;
        rows.push({i, y: y + h / 2 + 6, h, w: 58});
        y += h + 12;
    }
    stack(first + slots, count, false);
    y += Math.min(reserve, Math.min(8, count - first - slots + 1) * 10) * Number(count > first + slots);
    rows.push({i: count, y: y + 24, h: 42, w: 38});
    return rows.sort((a, b) => a.y - b.y);
}

// Fractional positions interpolate even the transitions between leaf and ridge.
export function layout(height, count, offset, open = -1) {
    const slots = capacity(height, count, open >= 0);
    const pos = clamp(offset, 0, count - slots);
    const first = Math.floor(pos);
    const a = page(height, count, first, open);
    const t = pos - first;
    if (!t) return a;
    const b = page(height, count, first + 1, open);
    const left = new Map(a.map(r => [r.i, r]));
    const right = new Map(b.map(r => [r.i, r]));
    return [...new Set([...left.keys(), ...right.keys()])].map(i => {
        const l = left.get(i) ?? {...right.get(i), w: 3, h: 0};
        const r = right.get(i) ?? {...l, w: 3, h: 0};
        const row = {...(t < .5 ? l : r)};
        for (const key of ['y', 'h', 'w'])
            row[key] = l[key] + (r[key] - l[key]) * t;
        return row;
    }).sort((x, y) => x.y - y.y);
}
