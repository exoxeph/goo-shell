// Pure helpers for the Updates card: no gi:// imports, so they can be unit-tested with plain `gjs -m`.
//
// A check result looks like:
//   {system: [item] | null, snap: [item] | null, flatpak: [item] | null,
//    errors: {system?: text, snap?: text, flatpak?: text}, checkedAt: ms since epoch, via: 'packagekit' | 'apt'}
// where an item is {name, version, arch?, source?, security?: bool, summary?: text}
// and null means that source could not be read.

export const KINDS = ['system', 'snap', 'flatpak'];
export const KIND_LABELS = {system: 'System', snap: 'Snap', flatpak: 'Flatpak'};
export const CHECK_EVERY_MS = 6 * 3600 * 1000;
export const RETRY_FAILED_MS = 30 * 60 * 1000;

// Source-package families that belong together on one row, with plain names.
// Checked in order; `test` runs on the source package name (or the binary name when the source is unknown).
const FAMILIES = [
    {key: 'linux', label: 'Linux kernel', test: s => /^linux(-|$)/.test(s)},
    {key: 'gstreamer', label: 'GStreamer plugins', test: s => /^gst(reamer)?[0-9.]*(-|$)/.test(s)},
    {key: 'qt5', label: 'Qt 5', test: s => /^qt[a-z0-9]*-opensource-src$|^qt5-/.test(s)},
    {key: 'qt6', label: 'Qt 6', test: s => /^qt6-/.test(s)},
    {key: 'libva', label: 'Video acceleration (VA-API)', test: s => /^libva(-|$)|^intel-media-driver|^mesa-va/.test(s)},
    {key: 'mesa', label: 'Mesa graphics', test: s => /^mesa(-|$)/.test(s)},
    {key: 'nvidia', label: 'NVIDIA driver', test: s => /^nvidia-/.test(s)},
    {key: 'libreoffice', label: 'LibreOffice', test: s => /^libreoffice/.test(s)},
    {key: 'firmware', label: 'Firmware', test: s => /^linux-firmware|^fwupd/.test(s)},
    {key: 'systemd', label: 'systemd', test: s => s === 'systemd'},
    {key: 'glibc', label: 'GNU C library', test: s => s === 'glibc'},
    {key: 'openssl', label: 'OpenSSL', test: s => s === 'openssl'},
    {key: 'gnome-shell', label: 'GNOME Shell', test: s => s === 'gnome-shell' || s === 'mutter'},
    {key: 'zorin', label: 'Zorin OS', test: s => /^zorin-/.test(s)},
];

// One-package names that read better than the raw package name.
const NAMES = {
    '7zip': '7-Zip',
    'brave-browser': 'Brave browser',
    'google-chrome-stable': 'Google Chrome',
    'code': 'Visual Studio Code',
    'firefox': 'Firefox',
    'thunderbird': 'Thunderbird',
    'chromium': 'Chromium',
    'flatpak': 'Flatpak',
    'snapd': 'Snap daemon',
    'core22': 'Snap core 22',
    'core24': 'Snap core 24',
    'python-filelock': 'Python filelock',
    'pydrive2': 'PyDrive2',
};

export function familyOf(item) {
    const source = String(item.source || item.name || '').replace(/:.*$/, '');
    for (const f of FAMILIES) {
        if (f.test(source))
            return {key: f.key, label: f.label};
    }
    return {key: source, label: NAMES[source] ?? source};
}

// Groups every pending update into rows. System packages group by family; each snap and
// flatpak is its own row. `count` is distinct package names (amd64 + i386 of one package = 1).
export function groupRows(result) {
    const rows = new Map();
    for (const kind of KINDS) {
        for (const item of result?.[kind] ?? []) {
            let key, label;
            if (kind === 'system') {
                ({key, label} = familyOf(item));
            } else {
                key = item.name;
                label = kind === 'flatpak' ? item.summary || item.name : NAMES[item.name] ?? item.name;
            }
            const id = `${kind}:${key}`;
            let row = rows.get(id);
            if (!row) {
                row = {id, kind, label, names: new Set(), entries: 0, security: false};
                rows.set(id, row);
            }
            row.names.add(item.name);
            row.entries++;
            row.security ||= !!item.security;
        }
    }
    return [...rows.values()].map(({names, ...row}) => ({...row, count: names.size}));
}

// Security first, then bigger groups, then by name.
export function rankRows(rows) {
    return [...rows].sort((a, b) => (b.security - a.security) || (b.count - a.count) ||
        (b.entries - a.entries) || a.label.localeCompare(b.label));
}

