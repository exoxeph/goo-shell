// SPDX-License-Identifier: GPL-3.0-or-later
// Venom's desktop pods, with what touches files and names: sorted ones without a name, rename, trash and Undo, also for a file
// that lies there by itself, a file for another app, a loose one that got company in Lite, and the question at the first start.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {start} from './sacs.js';

const read = path => new TextDecoder().decode(GLib.file_get_contents(path)[1]);

async function begin(test, setup) {
    const it = await start(test, 'venom', setup), {wait} = test, {box, click, rests} = it, home = GLib.get_home_dir();
    const [keys] = globalThis._shotTestDevices, now = () => GLib.get_monotonic_time();
    // where the program last said that this button or file is, in the window of that pod
    const at = (id, name) => {
        const line = read(`${GLib.getenv('SHOT_OUT')}/shell.log`).split('\n').findLast(l => /^PODS at /.test(l) && l.split(' ').slice(4).join(' ') === name);
        if (!line || !box(id))
            throw Error(`not on screen: ${name} in ${id}, there are ${it.wins()}`);
        const [x, y] = line.split(' ').slice(2, 4).map(Number);
        return [box(id)[0] + x, box(id)[1] + y];
    };
    const push = async (id, name, button) => {
        await click(at(id, name), button);
        await wait(1500);
    };
    const key = async (sym, held) => {
        if (held)
            keys.notify_keyval(now(), held, Clutter.KeyState.PRESSED);
        keys.notify_keyval(now(), sym, Clutter.KeyState.PRESSED);
        keys.notify_keyval(now(), sym, Clutter.KeyState.RELEASED);
        if (held)
            keys.notify_keyval(now(), held, Clutter.KeyState.RELEASED);
        await wait(60);
    };
    return {...it, at, push, key, menu: (id, name) => push(id, name, Clutter.BUTTON_SECONDARY),
        type: async word => {
            for (const c of word)
                await key(c.charCodeAt(0));
        },
        enter: async () => {
            await key(Clutter.KEY_Return);
            await wait(1700);
        },
        open: async id => {
            await click(it.empty);
            await rests();
            await click(it.lobe(id));
            await rests();
            await wait(1100);
        },
        all: () => JSON.parse(read(`${GLib.get_user_config_dir()}/goo-shell/pods.json`)),
        has: name => GLib.file_test(`${home}/${name}`, GLib.FileTest.EXISTS)};
}

const sorted = (pods, uri) => ({seen: ['agenda.txt', 'report.pdf', 'budget.ods', 'slides.odp', 'plans.md', 'photo.jpg', 'poster.svg'].map(uri), pods: [
    {id: 'desktop-documents', kind: 'collection', name: '', takes: 'documents', items: ['report.pdf', 'budget.ods', 'slides.odp', 'plans.md'].map(uri)},
    {id: 'desktop-pictures', kind: 'collection', name: '', takes: 'pictures', items: [uri('photo.jpg')], at: [1200, 160]},
    {id: 'one', kind: 'collection', name: '', loose: true, items: [uri('agenda.txt')], at: [640, 260]},
    {id: 'two', kind: 'collection', name: '', loose: true, items: [uri('poster.svg')], at: [640, 500]},
    pods[2]]});

export async function edit(test) {
    const {wait, shot} = test, it = await begin(test, sorted);
    const {check, push, menu, type, enter, open, key, has, all, pod, uri, box, doc, rests, press, glide, release, lobe, click, empty} = it;
    await shot('1-sorted');
    // pods that were sorted by themselves, and have no name yet
    await open('desktop-documents');
    await shot('2-open');
    await click(empty);
    await rests();
    await press(lobe('desktop-documents'));
    await glide(lobe('desktop-documents'), [420, 640], 14);
    await wait(150);
    await shot('3-carried');
    await glide([420, 640], lobe('desktop-documents'), 14);
    release();
    await rests();
    // its name
    await open('desktop-documents');
    await click([box('desktop-documents')[0] + 40, box('desktop-documents')[1] + 20], Clutter.BUTTON_SECONDARY);
    await wait(1300);
    await push('desktop-documents', 'Rename');
    await type('Work');
    await enter();
    check(pod('desktop-documents').name === 'Work' && pod('desktop-documents').takes === 'documents', `a pod gets a name: ${pod('desktop-documents').name}`);
    // files in a pod
    await open('desktop-documents');
    await menu('desktop-documents', 'plans.md');
    await push('desktop-documents', 'Rename');
    await shot('4-rename');
    await type('report');
    await key(Clutter.KEY_a, Clutter.KEY_Control_L);
    await type('report.pdf');
    await enter();
    await shot('5-taken');
    check(has('Desktop/plans.md') && read(`${GLib.get_home_dir()}/Desktop/report.pdf`) === 'fixture report.pdf', 'a taken name is refused, nothing overwritten');
    await key(Clutter.KEY_a, Clutter.KEY_Control_L);
    await type('minutes.md');
    await enter();
    await wait(1200);
    check(has('Desktop/minutes.md') && !has('Desktop/plans.md') && pod('desktop-documents').items[3] === uri('minutes.md') && all().seen.includes(uri('minutes.md')) && doc().length === 5, 'a file is renamed, and keeps its place');
    await menu('desktop-documents', 'minutes.md');
    await push('desktop-documents', 'Move to Trash');
    await wait(1200);
    await shot('6-trashed');
    check(!has('Desktop/minutes.md') && has('.local/share/Trash/files/minutes.md') && pod('desktop-documents').items.length === 3, 'a file goes to the Trash');
    await push('desktop-documents', 'Undo');
    await wait(1200);
    check(has('Desktop/minutes.md') && pod('desktop-documents').items[3] === uri('minutes.md'), 'and comes back');
}

