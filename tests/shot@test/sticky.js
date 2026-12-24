// SPDX-License-Identifier: GPL-3.0-or-later
// The sticky note in its three sizes: the wall of notes, then a long note open.
import GLib from 'gi://GLib';

export async function sticky({note, wait, shot}) {
    const hook = globalThis.__deskwidgetsTest;
    const host = hook.widgets;
    const root = GLib.getenv('SHOT_OUT') + '/sticky-notes';
    hook.dashboard.setNotesDir(root);
    GLib.mkdir_with_parents(root + '/notes', 0o700);
    const write = (name, text) => GLib.file_set_contents(root + '/notes/' + name + '.md', text);
    write('ideas', 'Ideas for the site\nA film of the goo in slow motion\nAsk people to try GNOME 51');
    write('call', 'Call the bank @{2030-01-05} @@{10:00}\nbring the card');
    write('shop', 'Groceries\n- [ ] Milk\n- [ ] Coffee beans\n- [x] Eggs');
    write('long', 'Release checklist\n' + Array.from({length: 14}, (_, i) => '- [ ] Step number ' + (i + 1)).join('\n'));
    for (const id of [...host.live.keys()])
        host.remove(id);
    const ids = ['small', 'medium', 'large'].map(size => host.add(host.catalog.get('sticky'), size, {note: ''}));
    host.preferences.set_string('positions', JSON.stringify({
        [ids[0]]: {x: 64, y: 64}, [ids[1]]: {x: 320, y: 64}, [ids[2]]: {x: 800, y: 64}}));
    await wait(2500);
    await shot('wall');
    for (const id of ids)
        host.change(id, host.items.get(id).size, {note: 'notes/long.md'});
    await wait(2500);
    await shot('open');
    note('PASS sticky shots');
}
