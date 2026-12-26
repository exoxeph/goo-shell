// SPDX-License-Identifier: GPL-3.0-or-later
// What falls due on a board. `kit` is the widgets' own board code (its
// model.js files), handed in so that a board is read in one way only.

const closed = (card, column) => /x/i.test(card.status) || column === 'Done';

function all(board, kit) {
    return board.columns.filter(column => column.name !== 'Archive')
        .flatMap(column => kit.cards(column).map(card => ({card, column: column.name, key: kit.identity(card) ?? kit.cleanTitle(card)})));
}
const title = (card, kit) => kit.cleanTitle(card).replace(kit.dueTokens, '').replace(/(?:^|\s)#[\p{L}\p{N}_-]+/gu, '').trim() || 'Untitled';

export const openCards = (board, kit) => all(board, kit).filter(({card, column}) => !closed(card, column));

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
