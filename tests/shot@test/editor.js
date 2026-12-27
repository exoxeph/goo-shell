import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import {pace} from './cost.js';

export async function editor({note, wait, shot, OUT}) {
    const d = globalThis.__deskwidgetsTest.dashboard;
    pace();         // unpaced, Venom's goo is drawn so often that the keys wait for it
    const root = OUT + '/synthetic';
    const path = 'notes/test.md';
    GLib.mkdir_with_parents(root + '/notes', 0o700);
    const start = '# Trial  \r\n\r\n- [ ] sample\r\n\r\nKeep 🌱  ';
    GLib.file_set_contents(root + '/' + path, start);
    const fixture = Gio.File.new_for_uri(import.meta.url).get_parent().get_child('answer.md');
    const answer = new TextDecoder().decode(fixture.load_contents(null)[1]);
    const check = (ok, what) => note((ok ? 'PASS ' : 'FAIL ') + what);
    const read = () => new TextDecoder().decode(GLib.file_get_contents(root + '/' + path)[1]);
    const [keyboard, pointer] = globalThis._shotTestDevices;
    async function keys(...codes) {
        for (const code of codes) {
            keyboard.notify_key(GLib.get_monotonic_time(), Math.abs(code),
                code > 0 ? Clutter.KeyState.PRESSED : Clutter.KeyState.RELEASED);
            await wait(65);
        }
        await wait(250);
    }
    function find(actor, name) {
        if (actor instanceof St.Button && (actor.label === name || actor.accessible_name === name)) return actor;
        for (const child of actor.get_children()) {
            const match = find(child, name);
            if (match) return match;
        }
        return null;
    }
    async function click(name, parent = d.notes().actor) {
        const actor = find(parent, name);
        if (!actor) throw Error('Missing ' + name);
        const [x, y] = actor.get_transformed_position();
        const [w, h] = actor.get_transformed_size();
        pointer.notify_absolute_motion(GLib.get_monotonic_time(), x + w / 2, y + h / 2);
        await wait(120);
        for (const state of [Clutter.ButtonState.PRESSED, Clutter.ButtonState.RELEASED]) {
            pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, state);
            await wait(150);
        }
    }
    async function nearLine(sheet, name) {
        // it comes when nothing else is to be done, and Venom's goo still moves
        for (let i = 0; i < 60 && !sheet.bar?.mapped; i++)
            await wait(50);
        const {bar, field, layer} = sheet;
        if (!bar?.mapped) return check(false, name + ' mapped');
        const [x, y] = bar.get_transformed_position();
        const [w, h] = bar.get_transformed_size();
        const [left, top] = layer.get_transformed_position();
        const r = field.get_cursor_rect();
        const line = field.get_transformed_position()[1] + r.origin.y;
        const above = line - y - h;
        const below = y - line - r.size.height;
        const gap = Math.max(above, below) / St.ThemeContext.get_for_stage(global.stage).scale_factor;
        check(gap >= 0 && gap <= 24 && x >= left && y >= top &&
            x + w <= left + layer.width + 1 && y + h <= top + layer.height + 1,
            name + ' inside sheet, gap ' + gap.toFixed(1) + ' logical px');
    }
    function layout(sheet, name) {
        const blocks = sheet.content.get_children();
        const boxes = blocks.map(b => b.get_allocation_box());
        check(boxes.length > 1 && boxes.every((b, i) => b.y2 > b.y1 && (!i || boxes[i - 1].y2 <= b.y1)),
            name + ' block allocations are disjoint');
        const spills = [];
        blocks.forEach((block, i) => {
            const [left, top] = block.get_transformed_position();
            const [width, height] = block.get_transformed_size();
            function inspect(actor) {
                if (!actor.visible) return;
                let [x, y] = actor.get_transformed_position();
                let [w, h] = actor.get_transformed_size();
                // A squeezed Clutter.Text can still paint every glyph below its allocation.
                if (actor instanceof Clutter.Text) {
                    const [dx, dy] = actor.get_layout_offsets();
                    const [ink] = actor.get_layout().get_pixel_extents();
                    const unit = actor.get_resource_scale();
                    x += dx + ink.x / unit;
                    y += dy + ink.y / unit;
                    w = ink.width / unit;
                    h = ink.height / unit;
                }
                if (x < left - 1 || y < top - 1 || x + w > left + width + 1 || y + h > top + height + 1)
                    spills.push(sheet.blocks[i].type + ' child ' + actor.constructor.name);
                actor.get_children().forEach(inspect);
            }
            block.get_children().forEach(inspect);
        });
        check(!spills.length, name + ' children inside blocks ' + spills.join(', '));
    }
    d.setNotesDir(root);
    try {
        d.open();
        await wait(1600);
        d.page(0);
        if (d.notes().host.active.coach) d.keyPress(Clutter.KEY_Return);
        const n = d.notes();
        n.select(path);
        await wait(500);
        await click('Tick task');
        await wait(850);
        const ticked = start.replace('[ ]', '[x]');
        check(read() === ticked, 'only checkbox byte changed');
        await click('Edit heading');
        await keys(30, -30); // A
        check(n.doc.text === ticked.replace('  \r', '  a\r'), 'typed at heading end');
        await shot('editor-editing');
        n.entry.clutter_text.set_selection(2, 7);
        await wait(350);
        check(!!find(n.actor, 'Highlight'), 'selection tools');
        await nearLine(n.sheet, 'toolbar');
        await shot('editor-toolbar');
        await click('B');
        check(n.doc.text.includes('**Trial**'), 'toolbar wraps selection');
        await click('Edit paragraph');
        await keys(29, 44, -44, -29); // Ctrl+Z
        check(n.doc.text === ticked.replace('  \r', '  a\r'), 'undo across blocks');
        await keys(29, 44, -44, -29);
        check(n.doc.text === ticked, 'undo typing');
        await click('Edit blank');
        await keys(53, -53);
        check(!!find(n.actor, 'Heading'), 'slash menu');
        await nearLine(n.sheet, 'slash menu');
        await shot('editor-slash');
        await keys(1, -1);
        check(d.isOpen() && n.entry?.get_text() === '/' && !n.sheet.bar && !find(n.actor, 'Heading'), 'Escape dismisses only menu');
        await keys(14, -14);
        St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, answer);
        await wait(250);
        await keys(29, 47, -47, -29); // Ctrl+V
        await wait(1050);
        check(read() === ticked.replace('\r\n\r\n', '\r\n' + answer + '\r\n'), 'paste preserves surrounding bytes');
        check(!!find(n.actor, 'Copy') && !!find(n.actor, 'Edit table'), 'paste split into blocks');
        await keys(1, -1);
        check(d.isOpen() && !n.entry, 'Escape closes block');
        n.sheet.view.get_vadjustment().value = 0;
        await wait(350);
        await shot('editor-answer');
        layout(n.sheet, 'answer');
        const width = n.sheet.layer.width;
        n.sheet.layer.margin_right = Math.round(width / 3);
        await wait(400);
        check(n.sheet.layer.width < width, 'narrower sheet allocated');
        layout(n.sheet, 'resized');
        await click('Aa');
        await wait(350);
        check(n.mono, 'mono enabled');
        layout(n.sheet, 'mono');
        const {editKeys} = await import('./edit-keys.js');
        await editKeys({d, root, keys, click, wait, find, check, note});
        n.select(path);
        const {cardSheet} = await import('./card-sheet.js');
        await cardSheet({d, root, wait, shot, click, keys, check, layout, nearLine, find});
    } finally {
        d.close();
    }
}
