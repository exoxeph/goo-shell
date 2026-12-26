// SPDX-License-Identifier: GPL-3.0-or-later
// Where the cat sits: numbers only. All in screen pixels.

/** The free room of at least `need` it can use between `from` and `to`, where `taken` is a list of [left, right]: beside the last group if
 *  that is wide enough to matter, else the widest. */
export function gapOf(taken, from, to, need = 0) {
    const gaps = [];
    let at = from;
    for (const [a, b] of [...taken].sort((m, n) => m[0] - n[0])) {
        if (a > at)
            gaps.push([at, a]);
        at = Math.max(at, b);
    }
    if (!taken.length)
        return [from, to];
    const wide = ([a, b]) => b - a;
    const widest = gaps.reduce((best, gap) => !best || wide(gap) > wide(best) ? gap : best, null);
    const last = gaps.findLast(gap => gap[1] < to && wide(gap) >= need) ?? null;
    return last && wide(last) >= wide(widest) * 0.25 ? last : widest;
}

/** The middle of the cat, or null without room. `current`: where it is now, kept for as long as it fits there. */
export function place(gap, width, margin, current) {
    if (!gap)
        return null;
    const [a, b] = gap, room = b - a - 2 * margin, half = width / 2;
    if (room < width * (current === null ? 1.35 : 1))
        return null;
    // things in the bar grow and shrink a little all the time: numbers, and the dot beside GNOME's clock at every notification
    if (current !== null && current - half >= a + margin * 0.1 && current + half <= b - margin * 0.1)
        return current;
    return b - margin - half;
}
