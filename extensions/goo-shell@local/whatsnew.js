// What each release brought, for people who had an older one. `turnOn` is a new add-on: an update switches it on once,
// `step` is its place in the tour (tools/steps.js).
// Every release number needs an entry here: tests/arrival.test.mjs checks the current one.
import {isNewer} from './versions.js';

export const NEWS = {
    '0.0.3': [
        {title: 'A cat', line: 'It lives on your desktop: it visits your widgets, plays, and naps in the bar while windows are open.',
            cat: true, turnOn: 'goocat@local', step: 'cat'},
        {title: 'A ball of yarn', line: 'A new widget. Throw it: your widgets are the walls, and the cat comes to play.',
            icon: 'applications-games-symbolic', widget: 'yarn'},
        {title: 'A room for the cat', line: 'New widgets: a bed, a box, a window, a scratching post and a food bowl.',
            icon: 'user-home-symbolic', widget: 'bed'},
        {title: 'A light theme', line: 'White goo and dark text, with a white cat called Snow. In Goo Shell settings, under Theme.',
            icon: 'weather-clear-symbolic'},
        {title: 'Desk pods', line: 'Desktop files folded away on the edge of the screen. In Goo Shell settings, under Desktop.',
            icon: 'folder-symbolic', step: 'pods'},
        {title: 'Widgets change with the wallpaper', line: 'Each wallpaper can have its own set, or keep one set everywhere.',
            icon: 'preferences-desktop-wallpaper-symbolic', step: 'widgets'},
        {title: 'Every shortcut on one sheet', line: 'Press Super and / to see them. Click one to use it or to change its keys.',
            icon: 'input-keyboard-symbolic', step: 'keys'},
        {title: 'Goo speed', line: 'Calm, normal, fast, or light for slower computers. In Goo Shell settings, under Goo motion.',
            icon: 'preferences-system-symbolic'},
    ],
};

/** Which add-ons these items switch on: those neither on already nor switched off by hand. */
export function turnsOn(items, {enabled, disabled}) {
    return items.map(item => item.turnOn).filter(uuid => uuid && !enabled.includes(uuid) && !disabled.includes(uuid));
}

/** What is new in `running` for someone who last saw `seen`, newest first; just this version when that is not known. */
export function newsSince(seen, running, news = NEWS) {
    return Object.keys(news)
        .filter(v => v === running ? v !== seen : seen && isNewer(v, seen) && isNewer(running, v))
        .sort((a, b) => isNewer(a, b) ? -1 : 1)
        .flatMap(v => news[v]);
}
