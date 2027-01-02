// SPDX-License-Identifier: GPL-3.0-or-later
// The sticky note in its three sizes: the wall of notes, then a long note open.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import {mouse} from './cat.js';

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
    await menus({note, wait, shot, host, ids});
}

// A card's menu is made at the first right click.
async function menus({note, wait, shot, host, ids}) {
    const check = (ok, name) => note((ok ? 'PASS ' : 'FAIL ') + name);
    const {_items: cards} = host.grid, card = cards.get(ids[2]), {click} = mouse(wait);
    const right = async () => {
        const [x, y] = card.actor.get_transformed_position();
        await click(x + 40, y + card.actor.height - 30, Clutter.BUTTON_SECONDARY);
        await wait(500);
    };
    const words = () => card.menu._getMenuItems().filter(item => item.visible).map(item => item.label.text);
    check([...cards.values()].every(item => !item.menu), 'no menu before it is asked for');
    await right();
    const {menu} = card;
    check(menu?.isOpen && menu.actor.visible, 'a right click opens it');
    check(words().includes('Move widgets') && words().includes('Hide this widget'), `with its lines: ${words().join(', ')}`);
    await shot('menu');
    await click(20, global.stage.height / 2);
    await wait(500);
    check(!menu.isOpen, 'a click beside it shuts it');
    await right();
    check(card.menu === menu && menu.isOpen, 'the second time it is the same one');
    menu._getMenuItems().find(item => item.label.text === 'Move widgets').activate(Clutter.get_current_event());
    await wait(500);
    check(host.grid.editing && !menu.isOpen, 'Move widgets moves them');
    await right();
    check(words().includes('Done'), 'and then says Done');
    host.grid.edit(false);
    menu._getMenuItems().find(item => item.label.text === 'Hide this widget').activate(Clutter.get_current_event());
    await wait(900);
    check(!host.live.has(ids[2]) && !cards.has(ids[2]), 'Hide this widget takes it away, menu and all');
}
