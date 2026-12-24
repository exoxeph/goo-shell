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
