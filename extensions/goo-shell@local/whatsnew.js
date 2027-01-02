// What each release brought, for people who had an older one. `turnOn` is a new add-on: an update switches it on once,
// `step` is its place in the tour (tools/steps.js).
// Every release number needs an entry here: tests/arrival.test.mjs checks the current one.
import {isNewer} from './versions.js';

export const NEWS = {
    '0.0.4': [
        {title: 'Three new looks', line: 'Stealth, Smoke and Terminal, for each wallpaper its own. In Wallpaper and feel; until you pick one, all stays as it is.',
            icon: 'preferences-desktop-wallpaper-symbolic'},
        {title: 'Widgets put in order', line: 'Arrange, in Wallpaper and feel, lines them up. Undo brings back how they were.',
            icon: 'view-grid-symbolic', step: 'widgets'},
        {title: 'Quiet icons', line: 'Grey taskbar icons that get their colour back under the pointer. Also in Wallpaper and feel.',
            icon: 'preferences-desktop-appearance-symbolic'},
        {title: 'A focus timer', line: 'A new widget that counts down while you work.', icon: 'alarm-symbolic', widget: 'focus'},
        {title: 'Only on this laptop', line: 'A new widget: projects with work that is not on GitHub yet. Click one to open it.', icon: 'computer-symbolic', widget: 'projects'},
        {title: 'The notch makes way', line: 'In the Bezel style it melts into the frame while a window needs the space.',
            icon: 'window-maximize-symbolic'},
    ],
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
