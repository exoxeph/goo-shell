import {route, prepend} from './model.js';
import {parse, template, ensure, newCard, insert, serialize} from '../board/model.js';
import {now} from '../notes/store.js';

export function capture(host, value) {
    const {board, text} = route(value);
    if (!text)
        return false;
    const doc = host.document(board ? 'boards/' + board + '.md' : 'inbox.md');
    if (!doc.flush())
        return false;
    doc.check();
    if (doc.conflict)
        return false;
    let next;
    if (board) {
        const model = parse(doc.text || template);
        insert(ensure(model, 'Inbox'), newCard(text));
        next = serialize(model);
    } else {
        next = prepend(doc.text, now('%H:%M'), text);
    }
    if (!doc.edit(next, 0))
        return false;
    doc.emit(true);
    return true;
}

