// SPDX-License-Identifier: GPL-3.0-or-later
// Cards on a board of many narrow columns: whatever number of rows the tags take, what follows them stays clear of them.
import GLib from 'gi://GLib';
import Clutter from 'gi://Clutter';

const SETS = ['#roadmap #phase1 #health', '#roadmap #phase1 #power', '#ui', '#roadmap #ui', '#a #b #c #d #e #f', '#roadmap #phase1 #health #power #privacy',
    '#one-very-long-tag-that-is-wider-than-the-card', '#x #one-very-long-tag-that-is-wider-than-the-card #y', '#bug #release #cat', '#widgets #desktop #pods'];

export async function tags({note, wait, shot}) {
    const check = (ok, name) => note((ok ? 'PASS ' : 'FAIL ') + name);
    const d = globalThis.__deskwidgetsTest.dashboard;
    for (const columns of [3, 6, 8]) {
        const root = `${GLib.get_tmp_dir()}/notes-${GLib.uuid_string_random()}`;
        GLib.mkdir_with_parents(root + '/boards', 0o700);
        const cards = SETS.map((set, i) => `- [ ] ${24 + i} · Recover a broken desktop with safe mode and repair ${set}\n  ## Outcome\n  Something to read.\n  - [ ] One\n  - [ ] Two\n`).join('');
        GLib.file_set_contents(root + '/boards/personal.md', '---\nkanban-plugin: board\n---\n' +
            ['Inbox', 'Todo', 'Doing (3)', 'Blocked', 'Done', 'Review', 'Later', 'Ideas'].slice(0, columns).map((name, i) => `## ${name}\n\n${i ? '' : cards}\n`).join(''));
        d.setNotesDir(root);
        d.open();
        await wait(2500);
        if (!d.board()?.tiles?.size) {
            d.keyPress(Clutter.KEY_Return);
            d.page(0);
        }
        for (const when of ['opened', 'drawn again', 'opened again']) {
            if (when === 'drawn again')
                d.board().render();
            if (when === 'opened again') {
                d.close();
                await wait(1500);
                d.open();
            }
            await wait(when === 'drawn again' ? 400 : 2500);
            const top = a => a.get_transformed_position()[1], bottom = a => top(a) + a.get_transformed_size()[1];
            const bad = [], rows = new Set();
            for (const tile of d.board().tiles.values()) {
                const parts = tile.get_children().filter(a => a.visible), at = parts.findIndex(a => a.get_children().some(c => c.text?.startsWith('#')));
                if (at < 0)
                    continue;
                const pills = parts[at].get_children(), low = Math.max(...pills.map(bottom));
                rows.add(new Set(pills.map(p => Math.round(top(p)))).size);
                const next = parts[at + 1], over = Math.round(low - top(next));
                const right = tile.get_transformed_position()[0] + tile.get_transformed_size()[0];
                if (over > 0 || pills.some(p => p.get_transformed_position()[0] + p.get_transformed_size()[0] > right))
                    bad.push(`${pills.map(p => p.text).join(' ')}: ${over}px`);
            }
            check([...d.board().tiles.values()].some(t => t.get_children().some(a => a.text === 'Something to read.')), `${columns} columns, ${when}: the first sentence shows`);
            check(rows.size > 0 && !bad.length, `${columns} columns, ${when}: nothing lies over the tags (rows ${[...rows].join(',')}) ${bad.join('; ')}`);
        }
        await shot(`tags-${columns}`);
        d.close();
        await wait(1200);
    }
}
