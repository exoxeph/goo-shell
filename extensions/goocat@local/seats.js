// SPDX-License-Identifier: GPL-3.0-or-later
// Where the cat can sit about the cards: on top of one, else on the floor beside it, or inside, where a card is its furniture.
// Numbers only, all in screen pixels.
export const BODY = [54, 58];           // the room it needs, in the cat's units

const apart = (a, b) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
const within = (a, room) => a.x >= room.x && a.y >= room.y && a.x + a.width <= room.x + room.width && a.y + a.height <= room.y + room.height;
/** The room it takes standing at (x, y). */
export const body = ({x, y}, unit) => ({x: x - BODY[0] / 2 * unit, y: y - BODY[1] * unit, width: BODY[0] * unit, height: BODY[1] * unit});

/** How much of `rect` the `windows` leave to be seen, 0 to 1. */
export function shown(rect, windows, steps = 6) {
    let free = 0;
    for (let i = 0; i < steps; i++) {
        for (let j = 0; j < steps; j++) {
            const x = rect.x + (i + 0.5) / steps * rect.width, y = rect.y + (j + 0.5) / steps * rect.height;
            free += !windows.some(w => x >= w.x && x < w.x + w.width && y >= w.y && y < w.y + w.height);
        }
    }
    return free / steps ** 2;
}

/**
 * A place about `card`, or null: {id, type, feel, on: 'top' | 'floor' | 'inside', x, y, from, to}. (x, y) is the floor under it;
 * on top it may walk between `from` and `to`. `top`: how far down that card's edge is, `bare`: it has none. `blocked` are other things to keep clear of, `lean` (0 to 1) where along the edge.
 */
export function seat(card, {cards, room, unit, blocked = [], windows = [], lean = 0.7}) {
    const base = {id: card.id, type: card.type, feel: card.feel ?? null}, others = [...cards.filter(c => c.id !== card.id), ...blocked];
    const free = at => {
        const me = body(at, unit);
        return within(me, room) && others.every(o => apart(me, o)) && shown(me, windows) > 0.7;
    };
    if (card.seat) {
        const at = {x: card.x + card.seat.x, y: card.y + card.seat.y};
        return shown(card, windows) > 0.7 ? {...base, on: 'inside', ...at, from: at.x, to: at.x} : null;
    }
    const half = BODY[0] / 2 * unit, from = card.x + half, to = card.x + card.width - half, y = card.y + (card.top ?? 0) + 3 * unit;
    if (to >= from && !card.bare) {
        for (const share of [lean, 1 - lean, 0.5, 0.95, 0.05]) {
            const x = Math.round(from + (to - from) * share);
            if (free({x, y})) {
                // as far as it can go each way
                const step = 8 * unit;
                let [a, b] = [x, x];
                while (a - step >= from && free({x: a - step, y}))
                    a -= step;
                while (b + step <= to && free({x: b + step, y}))
                    b += step;
                return {...base, on: 'top', x, y, from: a, to: b};
            }
        }
    }
    const floor = card.y + card.height;
    for (const x of [card.x - half - 4 * unit, card.x + card.width + half + 4 * unit]) {
        if (free({x, y: floor}))
            return {...base, on: 'floor', x, y: floor, from: x, to: x, side: x < card.x ? 1 : -1};
    }
    return null;
}

export const seats = (cards, about) => cards.map(card => seat(card, {...about, cards})).filter(Boolean);