export function relativeTime(then, now, verb = 'Checked') {
    if (!Number.isFinite(then))
        return 'Not checked yet';
    const mins = Math.max(0, Math.floor((now - then) / 60000));
    if (mins < 1)
        return `${verb} just now`;
    if (mins < 60)
        return `${verb} ${mins} minute${mins === 1 ? '' : 's'} ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24)
        return `${verb} ${hours} hour${hours === 1 ? '' : 's'} ago`;
    const days = Math.floor(hours / 24);
    return days === 1 ? `${verb} yesterday` : `${verb} ${days} days ago`;
}

// Everything the card shows, from one result. `checking` is true while a check runs.
export function summarize(result, now, {checking = false, limit = 4} = {}) {
    const counts = {};
    const failed = [];
    for (const kind of KINDS) {
        const list = result?.[kind];
        counts[kind] = Array.isArray(list) ? list.length : null;
        if (result && !Array.isArray(list))
            failed.push(kind);
    }
    const total = KINDS.reduce((sum, k) => sum + (counts[k] ?? 0), 0);
    const allFailed = !!result && failed.length === KINDS.length;
    const security = (result?.system ?? []).filter(i => i.security).length;

    let pill;
    if (!result)
        pill = {text: checking ? 'Checking…' : 'Not checked', style: 'dw-up-neutral'};
    else if (allFailed)
        pill = {text: "Can't check", style: 'dw-down'};
    else if (total > 0)
        pill = {text: `${total} waiting`, style: security ? 'dw-security' : 'dw-slow'};
    else if (failed.includes('system'))
        pill = {text: 'Partly checked', style: 'dw-up-neutral'};
    else
        pill = {text: 'All up to date', style: 'dw-healthy'};

    let subtitle = checking ? 'Checking…' : relativeTime(result?.checkedAt, now, allFailed ? 'Tried' : 'Checked');
    if (!checking && result && failed.length && !allFailed)
        subtitle += ` · ${failed.map(k => KIND_LABELS[k]).join(', ')} unavailable`;

    let message = null;
    if (!result)
        message = checking ? 'Looking for updates…' : 'No check has run yet.';
    else if (allFailed)
        message = "Couldn't read any update source. It will try again soon.";
    else if (security)
        message = security === 1 ? '1 security update waiting.' : security + ' security updates waiting.';
    else if (total === 0 && failed.includes('system'))
        message = "Couldn't check system updates.";
    else if (total === 0)
        message = 'Nothing is waiting. Everything is up to date.';

    const rows = rankRows(groupRows(result)).slice(0, limit);
    return {counts, total, security, failed, allFailed, pill, subtitle, message, rows};
}

// When the next automatic check is due (ms since epoch). A check where every source failed retries sooner.
export function nextDue(result) {
    if (!Number.isFinite(result?.checkedAt))
        return 0;
    const failedAll = KINDS.every(k => !Array.isArray(result[k]));
    return result.checkedAt + (failedAll ? RETRY_FAILED_MS : CHECK_EVERY_MS);
}

// ---- parsers for the command-line sources (pure, fixture-tested) ----

// `apt list --upgradable`: "name/suite1,suite2 version arch [upgradable from: x]"
export function parseAptList(text) {
    const out = [];
    for (const line of String(text).split('\n')) {
        const m = /^([^\s/]+)\/(\S+)\s+(\S+)\s+(\S+)\s+\[upgradable from: ([^\]]+)\]/.exec(line);
        if (!m)
            continue;
        out.push({name: m[1], version: m[3], arch: m[4], from: m[5],
            security: m[2].split(',').some(s => s.includes('-security'))});
    }
    return out;
}

// `snap refresh --list`: header "Name Version Rev Size Publisher Notes" then rows; or "All snaps up to date."
export function parseSnapList(text) {
    const out = [];
    for (const line of String(text).split('\n')) {
        const cols = line.trim().split(/\s+/);
        if (cols.length < 2 || cols[0] === 'Name' || /^All snaps up to date/.test(line.trim()))
            continue;
        out.push({name: cols[0], version: cols[1]});
    }
    return out;
}

// `flatpak remote-ls --updates --columns=application,name`: tab-separated
export function parseFlatpakList(text) {
    const out = [];
    for (const line of String(text).split('\n')) {
        if (!line.trim())
            continue;
        const [app, name] = line.split('\t');
        if (!app || app === 'Application ID')
            continue;
        out.push({name: app.trim(), summary: (name ?? '').trim() || app.trim()});
    }
    return out;
}

// PackageKit Package signal: info packs the info enum (low 16 bits) and the update severity (high 16 bits).
export const PK_INFO = {LOW: 3, ENHANCEMENT: 4, NORMAL: 5, BUGFIX: 6, IMPORTANT: 7, SECURITY: 8, BLOCKED: 9,
    INSTALLING: 12, DOWNGRADING: 20, CRITICAL: 26};
const PK_UPDATE_KINDS = new Set([3, 4, 5, 6, 7, 8, 9, 26]);

export function parsePkPackage(info, packageId, summary) {
    const kind = info & 0xffff;
    const severity = (info >>> 16) & 0xffff;
    const [name, version, arch, data = ''] = String(packageId).split(';');
    // New packages pulled in by an upgrade ("+auto:") and odd states (downgrades) are not "waiting updates";
    // dropping them makes the count match `apt list --upgradable`.
    if (!PK_UPDATE_KINDS.has(kind) || data.startsWith('+auto:'))
        return null;
    return {name, version, arch, summary,
        security: kind === PK_INFO.SECURITY || severity === PK_INFO.SECURITY || /-security/.test(data)};
}

// `dpkg-query -W -f='${binary:Package}\t${source:Package}\n'` → Map(binary name without :arch → source)
export function parseDpkgSources(text) {
    const map = new Map();
    for (const line of String(text).split('\n')) {
        const [bin, src] = line.split('\t');
        if (bin && src)
            map.set(bin.replace(/:.*$/, ''), src.trim());
    }
    return map;
}