/** The same with files that lie there by themselves. */
export async function loose(test) {
    const {wait, shot} = test, it = await begin(test, sorted), {check, push, menu, type, enter, key, has, pod, uri, box, wins, doc, rests} = it;
    await menu('one', 'agenda.txt');
    await push('one', 'Rename');
    await shot('7-loose-rename');
    await type('report');
    await key(Clutter.KEY_a, Clutter.KEY_Control_L);
    await type('report.pdf');
    await enter();
    check(has('Desktop/agenda.txt'), 'loose: a taken name is refused');
    await key(Clutter.KEY_a, Clutter.KEY_Control_L);
    await type('list.txt');
    await enter();
    await wait(1200);
    check(has('Desktop/list.txt') && !has('Desktop/agenda.txt') && pod('one').items[0] === uri('list.txt') && pod('one').loose, 'loose: renamed');
    await shot('8-loose-renamed');
    await menu('one', 'list.txt');
    await push('one', 'Move to Trash');
    await wait(1200);
    await shot('9-loose-trashed');
    check(!has('Desktop/list.txt') && has('.local/share/Trash/files/list.txt') && !doc().some(p => p.items?.includes(uri('list.txt'))), 'loose: in the Trash');
    await push('one', 'Undo');
    await wait(1200);
    await shot('10-loose-back');
    check(has('Desktop/list.txt') && pod('one')?.items[0] === uri('list.txt') && pod('one').loose && pod('one').at.join() === '640,260', `loose: Undo puts it back where it lay: ${JSON.stringify(pod('one'))}`);
    // the Trash does not take it: say so, and keep it
    const desk = `${GLib.get_home_dir()}/Desktop`;
    GLib.spawn_command_line_sync(`chmod 555 ${desk}`);
    await wait(7000);
    await menu('two', 'poster.svg');
    await push('two', 'Move to Trash');
    await wait(1500);
    await shot('11-loose-refused');
    check(has('Desktop/poster.svg') && pod('two')?.items.length === 1 && box('two')[2] > 98, `loose: a refused one stays, and says why: ${box('two')}`);
    GLib.spawn_command_line_sync(`chmod 755 ${desk}`);
    await wait(12500);
    check(box('two')?.[2] === 98, `the message goes by itself: ${box('two')}`);
    // trashed and left alone: nothing stays behind
    await menu('two', 'poster.svg');
    await push('two', 'Move to Trash');
    await wait(16500);
    await rests();
    check(!has('Desktop/poster.svg') && !pod('two') && !wins().includes('Desk Pod two') && !it.layers().length, `loose: gone, with its message: ${wins()}`);
}

