// A card in the hand while the board is Venom's: it is torn out of its column whole, the hole closes behind it, and where it is let
// go the others make room. view.js decides where it goes; this only moves what is seen.
import Clutter from 'gi://Clutter';
import {place} from '../dashboard/flood.js';

const HOLE = 200;           // milliseconds until the hole it left closes
const EASE = Clutter.AnimationMode.EASE_OUT_CUBIC;

const at = (board, actor) => place(actor, board.screen);

/** It has just been lifted: d is the board's drag. */
export function lift(board, d) {
    d.home = at(board, d.tile);
    d.blob.opacity = 255;
    d.tile.opacity = 0;
    const lane = d.tile.get_parent(), all = lane.get_children(), rise = d.tile.height + lane.layout_manager.spacing;
    d.below = all.slice(all.indexOf(d.tile) + 1);
    for (const each of d.below)
        each.ease({translation_y: -rise, delay: HOLE, duration: 240, mode: EASE});
}

export function follow(board, d, x, y) {
    d.blob.set_position(x - d.tile.width / 2, y - d.tile.height / 2);
    const [left, top] = at(board, d.blob), [, , w, h] = d.home;
    board.screen.wet.pool.carry({home: d.home, now: [left, top, w, h], slot: d.slot ? at(board, d.slot) : null});
}

/** It is let go: `act` puts it where it goes, which may make every tile anew. */
export function drop(board, d, act) {
    const {pool} = board.screen.wet, from = new Map(), extra = (list, id, actor) => actor && list.set(id, at(board, actor));
    for (const [id, tile] of board.tiles)
        extra(from, id, tile);
    board.buttons.forEach((button, i) => extra(from, i, button));
    from.set(d.card.id, at(board, d.blob));
    d.tile.opacity = 255;
    for (const each of d.below) {
        each.remove_all_transitions();
        each.translation_y = 0;
    }
    d.blob.destroy();
    pool.carry(null);
    act?.();
    const s = board.host.scale;
    board.actor.get_allocation_box();        // they get their places now, not at the next frame
    for (const [id, tile] of [...board.tiles, ...board.buttons.entries()]) {
        const was = from.get(id);
        if (!was || !tile.has_allocation())
            continue;
        const now = at(board, tile), [dx, dy] = [was[0] - now[0], was[1] - now[1]].map(v => v * s);
        if (Math.abs(dx) + Math.abs(dy) < 1)
            continue;
        tile.translation_x = dx;
        tile.translation_y = dy;
        tile.ease({translation_x: 0, translation_y: 0, duration: 260, mode: EASE});
    }
}

/** The board is drawn anew under the hand: the card is let go of, and everything is where it was. */
export function forget(board, d) {
    d.tile.opacity = 255;
    for (const each of d.below) {
        each.remove_all_transitions();
        each.translation_y = 0;
    }
    d.blob.destroy();
    board.screen.wet?.pool.carry(null);
}
