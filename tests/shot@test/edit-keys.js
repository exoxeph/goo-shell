import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import Pango from 'gi://Pango';

export async function editKeys({d, root, keys, click, wait, find, check, note}) {
    const n = d.notes();
    let sequence = 0;
    async function open(text, index = 0) {
        const path = 'notes/edit-' + sequence++ + '.md';
        GLib.file_set_contents(root + '/' + path, text);
        n.select(path);
        if (index >= 0) n.sheet.draw(index);
        await wait(250);
        return n.sheet;
    }
    const ctrl = k => keys(29, k, -k, -29);
    const enter = () => keys(28, -28);
    for (const [line, next] of [['- test', '- '], ['9. test', '10. '], ['  - [x] test', '  - [ ] ']]) {
        await open(line);
        await enter();
        check(n.doc.text === line + '\n' + next, 'Enter continues ' + line);
        await enter();
        check(n.doc.text === line + '\n', 'Enter ends empty ' + next);
    }
    await open('test\r\n- second', 1);
    n.sheet.field.set_selection(0, 0);
    await keys(14, -14);
    check(n.doc.text === 'test- second' && n.sheet.field.cursor_position === 4, 'Backspace joins at CRLF');
    await ctrl(44);
    check(n.doc.text === 'test\r\n- second', 'undo merge');
    await open('');
    await keys(53, -53);
    await click('Task');
    check(n.doc.text === '- [ ] ' && !n.sheet.bar, 'slash command inserts checklist');

    const sheet = await open('value');
    for (const [key, result] of [[48, '**value**'], [23, '*value*'], ['Highlight', '==value=='],
        ['Highlight #77dfae', '<mark style="background-color:#77dfae">value</mark>'],
        ['</>', '`value`'], ['Link', '[value](https://example.invalid)']]) {
        sheet.field.set_selection(0, 5);
        await wait(200);
        if (typeof key === 'number') await ctrl(key);
        else await click(key);
        if (key === 'Link') {
            const entry = sheet.bar.get_last_child().get_first_child();
            entry.set_text('https://example.invalid');
            await wait(150);
            await click('Apply');
        }
        check(n.doc.text === result, 'wrote ' + result);
        await ctrl(44);
        check(n.doc.text === 'value', 'undo ' + key);
        if (key === 48) {
            await keys(29, 42, 44, -44, -42, -29);
            check(n.doc.text === result, 'Ctrl+Shift+Z redoes bold');
            await ctrl(44);
        }
    }

    const paragraph = 'Select these words in the middle.';
    await open(paragraph, -1);
    const pointer = globalThis._shotTestDevices[1];
    async function drag(from, to) {
        const field = find(n.actor, 'Edit paragraph').get_child().get_first_child().clutter_text;
        const [x, y] = field.get_transformed_position();
        const [dx, dy] = field.get_layout_offsets();
        async function move(i) {
            const r = field.get_layout().index_to_pos(i);
            // a text is laid out in the screen's own pixels, also where GNOME counts in larger ones
            const unit = Pango.SCALE * field.get_resource_scale();
            pointer.notify_absolute_motion(GLib.get_monotonic_time(), x + dx + r.x / unit + 1,
                y + dy + (r.y + r.height / 2) / unit);
            await wait(100);
        }
        await move(from);
        pointer.notify_button(GLib.get_monotonic_time(), 1, Clutter.ButtonState.PRESSED);
        await wait(100);
        // a hand passes through what is between
        for (let i = from; i !== to; i += Math.sign(to - from))
            await move(i);
        await move(to);
        pointer.notify_button(GLib.get_monotonic_time(), 1, Clutter.ButtonState.RELEASED);
        await wait(250);
    }
    await drag(7, 7);
    check(n.sheet.field?.cursor_position === 7, 'click sets mid-paragraph caret');
    await keys(1, -1);
    await drag(7, 18);
    check(n.sheet.field?.get_selection() === 'these words', 'drag selects rendered text: ' + n.sheet.field?.get_selection() + ' ' + n.sheet.field?.cursor_position + ' ' + n.sheet.field?.selection_bound);

    const raw = '# Sample  \r\n\r\n- 🌱\n- <span style="color:#aa44ff">test</span>  \n';
    const all = await open(raw);
    await ctrl(30);
    check(!all.whole && all.field.get_selection() === '# Sample  ', 'first Ctrl+A selects one block');
    await ctrl(30);
    await ctrl(46);
    const copied = await new Promise(done => St.Clipboard.get_default().get_text(
        St.ClipboardType.CLIPBOARD, (_, text) => done(text)));
    check(all.whole && copied === raw, 'second Ctrl+A copies exact source');
    await keys(14, -14);
    check(all.whole && n.doc.text === '', 'delete across blocks');
    await ctrl(44);
    check(all.whole && n.doc.text === raw, 'whole-note undo restores bytes');
    await keys(1, -1);
    check(!all.whole && !all.field, 'Escape restores blocks');
    await click('Edit all');
    all.field.set_selection(2, 8);
    await keys(30, -30);
    await click('Blocks');
    check(!all.whole && n.doc.text === raw.replace('Sample', 'a'), 'whole-note edit preserves other bytes');

    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    GLib.file_set_contents(root + '/notes/pixel.png', GLib.base64_decode(png));
    const media = await open('![Local](pixel.png)\n\n![Remote](https://example.invalid/pixel.png)\n\n' +
        '```js\nfunction test() {\n    return 1;\n}\n```', -1);
    const descendants = a => [a, ...a.get_children().flatMap(descendants)];
    const children = descendants(media.content);
    check(children.filter(a => a.has_style_class_name?.('md-picture')).length === 1 && !!find(n.actor, '↗ Remote'),
        'one local picture, remote stays a link');
    const sample = children.find(a => a instanceof St.Label && a.text.includes('function test'));
    const attrs = sample?.clutter_text.get_layout().get_attributes()?.to_string() ?? '';
    check(attrs.includes('3 11 foreground') && attrs.includes('25 31 foreground') && !attrs.includes('#000000000000'),
        'function and return colours');

    const large = await open(Array.from({length: 300}, (_, i) => '- Line ' + i).join('\n'), 150);
    // Venom's goo has just brought it, and is given the time to come to rest
    const flood = globalThis.__parasiteTest?._parts.find(part => part.name === 'flood');
    for (let i = 0; i < 80 && flood?._clock?.is_playing(); i++)
        await wait(50);
    const first = large.content.get_first_child();
    let start, elapsed;
    const heard = large.field.connect('captured-event', (_, event) => {
        if (event.type() === Clutter.EventType.KEY_PRESS)
            start = GLib.get_monotonic_time();
        return false;
    });
    // The editor queued its styling idle before this text-changed listener.
    large.field.connect('text-changed', () => {
        GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            elapsed = (GLib.get_monotonic_time() - start) / 1000;
            return GLib.SOURCE_REMOVE;
        });
    });
    await keys(30, -30);
    large.field.disconnect(heard);
    note('300-line note, key press through deferred styling ' + elapsed?.toFixed(2) + ' ms');
    // 16 of its own, and the frame it may have to wait for (pace)
    check(elapsed <= 40 && first === large.content.get_first_child() && n.doc.text.includes('Line 150a'),
        'one key stays within 40 ms and keeps sibling blocks');
}
