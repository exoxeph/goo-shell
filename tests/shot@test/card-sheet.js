import GLib from 'gi://GLib';
import St from 'gi://St';

export async function cardSheet({d, root, wait, shot, click, keys, check, layout, nearLine, find}) {
    const file = root + '/boards/trials.md';
    GLib.mkdir_with_parents(root + '/boards', 0o700);
    const raw = ['## Inbox', '- [ ] Next trial  ', '  untouched 🌱  ',
        '  <!-- card: 22222222-2222-4222-8222-222222222222 -->',
        '## Todo', '- [ ] Compare trays @{2030-05-02} @@{12:30}',
        '  <!-- card: 11111111-1111-4111-8111-111111111111 -->',
        '  **Check** the seedlings', '    - [ ] Count roots', '  > [bot · 2027-01-01 12:00] keep  ',
        '  > Record results', '  ', '  ```md', '  ## Example', '  - [ ] literal', '  ```',
        '  ', '  | Tray | Roots |', '  | --- | --- |', '  | A | 5 |', '', '## Doing'].join('\r\n');
    GLib.file_set_contents(file, raw);
    const read = () => new TextDecoder().decode(GLib.file_get_contents(file)[1]);
    const b = d.board('trials');
    const card = b.column('Todo').items.find(c => c.id);
    const press = name => click(name, b.drawer.actor);
    b.details(card);
    await wait(500);
    layout(b.drawer.sheet, 'card drawer');
    await press('Tick task');
    await wait(850);
    const ticked = raw.replace('[ ] Count roots', '[x] Count roots');
    check(read() === ticked, 'drawer toggle changes only one byte');
    await press('Edit');
    await wait(350);
    const sheet = b.drawer.sheet;
    layout(sheet, 'card form');
    check(!!find(b.drawer.actor, 'Copy') && !!find(b.drawer.actor, 'Edit table'), 'code and table in card');
    await press('Edit quote');
    sheet.field.set_selection(2, 8);
    await wait(300);
    await nearLine(sheet, 'card tools');
    await shot('card-editing');
    await press('B');
    await keys(29, 44, -44, -29);
    check(sheet.doc.text.includes('> Record results'), 'card undo');
    await keys(29, 42, 44, -44, -42, -29);
    check(sheet.doc.text.includes('> **Record** results'), 'card redo');
    await keys(1, -1);
    check(b.editing && !sheet.field, 'Escape closes card block first');
    await press('Edit blank');
    await keys(53, -53);
    await nearLine(sheet, 'card slash');
    await keys(1, -1);
    check(!sheet.bar && !!sheet.field, 'Escape closes card menu first');
    await keys(14, -14);
    St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, '> [bot · 2027-01-01 12:00] invalid');
    await wait(200);
    await keys(29, 47, -47, -29);
    check(!sheet.doc.text.includes('invalid') && b.drawer.actor.get_children().some(a =>
        a instanceof St.Label && a.visible && a.text.includes('reserved')), 'visible refusal of metadata');
    await press('Save');
    await wait(400);
    check(read() === ticked.replace('> Record', '> **Record**'), 'exact card bytes including comments and neighbour');
    b.closeCard();
    await wait(350);
    const labels = b.tiles.get(card.id).get_children().filter(a => a instanceof St.Label).map(a => a.text);
    check(labels.includes('Check the seedlings') && labels.includes('☑  1/1'), 'clean preview and fenced task excluded');
    await shot('card-face');
    for (const slash of [false, true]) {
        b.details(card);
        await wait(300);
        const drawer = b.drawer;
        if (!slash) {
            await press('Edit all');
            check(drawer.sheet.whole && drawer.sheet.field.text === drawer.sheet.doc.text,
                'card whole mode contains details only');
            await press('Blocks');
        }
        await press(slash ? 'Edit blank' : 'Edit paragraph');
        if (slash) await keys(53, -53);
        else drawer.sheet.field.set_selection(0, 5);
        await wait(250);
        const bar = drawer.sheet.bar;
        const name = slash ? 'slash menu' : 'toolbar';
        check(bar?.mapped && drawer.sheet.slash === slash, 'card ' + name + ' open');
        let removed = false, closed = false;
        bar?.connect('destroy', () => { removed = true; });
        drawer.actor.connect('destroy', () => { closed = true; });
        d.setSharing(true);
        await wait(350);
        check(d.state().hidden && !b.drawer && !b.tiles.size && removed && closed && !d.notes().sheet,
            'sharing removes drawer and ' + name);
        d.setSharing(false);
        await wait(350);
    }
}
