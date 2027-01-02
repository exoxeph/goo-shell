import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import St from 'gi://St';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as folds from './folds.js';
import * as slim from './slim-shape.js';
import {append} from './log.js';

const wait = ms => new Promise(resolve => GLib.timeout_add(0, ms, () => {
    resolve();
    return GLib.SOURCE_REMOVE;
}));
const read = path => new TextDecoder().decode(GLib.file_get_contents(path)[1]);
const out = GLib.getenv('SHOT_OUT');
const [look, side] = (GLib.getenv('PODS_LOOK') ?? '').split(','), shape = slim.SHAPES[look], right = side === 'right';
const layout = (height, n, offset = 0, open = -1) => shape ? slim.layout(shape, height, n, offset).rows : folds.layout(height, n, offset, open);
const capacity = (height, n) => shape ? slim.capacity(shape, height, n) : folds.capacity(height, n);
const log = out + '/log.txt';
const check = (ok, name) => append(log, (ok ? 'PASS ' : 'FAIL ') + name);

async function shot(name) {
    const stream = Gio.File.new_for_path(out + '/' + name + '.png').replace(null, false, 0, null);
    await new Promise((resolve, reject) => new Shell.Screenshot().screenshot(false, stream, (s, r) => {
        try {
            s.screenshot_finish(r);
            resolve();
        } catch (e) { reject(e); }
    }));
    stream.close(null);
}

async function until(fn) {
    for (let i = 0; i < 100; i++) {
        const value = fn();
        if (value) return value;
        await wait(100);
    }
    throw Error('timed out waiting for ' + fn);
}

export default class Driver extends Extension {
    enable() {
        // GNOME stops and starts later extensions when an earlier one goes off
        if (!out || globalThis._podsTest) return;
        globalThis._podsTest = true;
        this.run().catch(e => append(log, 'FAIL ' + e.message + '\n' + e.stack))
            .finally(() => global.context.terminate());
    }

    disable() {
        this.peer?.force_exit();
    }

