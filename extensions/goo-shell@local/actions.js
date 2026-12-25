// What Goo Shell can do and which keys do it: one list for the cheat sheet, the launcher and the settings.
// No gi imports, so node can test it.

export const COMMANDS = [
    ['cheatsheet', 'Shortcut cheat sheet'],
    ['clipboard', 'Clipboard history'],
    ['search', 'Search notes, cards and projects'],
    ['new-note', 'New note'],
    ['dashboard', 'Open the dashboard'],
    ['wallpaper', 'Change wallpaper and feel'],
    ['clip-pause', 'Pause clipboard history for an hour'],
    ['clip-resume', 'Resume clipboard history'],
    ['dark', 'Switch dark mode'],
    ['lock', 'Lock the screen'],
    ['settings', 'Goo Shell settings'],
    ['tour', 'Show me round Goo Shell'],
    ['news', 'What is new in Goo Shell'],
];

const own = 'org.gnome.shell.extensions.goo-shell';
const desk = 'org.gnome.shell.extensions.deskwidgets';
const isle = 'org.gnome.shell.extensions.isle';
const wm = 'org.gnome.desktop.wm.keybindings';
const shell = 'org.gnome.shell.keybindings';
const mutter = 'org.gnome.mutter.keybindings';
const media = 'org.gnome.settings-daemon.plugins.media-keys';

// [group, title, schema, key, command the row runs]
export const SHORTCUTS = [
    ['Goo Shell', 'Shortcut cheat sheet', own, 'cheatsheet', 'cheatsheet'],
    ['Goo Shell', 'Clipboard history', own, 'clipboard', 'clipboard'],
    ['Goo Shell', 'Open the dashboard', desk, 'dashboard-toggle', 'dashboard'],
    ['Goo Shell', 'Wallpaper and feel', desk, 'looks-toggle', 'wallpaper'],
    ['Notes', 'Quick note', desk, 'capture'],
    ['Notes', 'Save the clipboard as a note', desk, 'capture-clipboard'],
    ...['music', 'notifications', 'focus', 'reminders', 'shelf', 'calendar', 'apps', 'devices', 'usage', 'system']
        .map(page => ['Island', `Island: ${page === 'shelf' ? 'clipboard and files' : page}`, isle, `shortcut-${page}`]),
    ['Island', 'Island: voice assistant', isle, 'voice-shortcut'],
    ['Windows', 'Close window', wm, 'close'],
    ['Windows', 'Maximise', wm, 'toggle-maximized'],
    ['Windows', 'Minimise', wm, 'minimize'],
    ['Windows', 'Switch apps', wm, 'switch-applications'],
    ['Windows', 'Show the desktop', wm, 'show-desktop'],
    ['Windows', 'Tile left', mutter, 'toggle-tiled-left'],
    ['Windows', 'Tile right', mutter, 'toggle-tiled-right'],
    ['Windows', 'Workspace to the left', wm, 'switch-to-workspace-left'],
    ['Windows', 'Workspace to the right', wm, 'switch-to-workspace-right'],
    ['Windows', 'Overview', shell, 'toggle-overview'],
    ['Windows', 'Notifications', shell, 'toggle-message-tray'],
    ['Screen', 'Screenshot', shell, 'show-screenshot-ui'],
    ['Screen', 'Lock the screen', media, 'screensaver'],
];

const MODS = {super: 'Super', control: 'Ctrl', ctrl: 'Ctrl', primary: 'Ctrl', alt: 'Alt', shift: 'Shift'};
const ORDER = ['Super', 'Ctrl', 'Alt', 'Shift'];
const KEYS = {slash: '/', grave: '`', space: 'Space', return: 'Enter', escape: 'Esc', print: 'Print', above_tab: '`'};

/** '<Shift><Super>n' → 'Super + Shift + N'; the same keys always give the same text. */
export function pretty(accel) {
    const mods = [...accel.matchAll(/<([^>]+)>/g)].map(m => MODS[m[1].toLowerCase()] ?? m[1]);
    const key = accel.replace(/<[^>]+>/g, '');
    const name = KEYS[key.toLowerCase()] ?? (key.length === 1 ? key.toUpperCase() : key.replace(/_/g, ' '));
    return [...ORDER.filter(m => mods.includes(m)), ...mods.filter(m => !ORDER.includes(m)), name]
        .filter(Boolean).join(' + ');
}

/** rows: [{title, keys: [accel]}] → Map of key text → the titles sharing it. */
export function clashes(rows) {
    const used = new Map();
    for (const {title, keys} of rows) {
        for (const key of new Set(keys.filter(Boolean).map(pretty)))
            used.set(key, [...used.get(key) ?? [], title]);
    }
    return new Map([...used].filter(([, titles]) => titles.length > 1));
}

/** 'owner/name' of the GitHub remote in a .git/config (origin first), or null. */
export function githubProject(config) {
    const remotes = new Map();
    let name = null;
    for (const line of config.split('\n')) {
        const section = line.match(/^\s*\[(?:remote "([^"]+)"|[^\]]*)\]/);
        if (section) {
            name = section[1] ?? null;
            continue;
        }
        const url = name && line.match(/^\s*url\s*=\s*(\S+)\s*$/)?.[1];
        const project = url?.match(/^(?:git@github\.com:|(?:ssh|https?):\/\/(?:[^@/]+@)?github\.com\/)([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/);
        if (project)
            remotes.set(name, project[1]);
    }
    return remotes.get('origin') ?? remotes.values().next().value ?? null;
}

/** The first web link in some text, ready to open, or null. */
export function firstLink(text) {
    const found = text.match(/\b(?:https?:\/\/|www\.)[^\s<>"']+/i)?.[0].replace(/[).,;:!?\]]+$/, '');
    return found ? found.replace(/^www\./i, 'https://www.') : null;
}
