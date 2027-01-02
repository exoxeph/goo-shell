// Pods anywhere on the desktop, and files that lie there by themselves, for the Venom style. No GNOME in here.
// A pod with `at` stands there, from the upper left corner of the desktop; `rolled`: only its title shows. One that is `loose`
// is a single file without a pod around it. Lite, and versions that know none of this, show all of them at the edge.
import {kindOf} from './sort.js';
import {add, isApp, pod, remove} from './store.js';

/** How much room the strip at the edge takes: what is let go there goes back into it. */
export const EDGE = 66;
export const TITLE = 40;
export const LOOSE = [98, 86];
/** The size of what a pod shows while it is being changed. */
export const FORM = [430, 286];
const [TILE, ROW, MOST, LINE] = [98, 72, 4, 30];
const NAMES = {apps: 'Apps', folders: 'Folders', pictures: 'Pictures', documents: 'Documents'};

export const isFree = p => Array.isArray(p.at);

export const columns = count => (count <= 4 ? 2 : count <= 9 ? 3 : 4);

export function sizeOf(count, lines = false) {
    if (lines)
        return [18 + TILE * 3, TITLE + 16 + LINE * Math.min(9, Math.max(1, count))];
    const wide = columns(count);
    return [18 + TILE * wide, TITLE + 16 + ROW * Math.min(MOST, Math.max(1, Math.ceil(count / wide)))];
}

/** So that all of it is on a desktop of that size, and not in the strip: `edge` wide, at the left unless `right`. */
export function clampTo(at, size, room, {edge = EDGE, right = false} = {}) {
    const [x, y] = at.map(v => (Number.isFinite(v) ? v : 0)), [from, to] = right ? [0, room[0] - edge] : [edge, room[0]];
    return [Math.max(from, Math.min(x, to - size[0])), Math.max(0, Math.min(y, room[1] - size[1]))].map(Math.round);
}

export const place = (pods, id, what) => pods.map(p => (p.id === id ? {...p, ...what} : p));

/** Back into the strip. */
export const home = (pods, id) => pods.map(p => {
    if (p.id !== id)
        return p;
    const {at, rolled, ...rest} = p;
    return rest;
});


function nameFor(uris) {
    const found = new Set(uris.map(uri => (isApp(uri) ? 'apps' : kindOf(decodeURIComponent(uri.replace(/\/$/, '')), uri.endsWith('/')))));
    return found.size === 1 && NAMES[[...found][0]] || 'New pod';
}

/** What stands above a pod that was sorted by itself and has no name yet. */
export const titleOf = p => p.name || NAMES[p.takes] || 'Unnamed pod';

/** A loose file that is gone takes nothing with it; one that got company, in Lite too, is a pod. */
export const tidy = pods => (pods.some(p => p.loose && p.items.length !== 1) ? pods.flatMap(p => {
    if (!p.loose || p.items.length === 1)
        return [p];
    const {loose, ...grown} = p;
    return p.items.length ? [{...grown, name: p.name || nameFor(p.items)}] : [];
}) : pods);

/** Files let go on the pod `to`, or (null) on the wallpaper at `at`, where `id` names what grows. Only references move: from a
 *  collection they go along, a folder keeps showing its own. Null: not there. */
export function take(pods, from, to, uris, at, id) {
    const source = pods.find(p => p.id === from), target = pods.find(p => p.id === to);
    if (from === to || to !== null && target?.kind !== 'collection')
        return null;
    if (to === null && source?.loose)
        return place(pods, from, {at});
    const left = source?.kind === 'collection' ? pods.map(p => (p === source ? uris.reduce(remove, p) : p)) : pods;
    if (to === null)
        return tidy([...left, {...pod(id, 'collection', ''), items: uris, loose: true, at}]);
    return tidy(left.map(p => (p === target ? add(p, uris) : p)));
}