    async run() {
        const find = title => global.get_window_actors().map(a => a.meta_window)
            .find(w => w?.get_title() === title);
        await until(() => !Main.layoutManager._startingUp);
        Main.overview.hide();
        const win = await until(() => find('Desk Pods'));
        await wait(1100);
        const k = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        if (GLib.getenv('PODS_EDIT')) {
            const {edit} = await import('./edit.js');
            return edit({win, k, out, wait, read, check, shot, note: text => append(log, text)});
        }
        if (GLib.getenv('PODS_FIRST')) {
            const file = GLib.get_user_config_dir() + '/goo-shell/pods.json';
            const doc = () => JSON.parse(read(file));
            await wait(2500);
            await shot('first-ask');
            const d = doc();
            check(d.review === true && d.pods.filter(p => p.takes).map(p => p.takes).join() ===
                'apps,folders,pictures,documents,other' && d.pods.every(p => !p.takes || p.name === ''), 'sorted');
            GLib.file_set_contents(GLib.get_home_dir() + '/Desktop/late.png', 'x');
            await wait(2500);
            check(doc().pods.find(p => p.takes === 'pictures').items.some(u => u.endsWith('/late.png')), 'new-file-sorted');
            await shot('first-after');
            const vp = Clutter.get_default_backend?.() ?? global.stage.get_context().get_backend();
            const mouse = vp.get_default_seat().create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
            const tap = async (x, y) => {
                mouse.notify_absolute_motion(GLib.get_monotonic_time(), x * k, y * k);
                await wait(120);
                mouse.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
                await wait(50);
                mouse.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
                await wait(1300);
            };
            mouse.notify_absolute_motion(GLib.get_monotonic_time(), 700 * k, 600 * k);
            await wait(600);
            await tap(113, 275);                       // Customise
            await shot('first-customise');
            check(doc().review === undefined && doc().pods.length === 7, 'customise');
            await tap(700, 600);                       // click away
            await wait(300);
            const area = win.get_frame_rect();
            const apps = layout(area.height / k, 7, 0)[0];
            await tap(area.x / k + 16, area.y / k + apps.y);
            await shot('first-apps');
            // drag the app from its pod onto the folders pod
            const at = (x, y) => mouse.notify_absolute_motion(GLib.get_monotonic_time(), x * k, y * k);
            const btn = state => mouse.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, state);
            at(66, 260);
            await wait(300);
            btn(Clutter.ButtonState.PRESSED);
            for (let i = 1; i <= 25; i++) {
                at(66 - 36 * i / 25, 260 + 235 * i / 25);
                await wait(22);
            }
            await wait(150);
            btn(Clutter.ButtonState.RELEASED);
            await wait(1200);
            const has = kind => doc().pods.find(p => p.takes === kind).items.some(u => u.endsWith('/fixture.desktop'));
            append(log, `now in apps=${has('apps')} folders=${has('folders')}`);
            check(!has('apps') && has('folders'), 'move-between-pods');
            await shot('first-moved');
            return;
        }
        const a = win.get_frame_rect();
        const height = a.height / k;
        const area = Main.layoutManager.getWorkAreaForMonitor(Main.layoutManager.primaryIndex);
        check(win.get_window_type() === Meta.WindowType.DESKTOP && win.is_skip_taskbar() &&
            (right ? a.x + a.width === area.x + area.width : a.x === area.x) && a.y === area.y && a.height === area.height, 'desktop-type');
        append(log, `scale ${k} window ${a.width}x${a.height}`);
        const home = GLib.get_home_dir();
        const config = () => JSON.parse(read(GLib.get_user_config_dir() + '/goo-shell/pods.json')).pods;
        const backend = Clutter.get_default_backend?.() ?? global.stage.get_context().get_backend();
        const seat = backend.get_default_seat();
        const pointer = seat.create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        const keyboard = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
        const now = GLib.get_monotonic_time;
        // GNOME 51 ignores a new device at first
        pointer.notify_absolute_motion(now(), 700, 5);
        keyboard.notify_keyval(now(), Clutter.KEY_Shift_L, Clutter.KeyState.PRESSED);
        await wait(50);
        keyboard.notify_keyval(now(), Clutter.KEY_Shift_L, Clutter.KeyState.RELEASED);
        await wait(2500);
        const move = ([x, y]) => pointer.notify_absolute_motion(now(), x, y);
        const button = state => pointer.notify_button(now(), Clutter.BUTTON_PRIMARY, state);
        async function click(at) {
            move(at);
            await wait(90);
            button(Clutter.ButtonState.PRESSED);
            await wait(50);
            button(Clutter.ButtonState.RELEASED);
        }
        async function drag(from, to) {
            move(from);
            await wait(140);
            button(Clutter.ButtonState.PRESSED);
            try {
                for (let i = 1; i <= 25; i++) {
                    move(from.map((n, j) => n + (to[j] - n) * i / 25));
                    await wait(22);
                }
                await wait(120);
            } finally {
                button(Clutter.ButtonState.RELEASED);
            }
            await wait(850);
        }
        const rows = (n, offset = 0, open = -1) => layout(height, n, offset, open);
        const at = r => [right ? a.x + a.width - 16 * k : a.x + 16 * k, a.y + r.y * k];
        const desktop = at(rows(3)[0]);
        if (GLib.getenv('PODS_FILM')) { // stills of one pod opening, at growing delays
            for (const t of [0, 40, 100, 180, 300, 800]) {
                await click(desktop);
                await wait(t);
                await shot('film-' + t);
                keyboard.notify_keyval(now(), Clutter.KEY_Escape, Clutter.KeyState.PRESSED);
                keyboard.notify_keyval(now() + 1000, Clutter.KEY_Escape, Clutter.KeyState.RELEASED);
                await wait(1200);
            }
            move(at(rows(3)[1]));
            await wait(1200);
            await shot('name-hover');
            move([800 * k, 620 * k]);
            await wait(1200);
            await shot('name-rest');
            return;
        }
        // the other app is already there, as it would be on a real desktop
        this.peer = Gio.Subprocess.new(['gjs', '-m', this.path + '/peer.js'], Gio.SubprocessFlags.NONE);
        const peer = await until(() => find('Pods peer'));
        peer.move_frame(true, 720 * k, 240 * k);
        await wait(600);
        move([800 * k, 620 * k]);
        await wait(700);
        await shot('closed');
        if (GLib.getenv('PODS_WEAR')) {     // another look while something is going on
            const text = () => read(out + '/shell.log'), width = () => win.get_frame_rect().width / k, wide = id => slim.across(slim.SHAPES[id]);
            const place = (id, i, end = 'left') => [end === 'right' ? area.x + area.width - 16 * k : a.x + 16 * k, a.y + slim.layout(slim.SHAPES[id], height, 3, 0).rows[i].y * k];
            const count = () => text().split('PODS open desktop').length;
            await click(desktop);
            await wait(900);
            globalThis._wear({skin: 'terminal'});
            await wait(1200);
            check(width() === wide('terminal'), `another look with a pod open: ${width()} wide`);
            await shot('wear-terminal');
            await click(place('terminal', 0));
            await wait(900);
            await shot('wear-terminal-open');
            const first = slim.beside(slim.SHAPES.terminal, height, slim.layout(slim.SHAPES.terminal, height, 3, 0).rows[0].y);
            move([a.x + (first.x + 58) * k, a.y + (first.y + 72) * k]);
            await wait(150);
            button(Clutter.ButtonState.PRESSED);
            for (let i = 0; i < 12; i++) {
                move([a.x + (first.x + 58 + 20 * i) * k, a.y + (first.y + 72 + 8 * i) * k]);
                await wait(25);
            }
            globalThis._wear({skin: 'stealth'});
            await wait(700);
            check(width() === wide('terminal'), 'it waits for a file that is dragged');
            const b = peer.get_frame_rect(), had = (read(log).match(/received/g) ?? []).length;
            for (let i = 0; i <= 12; i++) {
                move([b.x + b.width / 2 - 5 + i, b.y + b.height / 2]);
                await wait(25);
            }
            button(Clutter.ButtonState.RELEASED);
            await wait(1800);
            check((read(log).match(/received/g) ?? []).length === had + 1 && width() === wide('stealth'), `the file arrives, then it changes: ${width()} wide`);
            globalThis._wear({skin: 'stealth', side: 'right'});
            await wait(1200);
            const r = win.get_frame_rect();
            check(r.x + r.width === area.x + area.width, 'at the right');
            let was = count();
            await click(place('stealth', 0, 'right'));
            await wait(1000);
            check(count() === was + 1, 'and opens there');
            await shot('wear-right');
            await click([700 * k, 600 * k]);
            await wait(800);
            globalThis._wear({skin: 'stealth', pods: false});
            await wait(1200);
            was = count();
            await click(place('stealth', 0));
            await wait(800);
            check(count() === was, 'hidden: nothing there takes the click');
            await shot('wear-off');
            globalThis._wear({});
            await wait(1200);
            await click(desktop);
            await wait(900);
            check(count() === was + 1 && width() === 460, 'Original again');
            await shot('wear-original');
            return;
        }
        const samples = () => read(out + '/shell.log').match(/PODS frames \d+ snapshots \d+/g) || [];
        const before = samples();
        await wait(1700);
        const after = samples();
        check(before.length && /snapshots [1-9]/.test(before.at(-1)) &&
            after.length >= before.length + 2 && before.at(-1) === after.at(-1), 'at-rest');
        move(desktop);
        await wait(380);
        await shot('hover');
        await click(desktop);
        await wait(165);
        await shot('mid-opening');
        await wait(1300);
        const pid = win.get_pid();
        append(log, 'memory ' + (read(`/proc/${pid}/status`).match(/VmRSS:\s+(\d+)/)?.[1] / 1024).toFixed(0) + ' MB');
        append(log, 'shared-fair ' + (read(`/proc/${pid}/smaps_rollup`).match(/^Pss:\s+(\d+)/m)?.[1] / 1024).toFixed(0) + ' MB');
        await shot('open');
        check(read(out + '/shell.log').includes('PODS open desktop'), 'open');

