// The dashboard's side of Venom's web, which parasite draws (venom/flood.js there): where the columns, the notes and the
// switch at the bottom are. Without parasite, or in Lite, it opens as before (motion.js).
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {identity} from '../agents/model.js';
import {pour} from './motion.js';

const MOST = 12;            // bodies it can draw
const HEAD = 32;            // the name of a column stays with the strip the columns hang from
const SIDE = 72;            // how much of the notes is their strip
const FOOT = 16;            // below the last thing in a column

/** Where an actor is on `screen`, in logical pixels: [x, y, w, h]. */
export function place(actor, {host, monitor}) {
    const s = host.scale, [x, y] = actor.get_transformed_position(), [w, h] = actor.get_transformed_size();
    return [(x - monitor.x) / s, (y - monitor.y) / s, w / s, h / s];
}

const lastOf = actor => actor.get_children().filter(child => child.visible).at(-1);

// what hangs in one column, within its panel; null where it is scrolled away
function body(screen, id, column, [px, py, pw, ph], first, last, side) {
    const [x, , w] = place(column, screen), end = lastOf(column);
    const x0 = first ? px : Math.max(px, x - (side ? 0 : 4)), x1 = last ? px + pw : Math.min(px + pw, x + w - (side ? 0 : 3));
    if (x1 - x0 < 40)
        return null;
    const [, y, , h] = end ? place(end, screen) : [0, py, 0, 0];
    return {id, side, x0, x1, foot: Math.min(py + ph, y + h + FOOT)};
}

/** What the flood leaves hanging, or null while nothing has its place yet. */
function shape(screen) {
    const {board, notes, nav, index} = screen, at = place(nav, screen);
    if (!at.every(Number.isFinite) || !nav.has_allocation())
        return null;
    if (index || !board)
        return {strips: [], bodies: [], nav: at};
    const pane = board.drawer?.actor ?? notes.actor, [left, right] = [board.actor, pane].map(actor => place(actor, screen));
    if (![...left, ...right].every(Number.isFinite) || !pane.has_allocation())
        return null;
    const full = ([x, y, w, h], id, side) => ({id, side, x0: x, x1: x + w, foot: y + h});
    const {lanes} = board, all = board.picking || !lanes.length;
    let bodies = all ? [] : lanes.map((lane, i) => body(screen, i, lane, left, i === 0 && place(lane, screen)[0] >= left[0],
        i === lanes.length - 1 && place(lane, screen)[0] + place(lane, screen)[2] <= left[0] + left[2], false)).filter(each => each);
    const stacks = !board.drawer && notes.stacks;
    const beside = stacks ? stacks.map((stack, i) => body(screen, `s${i}`, stack, right, !i, !!i, true)) : [full(right, 'pane', true)];
    if (!bodies.length || bodies.length + beside.length > MOST)
        bodies = [full(left, 'all', false)];
    const top = all ? SIDE : place(lanes[0], screen)[1] + HEAD - left[1];
    return {strips: [[...left.slice(0, 3), Math.max(SIDE, top)], [...right.slice(0, 3), SIDE]], bodies: [...bodies, ...beside].filter(each => each), nav: at};
}

// what is on the page, and in the notes' place
function key({board, notes, index}) {
    if (index)
        return 'widgets';
    if (board?.drawer)
        return `${board.drawer.actor.name} ${identity(board.drawer.card) ?? ''}`;
    return `notes ${notes?.path ?? ''} ${!!notes?.stacks}`;
}

const sidePane = ({board, notes}) => board?.drawer?.actor ?? notes?.actor;

// What every page covers need not be drawn, which is a good part of what a frame costs: the wallpaper and the widgets on it.
// Not the windows: one that is shared would go blank.
function cover(host) {
    const all = host.screens.length > 0 && host.screens.every(({wet, wall}) => wet && wall.opacity === 255);
    for (const each of [Main.layoutManager._backgroundGroup, global.window_group.get_children().find(({name}) => name === 'deskwidgets')])
        each?.set_opacity(all ? 0 : 255);
}

function join(host, screen) {
    const parasite = Main.extensionManager.lookup('parasite@local');
    if (parasite?.state !== 1 || !parasite.stateObj.flood || screen.progress)
        return null;
    const {content, wall, dim, monitor, actor} = screen, panel = screen.board?.actor.get_theme_node().get_background_color();
    const show = (dark, seen) => {
        wall.opacity = Math.round(255 * dark);
        content.opacity = 255;      // what may not show yet is cut away
        if (screen.coach)
            screen.coach.opacity = seen;
        cover(host);
    };
    const pool = parasite.stateObj.flood({
        actor, wall, content, monitor, show,
        colour: panel ? [panel.red, panel.green, panel.blue].map(v => v / 255) : [0, 0, 0],
        shape: () => host.guard(() => shape(screen)),
        key: () => key(screen),
        lost: (open, done) => {
            leave();
            show(Number(open), open ? 255 : 0);
            screen.progress = Number(open);
            done?.();
        },
    });
    if (!pool)
        return null;
    const leave = () => {
        screen.wet = screen.stop = null;
        content.remove_style_class_name('db-flooded');
        dim.opacity = 255;
        cover(host);
    };
    // the columns are the panels now, and the wallpaper is a little brighter behind them
    content.add_style_class_name('db-flooded');
    dim.opacity = 219;
    screen.stop?.();
    screen.stop = () => {
        leave();
        pool.stop();
    };
    return {
        pool, leave,
        /** What is beside the board may be about to change, or (`all`) the whole page. */
        pane(all = false) {
            const at = all ? content : sidePane(screen);
            if (host.opened && at?.mapped && at.has_allocation())
                pool.pane(place(at, screen), all);
        },
        // closing puts an open card away: it goes with the flood, not before it
        keep() {
            if (screen.board?.drawer?.actor.has_allocation())
                pool.keep(place(screen.board.drawer.actor, screen));
        },
    };
}

/** Opens or closes a page of the dashboard. */
export function show(host, screen, opening, done) {
    if (!screen.wet && opening)
        screen.wet = join(host, screen);
    const {wet} = screen;
    if (!wet)
        return pour(host, screen, opening, done);
    if (opening)
        return wet.pool.open();
    return wet.pool.close(() => {
        screen.progress = 0;
        done?.();           // puts the page away: dressed anew while it is still there, all of it is, 50 ms
        wet.leave();
    });
}
