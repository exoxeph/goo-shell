// SPDX-License-Identifier: GPL-3.0-or-later
// A widget set per wallpaper. The live settings (widget-state, positions, wifi-enabled, updates-enabled) are always
// "the set on screen", and `owner` says whose it is: a wallpaper's path, EVERYWHERE, or '' before the first time.
// A set is only written when its owner is left, so one wallpaper can never overwrite another's.
export const EVERYWHERE = '*';

/**
 * What has to happen so that the set on screen belongs to `target`, or null when nothing does.
 * {sets, owner, load}: the sets and owner to store, and the set to put on screen (null: keep what is there).
 */
export function switchSet({owner, target, sets, live, everywhere}) {
    const wanted = everywhere ? EVERYWHERE : target;
    if (!wanted || wanted === owner)
        return null;
    // first run: the wallpaper on screen takes what is on screen
    if (!owner)
        return {sets, owner: wanted, load: null};
    // the shared set belongs to no wallpaper: leaving it must not write over one that has its own
    const kept = owner === EVERYWHERE ? sets : {...sets, [owner]: copy(live)};
    const found = wanted !== EVERYWHERE && Object.hasOwn(kept, wanted) ? kept[wanted] : null;
    return {sets: kept, owner: wanted, load: valid(found) ? copy(found) : null};
}

const copy = value => JSON.parse(JSON.stringify(value));
const valid = set => !!set && Array.isArray(set.items) && !!set.positions && typeof set.positions === 'object';

/** Ids whose card can stay as it is when `from` is replaced by `to`: same widget, same settings, same place. */
export function unchanged(from, to) {
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const before = new Map(from.items.map(item => [item.id, item]));
    return new Set(to.items.filter(item => before.has(item.id) && same(before.get(item.id), item) &&
        same(from.positions[item.id], to.positions[item.id])).map(item => item.id));
}