        const b = peer.get_frame_rect();
        const center = [b.x + b.width / 2, b.y + b.height / 2];
        const first = rows(3, 0, 0)[0], box = shape && slim.beside(shape, height, first.y);
        const tile = box ? [(right ? 0 : box.x) + 58, box.y + (look === 'terminal' ? 72 : 118)] : [64, first.y - 25];
        await drag(tile.map((v, i) => [a.x, a.y][i] + v * k), center);
        check(read(log).includes('received ' + home + '/Desktop/'), 'drag-out');
        await click(center);
        await wait(1350);
        check(read(out + '/shell.log').includes('PODS closed'), 'outside-click');
        const opened = () => read(out + '/shell.log').split('PODS open desktop').length;
        const was = opened();
        await click(desktop);
        await wait(1500);
        check(opened() === was + 1, 'click-after-drag');
        await click(center);
        await wait(1350);
        await drag(center, at(rows(3).at(-1)));
        const uri = name => Gio.File.new_for_path(home + '/Downloads/' + name).get_uri();
        await drag(center, at(rows(4)[3]));
        const p = config()[3];
        check(p?.kind === 'collection' && p.items.includes(uri('notes.txt')) &&
            p.items.includes(uri('other file.txt')), 'collection-drop');

        const many = Math.max(15, capacity(height, 99) + 2);
        for (let n = 4; n < many; n++) {
            const offset = n - capacity(height, n);
            await drag(center, at(rows(n, offset).at(-1)));
            if (config().length !== n + 1) throw Error('drop onto + at ' + n);
        }
        this.peer.force_exit();
        this.peer = null;
        const last = many - capacity(height, many);
        move([720 * k, 600 * k]);
        await wait(850);
        check(config().length === many && last > 0, 'folded');
        await shot('folded');
        const start = read(out + '/shell.log').length;
        await click(at(rows(many, last).find(r => r.i === last - 1)));
        await wait(1250);
        check(read(out + '/shell.log').slice(start).includes('PODS offset ' + (last - 1) + '\n'), 'scrolled');
        await shot('scrolled');
        await click(at(rows(many, last - 1).at(-1)));
        await wait(1300);
        await shot('create-menu');
        keyboard.notify_keyval(now(), Clutter.KEY_Escape, Clutter.KeyState.PRESSED);
        keyboard.notify_keyval(now() + 1000, Clutter.KEY_Escape, Clutter.KeyState.RELEASED);
        await wait(500);
        const result = read(out + '/shell.log').slice(start);
        check(result.includes('PODS open +') && result.includes('PODS closed'), 'create-escape');
        if (k !== 2) return; // button positions below are for the laptop's size
        const offset = () => Number(read(out + '/shell.log').match(/PODS offset \d+/g).at(-1).split(' ')[2]);
        const key = async sym => {
            keyboard.notify_keyval(now(), sym, Clutter.KeyState.PRESSED);
            keyboard.notify_keyval(now() + 1000, sym, Clutter.KeyState.RELEASED);
            await wait(40);
        };
        const start2 = offset();
        move([a.x + 16 * k, a.y + 500 * k]);
        await wait(200);
        pointer.notify_discrete_scroll(now(), Clutter.ScrollDirection.UP, Clutter.ScrollSource.WHEEL);
        await wait(900);
        check(offset() === start2 - 1, 'wheel');
        if (GLib.getenv('PODS_FILM')) // one notch of the wheel, at growing delays
            for (const t of [0, 40, 100, 180, 300, 800]) {
                pointer.notify_discrete_scroll(now(), Clutter.ScrollDirection.DOWN, Clutter.ScrollSource.WHEEL);
                await wait(t);
                await shot('roll-' + t);
                await wait(700);
                pointer.notify_discrete_scroll(now(), Clutter.ScrollDirection.UP, Clutter.ScrollSource.WHEEL);
                await wait(900);
            }
        await click(at(rows(15, offset()).at(-1)));
        await wait(1300);
        await click([a.x + 212 * k, a.y + 800 * k]);
        await wait(700);
        await shot('name');
        for (const ch of 'Work') await key(ch.charCodeAt(0));
        await key(Clutter.KEY_Return);
        await wait(900);
        check(config().length === 16 && config()[15].name === 'Work', 'create-from-menu');
        const made = rows(16, offset()).find(r => r.i === 15);
        move(at(made));
        await wait(300);
        pointer.notify_button(now(), Clutter.BUTTON_SECONDARY, Clutter.ButtonState.PRESSED);
        await wait(50);
        pointer.notify_button(now(), Clutter.BUTTON_SECONDARY, Clutter.ButtonState.RELEASED);
        await wait(1300);
        await shot('edit-menu');
        // Remove pod, then confirm. Buttons measured from the edit menu at this size.
        const press = async (x, y) => { await click([x * k, y * k]); await wait(800); };
        // where the helper last said a button is
        const named = name => {
            const [x, y] = read(out + '/shell.log').split('\n')
                .findLast(l => l.startsWith('PODS at ') && l.endsWith(' ' + name)).split(' ').slice(2, 4).map(Number);
            return [a.x / k + x, a.y / k + y];
        };
        await press(...named('Remove pod'));
        await shot('remove-ask');
        await press(212, (1100 + 530) / 2);
        check(config().length === 15, 'remove-pod');
        // the app list inside a pod must not count as clicking away
        move(at(rows(15, offset()).find(r => r.i === 14)));
        await wait(300);
        pointer.notify_button(now(), Clutter.BUTTON_SECONDARY, Clutter.ButtonState.PRESSED);
        await wait(50);
        pointer.notify_button(now(), Clutter.BUTTON_SECONDARY, Clutter.ButtonState.RELEASED);
        await wait(1300);
        await press(...named('Change contents'));
        await shot('contents');
        const closed = () => read(out + '/shell.log').split('PODS closed').length;
        const n = closed();
        await press(114, (1100 + 530) / 2);
        await shot('picker');
        check(closed() === n, 'picker-keeps-pod-open');
        await press(62, 621);             // Calculator in the list
        await press(311, 815);            // Add app
        await shot('added');
        await press(311, 855);            // Save
        check(config()[14].items.some(i => i.startsWith('app:')), 'add-app');
        await click(at(rows(15, offset()).at(-1)));
        await wait(1300);
        const n2 = closed();
        await press(212, 793);            // Folder
        await wait(2500);
        await shot('chooser');
        append(log, 'windows ' + global.get_window_actors().map(a => a.meta_window.get_title() +
            (a.meta_window.get_pid() === win.get_pid() ? ' (ours)' : ' (other)')).join(', '));
        check(closed() === n2, 'chooser-keeps-pod');
        await press(63, 420);             // Home, in the chooser
        await press(774, 335);            // Choose
        await key(Clutter.KEY_Return);    // keep the suggested name
        await wait(900);
        const added = config().at(-1);
        check(added.kind === 'folder' && added.uri === Gio.File.new_for_path(home).get_uri(), 'folder-pod');
        await shot('folder-pod');
    }
}
