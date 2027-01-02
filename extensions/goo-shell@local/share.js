// What a shared settings file may hold, and nothing else. The file is from a stranger: every value is
// checked here, anything unknown is dropped, and nothing in it is ever run. Never in it: tokens, notes,
// boards, folders, Wi-Fi names, a city or time zone, widget approvals or your own command shortcuts.

import {ISLE_PAGES} from './actions.js';
import {accepted} from './tools/skins.js';

export const FORMAT = 'goo-shell settings';

export const ADDONS = ['barstyles@local', 'blobbar@local', 'barstats@local', 'notchlaunch@local', 'islehome@local',
    'parasite@local', 'lockrice@local', 'deskwidgets@local', 'codepulse@local', 'goocat@local', 'isle@zickrian.github.io'];

export const BARS = ['spread', 'grouped', 'capsule', 'bezel'];
export const WIDGETS = ['calendar', 'clock', 'focus', 'github', 'music', 'projects', 'sticky', 'system', 'today', 'updates', 'weather', 'wifi', 'yarn'];

const bool = v => typeof v === 'boolean';
const clock = v => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const word = v => typeof v === 'string' && /^[a-z-]{0,32}$/.test(v);
// A key needs a modifier (or be a function key), so a file cannot bind a bare letter.
const accel = v => typeof v === 'string' &&
    /^((<(Super|Shift|Control|Ctrl|Alt|Primary)>)+[A-Za-z0-9_]{1,24}|(<Shift>)?(F\d{1,2}|Print))$/.test(v);
const keys = v => Array.isArray(v) && v.length <= 3 && v.every(accel);

/** schema (short name) → key → what a value must look like. */
export const SETTINGS = {
    'goo-shell': {'tone': v => ['dark', 'light'].includes(v), 'check-updates': bool, 'cheatsheet': keys, 'clipboard': keys},
    'deskwidgets': {'wifi-enabled': bool, 'updates-enabled': bool, 'notify': bool, 'widgets-place': word,
        'dashboard-toggle': keys, 'capture': keys, 'capture-clipboard': keys, 'looks-toggle': keys},
    'parasite': {menus: bool, switcher: bool, dialogs: bool, windows: bool, island: bool, reactions: bool, taskbar: bool,
        style: v => ['lite', 'venom'].includes(v), strength: v => ['off', 'subtle', 'full'].includes(v), speed: v => ['calm', 'normal', 'fast', 'light'].includes(v)},
    'goocat': {desktop: bool, laptop: bool, reminders: bool, you: bool, yarn: bool, coat: v => ['auto', 'ink', 'snow'].includes(v), 'wallpaper-eyes': bool, 'in-pictures': bool},
    'islehome': {'layout': word, 'controls': bool, 'weather': bool, 'actions': bool, 'pill-click': word},
    'codepulse': {'notify': bool, 'badge-local': bool, 'quiet-hours-start': clock, 'quiet-hours-end': clock},
    'isle': Object.fromEntries(ISLE_PAGES.map(p => [`shortcut-${p}`, keys])),
};

const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
const id = v => typeof v === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(v);

/** Widgets as shared: which, how big, and nothing you typed into them. */
export function cleanWidgets(list) {
    if (!Array.isArray(list))
        return [];
    return list.slice(0, 60).filter(w => isObject(w) && id(w.id) && WIDGETS.includes(w.type) &&
        ['small', 'medium', 'large'].includes(w.size))
        .map(w => ({id: w.id, type: w.type, size: w.size,
            settings: w.type === 'weather' && bool(w.settings?.['show-place'])
                ? {'show-place': w.settings['show-place']} : {}}));
}

export function cleanPositions(values) {
    const out = {};
    for (const [name, at] of Object.entries(isObject(values) ? values : {}).slice(0, 60)) {
        if (id(name) && Number.isFinite(at?.x) && Number.isFinite(at?.y))
            out[name] = {x: Math.max(0, Math.min(20000, Math.round(at.x))), y: Math.max(0, Math.min(20000, Math.round(at.y)))};
    }
    return out;
}

/**
 * A file's text → only what may be applied. Throws when it is not one of ours.
 * {addons, settings, widgets, positions, bar, colour, look, wallpaper}
 */
export function clean(text) {
    if (typeof text !== 'string' || text.length > 40e6)
        throw Error('That file is too big to be a settings file');
    let data;
    try {
        data = JSON.parse(text);
    } catch {
        throw Error('That is not a Goo Shell settings file');
    }
    if (!isObject(data) || data.format !== FORMAT || data.version !== 1)
        throw Error('That is not a Goo Shell settings file');
    const out = {addons: {}, settings: {}, widgets: null, positions: null, bar: null, colour: null, look: null, wallpaper: null};
    for (const uuid of ADDONS) {
        if (bool(data.addons?.[uuid]))
            out.addons[uuid] = data.addons[uuid];
    }
    for (const [schema, allowed] of Object.entries(SETTINGS)) {
        for (const [key, ok] of Object.entries(allowed)) {
            const value = data.settings?.[schema]?.[key];
            if (value !== undefined && ok(value))
                (out.settings[schema] ??= {})[key] = value;
        }
    }
    if (Array.isArray(data.widgets))
        out.widgets = cleanWidgets(data.widgets);
    if (isObject(data.positions))
        out.positions = cleanPositions(data.positions);
    if (BARS.includes(data.bar))
        out.bar = data.bar;
    if (data.colour === 'auto' || (typeof data.colour === 'string' && /^#[0-9a-f]{6}$/i.test(data.colour)))
        out.colour = data.colour.toLowerCase();
    if (isObject(data.look))
        out.look = accepted(data.look);
    const picture = data.wallpaper;
    if (isObject(picture) && ['png', 'jpg', 'webp'].includes(picture.type) &&
        typeof picture.data === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(picture.data.slice(0, 4096)))
        out.wallpaper = {type: picture.type, data: picture.data};
    return out;
}

/** Widgets from a file, keeping what you had typed into the ones you already have. */
export function mergeWidgets(mine, theirs) {
    const spare = [...mine];
    return theirs.map(w => {
        const at = spare.findIndex(m => m.id === w.id);
        const same = at >= 0 ? at : spare.findIndex(m => m.type === w.type);
        const old = same >= 0 ? spare.splice(same, 1)[0] : null;
        return {...w, settings: {...old?.settings, ...w.settings}};
    });
}
