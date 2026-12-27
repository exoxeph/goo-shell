import Gio from 'gi://Gio';
import {add, box, button, wrap} from '../dashboard/ui.js';
import {valid, describe} from '../agents/model.js';
import {parse, ensure, insert, template} from './model.js';
import {githubCard, githubLink, linkedCard} from './github.js';

export function addGithub(host, item) {
    const link = githubLink(item.url);
    if (!link || host.hidden) throw Error('Cannot open this item on the board');
    host.open();
    host.page(0);
    const board = host.active?.board;
    if (!host.opened || !board || board.editing || board.drawer?.pending)
        throw Error('Finish editing the board first');
    const dir = Gio.File.new_for_path(host.root + '/boards');
    const names = new Set([board.name]);
    if (dir.query_exists(null)) {
        const files = dir.enumerate_children('standard::name,standard::type', Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null);
        try {
            for (let info; (info = files.next_file(null));) {
                const file = info.get_name();
                if (file.endsWith('.md') && valid(file.slice(0, -3)) && info.get_file_type() === Gio.FileType.REGULAR)
                    names.add(file.slice(0, -3));
            }
        } finally { files.close(null); }
    }
    for (const name of names) {
        const doc = host.document('boards/' + name + '.md');
        if (doc.dirty || doc.conflict || !doc.check()) throw Error('Board changed. Try again.');
        const model = name === board.name ? board.model : parse(doc.text || template);
        if (!linkedCard(model, link.url)) continue;
        if (name !== board.name) board.select(name);
        const card = linkedCard(board.model, link.url);
        if (!card) throw Error('Board changed. Try again.');
        if (board.find(card.id)) board.details(card);
        else {
            const data = describe(card, 'Archive');
            const banner = box(true, 'db-tile');
            add(banner, wrap('Archive · ' + data.title, 'db-heading'),
                wrap(data.details.slice(0, 500), 'db-prose'), button('Close', () => banner.destroy()));
            board.actor.insert_child_at_index(banner, 0);
        }
        return;
    }
    const card = githubCard({...item, url: link.url});
    const inbox = board.column('Inbox') ?? ensure(board.model, 'Inbox');
    if (!board.columns.includes(inbox)) board.columns.push(inbox);
    insert(inbox, card);
    board.save();
    if (board.doc.dirty) throw Error('Could not save the board');
    board.details(card);
}
