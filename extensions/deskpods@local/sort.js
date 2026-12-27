// Sorting what is already on the desktop into pods. Nothing is read or moved:
// only names, and whether something is a folder.
import {pod} from './store.js';

export const kinds = ['apps', 'folders', 'pictures', 'documents', 'other'];

export function kindOf(name, directory) {
    if (directory) return 'folders';
    if (/\.desktop$/i.test(name)) return 'apps';
    if (/\.(png|jpe?g|gif|webp|bmp|svg|heic|avif|tiff?|mp4|mkv|webm|mov|avi)$/i.test(name)) return 'pictures';
    if (/\.(pdf|txt|md|rtf|csv|od[tsp]|docx?|xlsx?|pptx?|epub)$/i.test(name)) return 'documents';
    return 'other';
}

/**
 * entries: what is on the desktop now ([{uri, name, directory}]); seen: what was
 * sorted before. Only new things are placed, so whatever you moved or took out
 * of a pod stays that way. Returns {pods, seen, changed}.
 */
export function sortDesktop(pods, seen, entries, desktop) {
    // directly on the desktop; what is deeper in a folder is not listed here
    const top = desktop.replace(/\/?$/, '/');
    const inside = uri => uri.startsWith(top) && !uri.slice(top.length).includes('/');
    const here = new Set(entries.map(e => e.uri));
    const known = new Set(seen);
    let changed = false;
    // gone from the desktop: gone from the pods too
    const result = pods.map(p => {
        if (p.kind !== 'collection') return p;
        const items = p.items.filter(u => !inside(u) || here.has(u));
        if (items.length === p.items.length) return p;
        changed = true;
        return {...p, items};
    });
    const fresh = entries.filter(e => !known.has(e.uri));
    for (const kind of kinds) {
        const uris = fresh.filter(e => kindOf(e.name, e.directory) === kind).map(e => e.uri);
        if (!uris.length) continue;
        changed = true;
        const i = result.findIndex(p => p.kind === 'collection' && p.takes === kind);
        if (i >= 0) {
            result[i] = {...result[i], items: [...new Set([...result[i].items, ...uris])]};
            continue;
        }
        // unnamed on purpose: the name is yours to give
        const made = {...pod('desktop-' + kind, 'collection', ''), takes: kind, items: uris};
        const after = result.findLastIndex(p => p.takes);
        result.splice(after + 1, 0, made);
    }
    return {pods: result, seen: [...here], changed: changed || seen.length !== here.size};
}
