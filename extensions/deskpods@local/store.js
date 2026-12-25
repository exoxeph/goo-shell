// Only references go in the document. An empty strip is distinct from first run.
export const filters = ['All', 'Images', 'Documents', 'Audio', 'Video'];
// File locations exposed by GIO, including mounted network shares and phones.
// Do not accept application IDs or generic URL handlers from file drops.
export const isFile = uri => typeof uri === 'string' && !/[\r\n\0]/.test(uri) &&
    /^(?:file:\/\/\/|(?:smb|sftp|dav|davs|ftp|ftps|nfs|mtp|afc|google-drive):\/\/[^/]+)/i.test(uri);
export const isApp = uri => typeof uri === 'string' && /^app:[A-Za-z0-9_.-]+\.desktop$/.test(uri);

export function pod(id, kind, name, uri) {
    const base = {id, kind, name: name.trim()};
    if (kind === 'folder')
        return {...base, uri, sort: 'newest', filter: 'All'};
    return kind === 'collection' ? {...base, items: []} : base;
}

export function defaults(desktop, downloads) {
    return [pod('desktop', 'folder', 'Desktop', desktop),
        pod('downloads', 'folder', 'Downloads', downloads), pod('recent', 'recent', 'Recent')];
}

export function decode(text) {
    const {version, pods} = JSON.parse(text);
    const ids = new Set(['+']);
    if (version !== 1 || !Array.isArray(pods))
        throw Error('Unknown pods format');
    for (const p of pods) {
        if (typeof p.id !== 'string' || !p.id || ids.has(p.id) ||
            typeof p.name !== 'string' || (!p.name.trim() && p.kind !== 'collection') ||
            !(p.kind === 'recent' ||
              (p.kind === 'folder' && isFile(p.uri) && filters.includes(p.filter) &&
               ['name', 'newest'].includes(p.sort)) ||
              (p.kind === 'collection' && Array.isArray(p.items) &&
               p.items.every(x => isFile(x) || isApp(x)))))
            throw Error('Invalid pod');
        ids.add(p.id);
    }
    return pods;
}

// seen: desktop files already sorted into pods. review: you have not been asked yet.
export function extras(text) {
    const {seen, review} = JSON.parse(text);
    return {...(Array.isArray(seen) && {seen}), ...(review === true && {review})};
}

export function encode(pods, extra = {}) {
    const text = JSON.stringify({version: 1, pods, ...extra}, null, 2) + '\n';
    decode(text);
    return text;
}

// A long file name loses its middle, never its ending: start on one line, ending on the next.
export function shorten(name, max = 24) {
    const all = [...name];
    if (all.length <= max) return name;
    const tail = Math.min(10, max - 2);
    return all.slice(0, max - 1 - tail).join('').trimEnd() + '…\n' + all.slice(-tail).join('');
}

export function move(pods, from, to) {
    const result = pods.slice();
    if (from >= 0 && from < pods.length)
        result.splice(Math.max(0, to), 0, ...result.splice(from, 1));
    return result;
}

export function add(p, uris) {
    if (p.kind !== 'collection')
        throw Error('Only collections accept references');
    return {...p, items: [...new Set([...p.items, ...uris])]};
}

export function remove(p, uri) {
    return {...p, items: p.items.filter(x => x !== uri)};
}

// The part of a file name before its ending (what a rename selects), in characters.
export function stem(name, directory) {
    const end = directory ? -1 : name.search(/(\.tar)?\.[^.\s]+$/);
    return [...end > 0 ? name.slice(0, end) : name].length;
}

// Why a typed file name cannot be used, or null.
export function badName(name) {
    if (!name.trim()) return 'Type a name first.';
    if (/[/\0\r\n]/.test(name)) return 'A name cannot contain a slash or a line break.';
    if (name.startsWith('.')) return 'A name starting with a dot would hide it.';
    if (new TextEncoder().encode(name).length > 255) return 'That name is too long.';
    return null;
}

// A file or folder got another name: everything pointing at it, or into it, follows.
export function renamed(pods, seen, from, to) {
    const follow = uri => uri === from ? to :
        uri.startsWith(from + '/') ? to + uri.slice(from.length) : uri;
    return {seen: seen?.map(follow), pods: pods.map(p => {
        if (p.kind === 'folder')
            return follow(p.uri) === p.uri ? p : {...p, uri: follow(p.uri)};
        if (p.kind !== 'collection' || p.items.every(u => follow(u) === u)) return p;
        return {...p, items: [...new Set(p.items.map(follow))]};
    })};
}

// Take a trashed file out of every collection; `spots` remembers where it was for Undo.
export function takeOut(pods, uri) {
    const spots = pods.filter(p => p.kind === 'collection' && p.items.includes(uri))
        .map(p => ({id: p.id, at: p.items.indexOf(uri)}));
    return {spots, pods: pods.map(p => spots.some(s => s.id === p.id) ? remove(p, uri) : p)};
}

export function putBack(pods, spots, uri) {
    return pods.map(p => {
        const spot = spots.find(s => s.id === p.id);
        return spot && p.kind === 'collection' && !p.items.includes(uri)
            ? {...p, items: p.items.toSpliced(spot.at, 0, uri)} : p;
    });
}

// No dispatch of arbitrary URI schemes or interpreting dropped desktop files
// as application IDs. Only explicit installed-app selections get that role.
export function handler(uri, type, executable) {
    if (isApp(uri)) return 'installed';
    if (!isFile(uri)) return null;
    if (type === 'inode/directory') return type;
    if (executable || /desktop|script|executable|shell|python|perl|ruby|batch|java-archive/i.test(type) ||
        /\.(desktop|sh|bash|fish|zsh|py|pl|rb|js|mjs|lua|php|command|run)$/i.test(uri))
        return 'text/plain';
    return type || null;
}
