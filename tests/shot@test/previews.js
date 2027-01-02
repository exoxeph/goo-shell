// SPDX-License-Identifier: GPL-3.0-or-later
// The wallpaper picker's little drawings: in the right place, nothing cut off, and the same after a switch to a wallpaper with the pods on the other side.

export async function previews({note, wait, shot}) {
    const {looks, widgets: host} = globalThis.__deskwidgetsTest, {picker} = looks, {grid} = host;
    const check = (ok, name) => note((ok ? 'PASS ' : 'FAIL ') + name), until = async (fn, ms) => {
        for (let t = 0; t < ms && !fn(); t += 100)
            await wait(100);
    };
    const settled = async () => (await until(() => host.ready && !host.changing, 8000), wait(1500));
    const go = async path => (looks.apply(path).catch(e => note('FAIL apply ' + e.message)), await wait(2500), settled());
    await settled();
    host.preferences.set_boolean('widgets-everywhere', false);
    const first = looks.current, second = (await looks.list()).find(w => w.path !== first).path;
    looks.remember(second, {skin: 'terminal', pods: true, side: 'right'});
    looks.setLook({skin: 'stealth', pods: true, side: 'left'});
    await settled();
    [...host.live.keys()].forEach(id => host.remove(id));
    for (const type of ['focus', 'focus', 'clock', 'bed'])
        host.add(host.catalog.get(type), 'small', {});
    await settled();
    await host.order.run('right');
    await wait(1800);
    // the cards come one by one, in any order
    const places = boxes => JSON.stringify([...boxes].sort((a, b) => a[1] - b[1] || a[0] - b[0])), seen = places(grid.outline());
    await go(second);
    check(places(looks.outline(first)) === seen, `left behind as it was: ${seen} ${places(looks.outline(first))}`);
    await go(first);
    await until(() => places(grid.outline()) === seen, 4000);
    check(places(grid.outline()) === seen, `and back in the same places: ${places(grid.outline())}`);

    picker.open();
    await until(() => picker.cards?.length > 1, 8000);
    await wait(1500);
    let drawn = 0;
    const off = picker.cards.filter(({path, image, widgets}) => {
        const [left, top] = image.get_transformed_position(), [width, height] = image.get_transformed_size(), boxes = looks.outline(path);
        drawn += boxes.length;
        return widgets.get_n_children() !== boxes.length || widgets.get_children().some((a, i) => {
            const [x, y] = a.get_transformed_position();
            return Math.abs(x - left - boxes[i][0] * width) > 1.5 || Math.abs(y - top - boxes[i][1] * height) > 1.5;
        });
    });
    check(drawn > 3 && !off.length, `${drawn} drawings where the widgets are, ${off.length} of ${picker.cards.length} previews wrong`);
    const span = a => [a.get_transformed_position()[1], a.get_transformed_position()[1] + a.get_transformed_size()[1]].map(Math.round);
    const [top, bottom] = span(picker.cards[0].actor), [from, to] = span(picker.scroller), box = picker.page.box, last = span(box.get_last_child())[1];
    check(top >= from + 6 * picker.scale && bottom <= to - 6 * picker.scale, `previews ${top} to ${bottom} in a strip from ${from} to ${to}`);
    check(last <= span(box)[1] - 12 * picker.scale, `the last line ends at ${last}, the panel at ${span(box)[1]}`);
    await shot('previews');
    picker.close();
}
