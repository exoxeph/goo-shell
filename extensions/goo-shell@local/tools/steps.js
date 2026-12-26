// What the tour shows: only parts that are really there, in the order you meet them. `find` gives where a part is on the
// screen, or null when it is out of sight just now; the step is told all the same.
import Meta from 'gi://Meta';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {pretty} from '../actions.js';
import {shortcuts} from './keys.js';

const on = uuid => {
    const ext = Main.extensionManager.lookup(uuid);
    return ext?.state === 1 ? ext.stateObj : null;
};
const named = name => Main.layoutManager.uiGroup.get_children().find(a => a.name === name);
const inBar = id => Main.panel.statusArea[id]?.container ?? null;

export function rectOf(actor) {
    if (!actor?.mapped)
        return null;
    const [x, y] = actor.get_transformed_position(), [w, h] = actor.get_transformed_size();
    return Number.isFinite(x) && w > 1 && h > 1 ? [x, y, x + w, y + h] : null;
}

// things on the desktop are not to be seen under a window
function clear(rect) {
    if (!rect)
        return null;
    const space = global.workspace_manager.get_active_workspace();
    const covered = space.list_windows().some(win => {
        if (win.minimized || win.get_window_type() !== Meta.WindowType.NORMAL)
            return false;
        const r = win.get_frame_rect();
        return r.x < rect[2] && r.x + r.width > rect[0] && r.y < rect[3] && r.y + r.height > rect[1];
    });
    return covered ? null : rect;
}

function podStrip() {
    const {primaryIndex} = Main.layoutManager, scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
    const {x, y, height} = Main.layoutManager.getWorkAreaForMonitor(primaryIndex);
    return [x, y + height * 0.08, x + 72 * scale, y + height * 0.44];
}

const STEPS = [
    {id: 'island', title: 'The island', text: 'Music, timers and notifications gather here. Click it for quick controls and the weather.',
        there: () => !!on('isle@zickrian.github.io') && !!named('isleIsland'), find: () => rectOf(named('isleIsland'))},
    {id: 'dashboard', title: 'Notes and boards', text: 'This button pours your dashboard over the screen. Esc puts it away again.',
        there: () => !!inBar('deskwidgets-dashboard'), find: () => rectOf(inBar('deskwidgets-dashboard'))},
    {id: 'widgets', title: 'Widgets', text: 'Right-click a card to move it, hide it or pick others from the gallery.',
        there: () => !!on('deskwidgets@local')?.widgets?.grid?.walls()?.walls.length,
        find: () => {
            const all = on('deskwidgets@local').widgets.grid.walls()?.walls ?? [];
            const w = all.reduce((a, b) => b.x + b.y < a.x + a.y ? b : a);
            return clear([w.x, w.y, w.x + w.width, w.y + w.height]);
        }},
    {id: 'pods', title: 'Desk pods', text: 'Your desktop files, folded away. Click a pod to open it.',
        there: () => !!on('deskpods@local'), find: () => clear(podStrip())},
    {id: 'cat', title: 'The cat', text: 'It lives on your desktop and has its own day: it visits your widgets, plays and sleeps. Click it to pet it, right-click for more.',
        // right after the first choice it may still be on its way: the tour waits for it
        there: () => !!on('goocat@local')?.cat, find: () => {
            const {hit} = on('goocat@local').cat;
            return hit?.mapped ? rectOf(hit) : null;
        }},
    {id: 'settings', title: 'Settings', text: 'This menu changes the look of the bar and opens Goo Shell settings.',
        there: () => !!inBar('barstyles@local'), find: () => rectOf(inBar('barstyles@local'))},
    {id: 'keys', there: () => true, find: () => null,
        get text() {
            const super_ = on('notchlaunch@local')?.launcher ? 'Super searches for anything. ' : '';
            const keys = shortcuts().find(row => row.command === 'cheatsheet')?.keys[0];
            return `${super_}${keys ? `${pretty(keys)} shows` : 'Goo Shell settings show'} every shortcut.`;
        },
        get title() {
            return this.text.startsWith('Super searches') ? 'Two keys to remember' : 'One key to remember';
        }},
];

export const steps = () => STEPS.filter(step => {
    try {
        return step.there();
    } catch {
        return false;       // another version of that part: leave it out
    }
});
