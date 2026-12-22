// Retain unrecognised lines in their original positions, including blank lines.
export const template = '---\nkanban-plugin: board\n---\n\n## Inbox\n\n## Todo\n\n## Doing (3)\n\n## Blocked\n\n## Done\n';
let sequence = 0;
export const cards = column => column.items.filter(item => item.id);
export const newCard = text => ({id: ++sequence, status: ' ', text, details: []});

export function parse(text) {
    const board = {prefix: [], columns: [], newline: text.includes('\r\n') ? '\r\n' : '\n'};
    let column, card;
    for (const line of text.split(board.newline)) {
        const heading = /^##\s+(.+?)(?:\s+\((\d+)\))?\s*$/.exec(line);
        const task = /^- \[([ xX/!])\] (.*)$/.exec(line);
        if (heading) {
            column = {heading: line, name: heading[1], limit: Number(heading[2] ?? Infinity), items: []};
            board.columns.push(column);
            card = null;
        } else if (!column) {
            board.prefix.push(line);
        } else if (task) {
            card = newCard(task[2]);
            card.status = task[1];
            column.items.push(card);
        } else if (card && line.startsWith('  ')) {
            card.details.push(line);
        } else {
            column.items.push(line);
            card = null;
        }
    }
    return board;
}

export function serialize(board) {
    const lines = [...board.prefix];
    for (const column of board.columns) {
        lines.push(column.heading);
        for (const item of column.items) {
            if (item.id)
                lines.push(`- [${item.status}] ${item.text}`, ...item.details);
            else
                lines.push(item);
        }
    }
    return lines.join(board.newline);
}

export function ensure(board, name) {
    const found = board.columns.find(c => c.name === name);
    if (found)
        return found;
    const column = {heading: '## ' + name, name, limit: Infinity, items: ['']};
    const archive = board.columns.findIndex(c => c.name === 'Archive');
    board.columns.splice(archive < 0 ? board.columns.length : archive, 0, column);
    return column;
}

export function insert(column, card, before = null) {
    let index = column.items.indexOf(before);
    if (index < 0) {
        index = column.items.length;
        while (index && column.items[index - 1] === '')
            index--;
    }
    column.items.splice(index, 0, card);
}

export const stamp = /\s*<!-- done: (\d{4}-\d\d-\d\d) -->$/;
export function complete(card, done, date) {
    card.status = done ? 'x' : ' ';
    card.text = card.text.replace(stamp, '') + (done ? ` <!-- done: ${date} -->` : '');
}

export function archive(board, today) {
    let changed = false;
    for (const col of [...board.columns]) {
        if (col.name === 'Archive')
            continue;
        for (const card of cards(col)) {
            if (!/x/i.test(card.status) && col.name !== 'Done')
                continue;
            const date = card.text.match(stamp)?.[1] ??
                card.text.match(/✅\s*(\d{4}-\d\d-\d\d)/)?.[1];
            if (!date) {
                card.text += ` <!-- done: ${today} -->`;
                changed = true;
            } else if (Date.parse(today) - Date.parse(date) > 7 * 86400000) {
                col.items.splice(col.items.indexOf(card), 1);
                insert(ensure(board, 'Archive'), card);
                changed = true;
            }
        }
    }
    return changed;
}

