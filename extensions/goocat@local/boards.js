// SPDX-License-Identifier: GPL-3.0-or-later
// What happened between two readings of a board, and what falls due on it. `kit` is the widgets' own board code (its
// model.js files), handed in so that a board is read in one way only.

const finished = (card, column) => /x/i.test(card.status) || ['Done', 'Review'].includes(column);
const closed = (card, column) => /x/i.test(card.status) || column === 'Done';

function all(board, kit) {
    return board.columns.filter(column => column.name !== 'Archive')
        .flatMap(column => kit.cards(column).map(card => ({card, column: column.name, key: kit.identity(card) ?? kit.cleanTitle(card)})));
}
const title = (card, kit) => kit.cleanTitle(card).replace(kit.dueTokens, '').replace(/(?:^|\s)#[\p{L}\p{N}_-]+/gu, '').trim() || 'Untitled';

export const openCards = (board, kit) => all(board, kit).filter(({card, column}) => !closed(card, column));

/** [{kind: 'started' | 'finished' | 'cleared', title}], in that order. */
export function diffBoards(before, after, kit) {
    const was = new Map(all(before, kit).map(each => [each.key, each])), found = [];
    let last = null;
    for (const {card, column, key} of all(after, kit)) {
        const old = was.get(key), now = !!kit.working(card), then = !!old && !!kit.working(old.card);
        if (now && !then)
            found.push({kind: 'started', title: title(card, kit)});
        else if (then && !now && finished(card, column))
            found.push({kind: 'finished', title: title(card, kit)});
        if (old && !closed(old.card, old.column) && closed(card, column))
            last = title(card, kit);
    }
    if (last && all(after, kit).length > 2 && !openCards(after, kit).length)
        return [{kind: 'cleared', title: last}];
    return found;
}

/** [{key, title, at}] for every open card with a date: at its time, or at nine in the morning without one. */
export function reminders(board, kit) {
    return openCards(board, kit).flatMap(({card, key}) => {
        const due = kit.dueOf(card.text);
        if (!due)
            return [];
        const at = kit.dueAt({date: due.date, time: due.time ?? '09:00'});
        return [{key: `${key} ${due.date} ${due.time ?? ''}`.trim(), title: title(card, kit), at}];
    });
}
