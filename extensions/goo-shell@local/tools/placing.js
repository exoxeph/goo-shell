// Where the tour's card goes beside what it talks about. Numbers only: rectangles are [left, top, right, bottom].
const GAP = 18, EDGE = 12;

/** Left and top for a card of `w` × `h` in `room`. `above` is what stands on the card's upper edge. */
export function place(target, w, h, room, above = 0) {
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const inX = x => clamp(x, room[0] + EDGE, room[2] - EDGE - w), inY = y => clamp(y, room[1] + EDGE + above, room[3] - EDGE - h);
    if (!target)
        return [(room[0] + room[2] - w) / 2, (room[1] + room[3] - h) / 2];
    const [left, top, right, bottom] = target, cx = (left + right - w) / 2, cy = (top + bottom - h) / 2;
    const spots = [[cx, bottom + GAP + above], [cx, top - GAP - h], [right + GAP, cy], [left - GAP - w, cy]];
    const over = ([x, y]) => Math.max(0, Math.min(x + w, right) - Math.max(x, left)) * Math.max(0, Math.min(y + h, bottom) - Math.max(y - above, top));
    return spots.map(([x, y]) => [inX(x), inY(y)]).reduce((a, b) => over(b) < over(a) ? b : a);
}