/** A file for another app, new pods, no room to save, and Lite in between. */
export async function other(test) {
    const {wait, shot} = test, it = await begin(test, sorted), {check, push, type, enter, open, pod, uri, box, wins, doc, rests, press, glide, release, click, empty, drag} = it;
    const got = `${GLib.get_user_config_dir()}/caught`, app = Gio.Subprocess.new(['gjs', '-m', Gio.File.new_for_uri(import.meta.url).get_parent().get_child('catcher.js').get_path(), got], 0);
    const other = () => global.get_window_actors().find(a => a.meta_window.get_title() === 'Catcher')?.meta_window;
    await it.until(other);
    await wait(900);
    other().move_frame(true, 700 * it.s, 700 * it.s);
    await wait(500);
    const was = JSON.stringify(doc()), a = it.pods().area(), r = other().get_frame_rect(), into = [(r.x + r.width / 2 - a.x) / it.s, (r.y + r.height / 2 - a.y) / it.s];
    const photo = [box('desktop-pictures')[0] + 60, box('desktop-pictures')[1] + 75];
    await press(photo);
    await glide(photo, into, 30);
    await wait(300);
    await shot('12-other-app');
    release();
    await wait(1200);
    check(GLib.file_test(got, GLib.FileTest.EXISTS) && read(got) === uri('photo.jpg') && JSON.stringify(doc()) === was, 'another app gets the file, the pod keeps it');
    app.force_exit();
    await wait(500);
    // a pod from the plus, and gone again
    await click(empty);
    await rests();
    const last = doc().filter(p => !p.at).length, area = it.pods().area();
    const {layout} = await import(it.pods().dir.get_child('folds.js').get_uri());
    await click([8, layout(area.height / it.s, last, 0, -1).find(row => row.i === last).y]);
    await rests();
    await wait(1100);
    await shot('13-new');
    await push('+', 'Collection');
    await type('Later');
    await enter();
    await rests();
    const made = doc().at(-1);
    check(made.name === 'Later' && !wins().includes('Desk Pod +'), `a new pod: ${JSON.stringify(made)}`);
    await open(made.id);
    await click([box(made.id)[0] + 40, box(made.id)[1] + 20], Clutter.BUTTON_SECONDARY);
    await wait(1300);
    await push(made.id, 'Remove pod');
    await push(made.id, 'Remove pod');
    await rests();
    check(!pod(made.id) && !wins().includes(`Desk Pod ${made.id}`), 'and removed');
    // what cannot be saved is told, and nothing moves
    const dir = `${GLib.get_user_config_dir()}/goo-shell`, before = JSON.stringify(doc()), [px, py] = box('desktop-pictures');
    GLib.spawn_command_line_sync(`chmod 555 ${dir}`);
    await drag([px + 60, py + 16], [900, 620], 16);
    await wait(600);
    await rests();
    await shot('14-not-saved');
    check(JSON.stringify(doc()) === before && Math.abs(box('desktop-pictures')[0] - px) < 2, `not saved, so it goes back: ${box('desktop-pictures')}`);
    GLib.spawn_command_line_sync(`chmod 755 ${dir}`);
    // one more file laid on a loose one in Lite: a pod in Venom
    const settings = globalThis.__parasiteTest._settings;
    settings.set_string('style', 'lite');
    await wait(3500);
    const lite = id => layout(area.height / it.s, doc().length, 0, -1).find(row => row.i === doc().findIndex(p => p.id === id)).y;
    await click([16, lite('desktop-pictures')]);
    await wait(2200);
    await shot('15-lite');
    const rows = layout(area.height / it.s, doc().length, 0, doc().findIndex(p => p.id === 'desktop-pictures'));
    const tile = [66, rows.find(row => row.i === doc().findIndex(p => p.id === 'desktop-pictures')).y - 129 + 85];
    const target = rows.find(row => row.i === doc().findIndex(p => p.id === 'one'));
    await press(tile);
    await glide(tile, [20, target.y], 24);
    await wait(250);
    release();
    await wait(1200);
    check(pod('one').items.length === 2 && !pod('one').loose, `company in Lite makes it a pod: ${JSON.stringify(pod('one'))}`);
    settings.set_string('style', 'venom');
    await wait(4000);
    check(box('one')?.[2] === 214, `and it is one in Venom: ${box('one')}`);
    await shot('16-venom');
}

export async function first(test) {
    const {wait, shot} = test, it = await begin(test, () => null), {check, all, push, wins, rests, type, enter, click, lobe, empty, pods} = it;
    await wait(1500);
    await shot('1-asked');
    check(all().review === true && wins().length === 1, `asked at the first start: ${wins()}`);
    const id = all().pods.find(p => p.takes).id;
    await push(id, 'Customise');
    await shot('2-name');
    await type('Mine');
    await enter();
    await rests();
    check(!all().review && all().pods.find(p => p.id === id).name === 'Mine' && !wins().length, `named, and not asked again: ${JSON.stringify(all().pods.find(p => p.id === id))} ${wins()}`);
    // not answered, and it already stands on the desktop: nothing is asked over it
    GLib.file_set_contents(`${GLib.get_user_config_dir()}/goo-shell/pods.json`, JSON.stringify({...all(), review: true, pods: all().pods.map((p, i) => (p.takes ? {...p, at: [400 + 260 * i, 200]} : p))}));
    pods().again();
    await wait(4500);
    await shot('3-all-off');
    check(!all().review, 'all of them pulled off already: not asked');
    await click(lobe(all().pods.find(p => !p.at).id));
    await rests();
    check(wins().length === all().pods.filter(p => p.at).length + 1, `and it works: ${wins()}`);
    await click(empty);
}
