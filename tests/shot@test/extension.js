// Test driver for a throwaway headless shell: screenshots, extension states, then quit.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {ExtensionState} from 'resource:///org/gnome/shell/misc/extensionUtils.js';
import * as AltTab from 'resource:///org/gnome/shell/ui/altTab.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import St from 'gi://St';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';
import * as Dialog from 'resource:///org/gnome/shell/ui/dialog.js';

const OUT = GLib.getenv('SHOT_OUT');
if (GLib.getenv('SHOT_SCENARIO') === 'who')
    (await import('./who.js')).listen();
const MINE = ['goocat@local', 'blobbar@local', 'notchlaunch@local', 'lockrice@local', 'barstats@local', 'barstyles@local',
    'isle@zickrian.github.io', 'parasite@local', 'islehome@local', 'deskwidgets@local', 'codepulse@local'];
const NAMES = Object.fromEntries(Object.entries(ExtensionState).map(([k, v]) => [v, k]));

const wait = ms => new Promise(done => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
    done();
    return GLib.SOURCE_REMOVE;
}));

function note(line) {
    const file = Gio.File.new_for_path(`${OUT}/log.txt`);
    const stream = file.append_to(Gio.FileCreateFlags.NONE, null);
    stream.write_all(new TextEncoder().encode(`${line}\n`), null);
    stream.close(null);
}

async function shot(name) {
    const stream = Gio.File.new_for_path(`${OUT}/${name}.png`).replace(null, false, Gio.FileCreateFlags.NONE, null);
    const shooter = new Shell.Screenshot();
    await new Promise((done, fail) => shooter.screenshot(false, stream, (obj, res) => {
        try {
            obj.screenshot_finish(res);
            done();
        } catch (e) {
            fail(e);
        }
    }));
    stream.close(null);
    note(`shot ${name}`);
}

function states(when) {
    for (const uuid of MINE) {
        const ext = Main.extensionManager.lookup(uuid);
        note(`${when} ${uuid} ${ext ? NAMES[ext.state] : 'MISSING'} ${ext?.error ?? ''}`.trim());
    }
}

async function widgetSystem() {
    const check = (ok, name) => note((ok ? 'PASS ' : 'FAIL ') + name);
    const hook = globalThis.__deskwidgetsTest;
    const host = hook.widgets;
    const before = JSON.stringify(hook.positions());
    check(!!host.watch, 'idle monitor installed');
    const folder = OUT + '/fixtures/sample';
    GLib.mkdir_with_parents(folder, 0o700);
    GLib.file_set_contents(folder + '/widget.json', JSON.stringify({
        api: 1, id: 'sample', name: 'Sample', icon: 'starred-symbolic', kind: 'text', sizes: ['small'],
    }));
    GLib.file_set_contents(folder + '/run', '#!/bin/sh\nprintf hello\n');
    Gio.File.new_for_path(folder + '/run').set_attribute_uint32('unix::mode', 0o700, 0, null);
    host.userRoot = Gio.File.new_for_path(OUT + '/fixtures');
    host.gallery.open();
    host.gallery.select('sample');
    const sample = host.catalog.get('sample');
    check(sample && !host.trusted(sample) && !host.gallery.preview, 'user widget blocked before approval');
    host.approvals.set('sample', sample.version);
    host.gallery.paint();
    // the preview is built once the gallery has landed
    await wait(1600);
    check(host.gallery.preview?.actor.get_first_child().text === 'hello', 'approved text preview');
    host.gallery.close();
    GLib.file_set_contents(folder + '/run', '#!/bin/sh\nprintf changed\n');
    host.gallery.open();
    check(!host.trusted(host.catalog.get('sample')), 'edited file needs approval again');
    host.gallery.close();
    const moduleDir = OUT + '/fixtures/demo';
    GLib.mkdir_with_parents(moduleDir, 0o700);
    GLib.file_set_contents(moduleDir + '/widget.json', JSON.stringify({
        api: 1, id: 'demo', name: 'Demo', icon: 'starred-symbolic', kind: 'module',
        sizes: ['small', 'medium'], settings: [{key: 'title', type: 'string', default: 'Hello'}],
    }));
    GLib.file_set_contents(moduleDir + '/widget.js', `
        import St from 'gi://St';
        export function create({width, settings}) {
            const actor = new St.BoxLayout({reactive: true, style_class: 'dw-card'});
            actor.add_child(new St.Label({text: settings.title}));
            return {actor, width, setActive() {}, destroy() { actor.destroy(); }};
        }`);
    host.gallery.open();
    host.gallery.select('demo');
    const demo = host.catalog.get('demo');
    check(!host.gallery.preview, 'module waits for approval');
    host.approvals.set('demo', demo.version);
    host.gallery.close();
    const a = host.add(demo, 'small', {title: 'First'});
    const b = host.add(demo, 'medium', {title: 'Second'});
    await wait(1000);
    const read = key => host.live.get(key).card.actor.get_last_child().text;
    check(read(a) === 'First' && read(b) === 'Second', 'two independent user modules');
    const second = JSON.stringify(hook.positions()[b]);
    host.remove(a);
    await wait(300);
    check(second === JSON.stringify(hook.positions()[b]), 'removing first copy leaves second in place');
    host.remove(b);
    host.userRoot = null;
    host.gallery.open('wifi');
    await wait(800);
    check(!!host.gallery.preview, 'live gallery');
    await shot('widgets-gallery');
    host.gallery.close();
    const id = host.add(host.catalog.get('wifi'), 'small');
    await wait(1100);
    check(!!host.live.get(id)?.card && !host.live.get(id)?.failed, 'second Wi-Fi');
    const pos = hook.positions()[id];
    check(pos && !(pos.x % 16 || pos.y % 16), 'on grid');
    await shot('widgets-added');
    const rgb = actor => {
        const {red, green, blue} = actor.get_theme_node().get_foreground_color();
        return [red, green, blue].join(',');
    };
    const fitted = (icon, pill) => icon.mapped && pill.mapped &&
        Math.abs(pill.width - pill.get_preferred_width(-1)[1]) <= 1;
    const small = host.live.get(id).card;
    small.injectSamples([3], [40], 95, 270);
    const updateId = host.add(host.catalog.get('updates'), 'small');
    await wait(1000);
    const updates = host.live.get(updateId).card;
    const {FIXTURES} = await import(Main.extensionManager.lookup('deskwidgets@local').dir
        .resolve_relative_path('updates/fixtures.js').get_uri());
    updates._result = FIXTURES.forty(Date.now());
    updates._render();
    await wait(300);
    check(fitted(small.view.icon, small.view.pill), 'small Wi-Fi keeps icon and fits pill');
    check(fitted(updates._icon, updates._pill), 'small Updates keeps icon and fits pill');
    check([updates._pill, updates._icon, updates._subtitle].every(a => rgb(a) === '255,99,99'),
        'security updates are red');
    await shot('widgets-small');
    host.change(updateId, 'large', {});
    await wait(800);
    const full = host.live.get(updateId).card;
    full._result = FIXTURES.forty(Date.now());
    full._render();
    await wait(250);
    const badge = full._list.get_first_child().get_last_child();
    check(full._message.mapped && rgb(full._message) === '255,99,99' && rgb(badge) === '255,99,99',
        'security message and package badge are red');
    host.remove(updateId);
    host.change(id, 'medium', {});
    await wait(1000);
    check(JSON.stringify(hook.positions()[id]) === JSON.stringify(pos), 'resize keeps origin');
    host.change(id, 'large', {});
    await wait(1000);
    const wifi = host.live.get(id).card;
    const view = wifi.view;
    // Test resolved theme colours with a competing wallpaper accent, including a live change.
    for (const [name, router, internet, expected, dot] of [
        ['healthy', 3, 40, '76,217,100', view.dot],
        ['slow router', 140, 150, '255,159,10', view.dot],
        ['slow provider', 3, 460, '255,159,10', view.internetDot],
        ['down', 3, null, '255,99,99', view.internetDot],
    ]) {
        wifi.injectSamples([router, router], [internet, internet], 95, 270);
        view.setAccent('#3366ff');
        await wait(200);
        const colours = [view.pill, view.icon, view.message].map(rgb);
        check(colours.every(c => c === expected), name + ' pill, icon and message ' + colours.join(' / '));
        check(name === 'healthy' ? rgb(dot) === '51,102,255' :
            rgb(dot) === expected && rgb(view.delay) === expected, name + ' graph colour');
    }
    host.pause(true);
    await wait(200);
    check(!host.live.get(id).card._active, 'idle');
    host.pause(false);
    host.remove(id);
    const broken = {type: 'missing', id: 'missing', size: 'small', settings: {}};
    host.mount(broken, false);
    await wait(400);
    check(host.live.get('missing').failed && !!host.live.get('missing').card, 'error card');
    await shot('widgets-error');
    host.remove('missing');
    await wait(200);
    check(JSON.stringify(hook.positions()) === before, 'other positions unchanged');
}

async function deskwidgets() {
    const check = (condition, label) => note((condition ? 'PASS ' : 'FAIL ') + label);
    const hook = globalThis.__deskwidgetsTest;
    check(hook?.cards().includes('wifi'), 'Wi-Fi card present');
    if (!hook)
        return;
    const capture = async (name, state, blameCard = false) => {
        await wait(500);
        const actual = hook.wifiState();
        check(actual.state === state && actual.blameCard === blameCard, name + ' ' + JSON.stringify(actual));
        await shot(name);
    };
    note('positions ' + JSON.stringify(hook.positions()));
    hook.injectSamples([null, null, null], [null, null, null], null);
    await capture('dw-1-disconnected', 'Down');
    const router = [3, 2, 4, 3, 1, 3, 4, 2, 3, 4, 3, 2, 3];
    const internet = [39, 37, 43, 41, 36, 42, 40, 45, 38, 41, 43, 40, 41];
    hook.injectSamples(router, internet, 95, 270);
    await capture('dw-2-healthy', 'Healthy');
    hook.injectSamples([3, 2, 4, 3, 140, 215, 85, 280, 164, 315, 160, 210, 180],
        [39, 37, 43, 41, 170, 330, null, 410, 356, 450, null, 390, 420], 93, 6);
    await capture('dw-3-router', 'Slow', true);
    {
        const layer = global.window_group.get_children().find(a => a.name === 'deskwidgets');
        const card = layer?.get_children().find(c => c.visible);
        const kids = card?.get_children().map(c => `${c.style_class}:${Math.round(c.y)}+${Math.round(c.height)}`);
        note(`dwsize card h=${Math.round(card?.height)} pref=${JSON.stringify(card?.get_preferred_height(card.width).map(Math.round))} kids=${JSON.stringify(kids)}`);
        await wait(2000);
        note(`dwsize later h=${Math.round(card?.height)}`);
        await shot('dw-3b-router-later');
    }
    hook.injectSamples(router, internet.map(v => v * 9), 95, 270);
    await capture('dw-4-provider', 'Slow');
    check(hook.wifiState().message.includes('provider'), 'provider diagnosis');

    const app = Shell.AppSystem.get_default().lookup_app('org.gnome.TextEditor.desktop');
    app?.activate();
    for (let i = 0; i < 30 && !app?.get_windows().length; i++)
        await wait(200);
    const editor = app?.get_windows()[0];
    editor?.maximize(Meta.MaximizeFlags.BOTH);
    await wait(1000);
    await shot('dw-5-editor');
    const order = hook.layerOrder();
    note('layerOrder ' + JSON.stringify(order));
    const index = order.indexOf('deskwidgets');
    const children = global.window_group.get_children();
    check(index >= 0 && children.indexOf(editor?.get_compositor_private()) > index, 'below editor');
    // the pods at the edge open over the widgets
    const desks = order.map((s, i) => s.startsWith('desktop:') && children[i].meta_window?.get_title() !== 'Desk Pods' ? i : -1);
    const base = Math.max(order.indexOf('background'), ...desks);
    check(base >= 0 && index === base + 1, 'immediately above desktop or background, under the pods');
    editor?.minimize();
    hook.setEditMode(true);
    await wait(700);
    await shot('dw-6-edit');
    hook.setEditMode(false);
    Main.screenShield.lock(false);
    await wait(7000);
    states('locked');
    check(!globalThis.__deskwidgetsTest, 'disabled on lock');
    Main.screenShield.deactivate(false);
    await wait(7000);
    states('unlocked');
    const fresh = globalThis.__deskwidgetsTest;
    check(fresh && fresh !== hook && fresh.cards().includes('wifi') &&
        fresh.layerOrder().filter(s => s === 'deskwidgets').length === 1, 'rebuilt once after unlock');
    await shot('dw-7-unlocked');
    states('end');
}

// editing a card happens on the notes side, and nothing typed is lost on the way out
async function cardedit() {
    const check = (ok, title) => note((ok ? 'PASS ' : 'FAIL ') + title);
    const root = OUT + '/notes-' + GLib.uuid_string_random();
    const read = () => new TextDecoder().decode(GLib.file_get_contents(root + '/boards/personal.md')[1]);
    const long = 'Fix the startup error #issue #bug\n' + Array.from({length: 24}, (_, i) =>
        'Line ' + (i + 1) + ': when the server rejects an option, people see https://example.com/some/long/path/' + i + ' instead of the real error.').join('\n');
    const d = globalThis.__deskwidgetsTest.dashboard;
    d.setNotesDir(root);
    try {
        d.open();
        await wait(2500);
        d.keyPress(Clutter.KEY_Return);
        d.page(0);
        await wait(300);
        d.addCard('Todo', long);
        d.addCard('Todo', 'Second card #ui');
        d.addCard('Todo', 'Wrapped tags #roadmap #phase1 #privacy\n  Outcome\n  - [ ] Checklist item');
        d.board().read();
        const byText = t => d.board().columns.flatMap(c => c.items).find(c => c.text?.includes(t));
        let b = d.board();
        await wait(300);
        const tagged = b.tiles.get(byText('Wrapped tags').id).get_children();
        const pills = tagged.find(actor => actor.get_children().some(child => child.text === '#roadmap'));
        const summary = tagged.find(actor => actor.text === 'Outcome');
        const checklist = tagged.find(actor => actor.text === '☑  0/1');
        const chips = pills?.get_children() ?? [];
        const top = actor => actor.get_transformed_position()[1];
        const bottom = actor => top(actor) + actor.get_transformed_size()[1];
        check(chips.length === 3 && summary && checklist && top(chips[0]) < top(chips[2]) &&
            Math.max(...chips.map(bottom)) <= top(summary) && bottom(summary) <= top(checklist),
            'wrapped tags stay above the summary and checklist');
        const [, naturalWidth] = pills.get_preferred_width(-1);
        const [, naturalHeight] = pills.get_preferred_height(-1);
        const [, wrappedHeight] = pills.get_preferred_height(naturalWidth);
        check(naturalHeight >= wrappedHeight, 'tag height reserves wrapped rows before the column width is known');
        const open = c => { b.edit(b.find(c.id), c); return b.drawer; };
        const type = text => b.drawer.form.input.set_text(text);
        const inside = () => {
            const [x] = b.drawer.actor.get_transformed_position();
            const [bx] = b.actor.get_transformed_position();
            return x >= bx + b.actor.width && !d.notes().actor.visible;
        };
        b.details(byText('Fix the startup'));
        await wait(500);
        await shot('card-1-details');
        open(byText('Fix the startup'));
        await wait(500);
        check(inside(), 'editor covers the notes side only');
        check(b.drawer.actor.contains(global.stage.get_key_focus()), 'editor has the keyboard');
        await shot('card-2-edit');
        type(long + '\nTyped then x');
        b.closeCard();
        check(read().includes('Typed then x') && !b.drawer && !b.editing && d.notes().actor.visible, 'x saves, closes and shows the notes');
        // the due buttons write on the card's first line; the tile then shows one chip
        const find = (actor, test) => !actor ? null : test(actor) ? actor
            : actor.get_children().map(a => find(a, test)).find(Boolean);
        const press = label => find(b.drawer.actor, a => a.label === label && a.has_style_class_name?.('db-button')).emit('clicked', 1);
        open(byText('Second card'));
        press('Tomorrow');
        find(b.drawer.actor, a => a.has_style_class_name?.('db-time')).set_text('14:30');
        press('+30 m');
        check(/^Second card #ui @\{\d{4}-\d\d-\d\d\} @@\{15:00\}$/.test(b.drawer.form.input.get_text()), 'due buttons write date and time');
        await shot('card-5-due');
        b.closeCard();
        await wait(400);
        const dated = byText('Second card');
        const chip = find(b.tiles.get(dated.id), a => a.name === 'dashboard-due');
        check(read().includes('@@{15:00}') && chip?.text === '◷ Tomorrow 15:00', 'saved card shows its due chip');
        b.details(dated);
        await wait(400);
        check(!!find(b.drawer.actor, a => a.text === '◷ Due Tomorrow 15:00'), 'details show the due time');
        await shot('card-6-dated');
        b.closeCard();
        open(byText('Second card'));
        press('No date');
        b.closeCard();
        check(!read().includes('@{') && !read().includes('@@{'), 'No date removes both');
        // leaving and coming back lands on the board you were on
        GLib.file_set_contents(root + '/boards/garden.md', '## Todo\n- [ ] Water @{2030-01-01}\n');
        d.board('garden');
        d.close();
        await wait(900);
        d.open();
        await wait(2500);
        check(d.board().name === 'garden', 'the dashboard reopens on the last board: ' + d.board().name);
        d.board('personal');
        d.close();
        await wait(900);
        d.open();
        await wait(2500);
        check(d.board().name === 'personal', 'and remembers going back to Personal');
        d.page(0);
        await wait(300);
        b = d.board();
        // dates first, title second: the usual order for someone who starts with the buttons
        b.edit(b.columns.find(c => c.name === 'Todo'));
        press('Tomorrow');
        const before_title = read();
        b.drawer.form.accept(true);
        check(read() === before_title, 'a date alone is not saved as a card');
        const field = b.drawer.form.input.clutter_text;
        field.insert_text('Dated first', field.cursor_position);
        press('+30 m');
        find(b.drawer.actor, a => a.label === 'Save').emit('clicked', 1);
        await wait(400);
        check(/- \[ \] Dated first @\{\d{4}-\d\d-\d\d\} @@\{09:30\}/.test(read()), 'new card: date picked before the title saves');
        b.closeCard();
        b.menu = byText('Second card');
        b.render();
        find(b.tiles.get(b.menu.id), a => a.label === 'Today').emit('clicked', 1);
        await wait(300);
        check(/Second card #ui @\{\d{4}-\d\d-\d\d\}/.test(read()), 'card menu sets the date');
        b.menu = null;
        b.render();
        open(byText('Fix the startup'));
        type(long + '\nTyped then Esc');
        d.keyPress(Clutter.KEY_Escape);
        check(d.isOpen() && read().includes('Typed then Esc') && !b.drawer, 'Esc saves and closes only the card');
        const before = read();
        open(byText('Fix the startup'));
        b.closeCard();
        check(read() === before && !b.drawer && !b.editing, 'closing an untouched card changes nothing');
        open(byText('Fix the startup'));
        type('Thrown away');
        b.drawer.form.cancel();
        check(read() === before && !b.editing && b.drawer?.card.text.includes('Fix the startup'), 'Cancel restores the card and goes back to it');
        b.closeCard();
        open(byText('Fix the startup'));
        type('');
        b.closeCard();
        check(read() === before && !b.editing, 'an emptied card is not saved');
        open(byText('Second card'));
        type('@unfinished second card');
        b.closeCard();
        check(read().includes('@unfinished second card'), 'an unfinished @board is kept as text');
        open(byText('second card'));
        type('Second again');
        d.page(1);
        check(read().includes('Second again') && !b.editing, 'switching to Widgets saves');
        await wait(300);
        d.page(0);
        await wait(300);
        check(d.notes().actor.visible && !b.drawer, 'notes are back after switching');
        open(byText('Second again'));
        type('Second, then add');
        b.edit(b.column('Doing'));
        await wait(300);
        check(read().includes('Second, then add') && b.editing && inside(), 'Add card saves the open edit and opens on the notes side');
        await shot('card-3-new');
        type(long.replace('Fix the startup', 'A new long'));
        b.closeCard();
        check(b.find(byText('A new long').id).name === 'Doing' && read().includes('Line 24') && !b.drawer, 'a long new card is saved in its column');
        const count = read();
        b.edit(b.column('Doing'));
        b.closeCard();
        check(read() === count && !b.editing, 'closing an empty new card adds nothing');
        open(byText('A new long'));
        type('A new long card #ui\nedited');
        const pointer = (Clutter.get_default_backend?.() ?? global.stage.get_context().get_backend()).get_default_seat().create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        const at = () => GLib.get_monotonic_time();
        await wait(200);
        const [tx, ty] = b.tiles.get(byText('Second, then add').id).get_transformed_position();
        pointer.notify_absolute_motion(at(), tx + 20, ty + 20);
        await wait(100);
        pointer.notify_absolute_motion(at(), tx + 30, ty + 20);
        await wait(300);
        const [px, py] = global.get_pointer();
        const under = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, px, py);
        note(`pointer ${px},${py} wanted ${tx + 30},${ty + 20} over ${under} in tile ${b.tiles.get(byText('Second, then add').id).contains(under)}`);
        pointer.notify_button(at(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
        await wait(80);
        pointer.notify_button(at(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
        await wait(300);
        check(read().includes('edited') && !b.editing && b.drawer?.card.text.includes('Second, then add'), 'a real click on another card saves the edit and shows that card');
        await shot('card-4-other');
        d.setSharing(true);
        d.setSharing(false);
        open(byText('Second, then add'));
        type('Second, shared');
        d.setSharing(true);
        check(!b.drawer && !b.editing && read().includes('Second, shared'), 'screen sharing saves and hides the open card');
        d.setSharing(false);
        d.close();
    } catch (e) {
        note('FAIL cardedit ' + e.message + '\n' + e.stack);
    }
}

// A real mouse on a full board: a click opens the card on the notes side even if the hand moves a little.
// CARD_BOARD=<file> uses that board instead of the made-up one.
async function cardclick() {
    const check = (ok, title) => note((ok ? 'PASS ' : 'FAIL ') + title);
    const root = OUT + '/notes-' + GLib.uuid_string_random();
    const file = root + '/boards/personal.md';
    const steps = Array.from({length: 9}, (_, i) => '  - [ ] Step ' + (i + 1)).join('\n');
    const made = '---\nkanban-plugin: board\n---\n\n' + ['Inbox', 'Todo', 'Doing (3)', 'Blocked', 'Done', 'Review'].map((name, c) =>
        '## ' + name + '\n' + Array.from({length: c < 2 ? 12 : 0}, (_, i) => `- [ ] ${name} card ${i + 1} with a title that wraps #tag\n` +
        '  WHY: a reason.\n  \n  STEPS\n' + steps + '\n').join('')).join('\n');
    const given = GLib.getenv('CARD_BOARD');
    GLib.mkdir_with_parents(root + '/boards', 0o700);
    GLib.file_set_contents(file, given ? GLib.file_get_contents(given)[1] : made);
    const read = () => new TextDecoder().decode(GLib.file_get_contents(file)[1]);
    const d = globalThis.__deskwidgetsTest.dashboard;
    d.setNotesDir(root);
    try {
        d.open();
        await wait(2500);
        d.page(0);
        await wait(300);
        const b = d.board();
        const s = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const pointer = (Clutter.get_default_backend?.() ?? global.stage.get_context().get_backend()).get_default_seat().create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        const at = () => GLib.get_monotonic_time();
        const list = name => b.column(name).items.filter(c => c.id);
        const press = async (card, moves, hold = 80) => {
            const [x, y] = b.tiles.get(card.id).get_transformed_position();
            pointer.notify_absolute_motion(at(), x + 38, y + 30);
            await wait(60);
            pointer.notify_absolute_motion(at(), x + 40, y + 30);
            await wait(120);
            pointer.notify_button(at(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
            await wait(hold);
            for (const [dx, dy] of moves) {
                pointer.notify_absolute_motion(at(), x + 40 + dx, y + 30 + dy);
                await wait(30);
            }
            pointer.notify_button(at(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
            await wait(350);
        };
        const shown = title => {
            if (!b.drawer || !b.drawer.card.text.includes(title)) return false;
            const [x, y] = b.drawer.actor.get_transformed_position();
            const [w, h] = b.drawer.actor.get_transformed_size();
            const [bx] = b.actor.get_transformed_position();
            return b.drawer.actor.mapped && x >= bx + b.actor.width && x + w <= global.stage.width && y >= 0 && h > 400 &&
                !d.notes().actor.visible;
        };
        const before = read();
        await shot('click-0-board');
        for (const [name, moves] of [['still', []], ['2 px', [[2 * s, 0]]], ['4 px', [[2 * s, 0], [4 * s, 0]]],
            ['6 px down', [[0, 3 * s], [0, 6 * s]]], ['7 px and back', [[7 * s, 0], [0, 0]]]]) {
            for (const [column, i] of [['Todo', 0], ['Inbox', 1]]) {
                const card = list(column)[i];
                const title = card.text;
                await press(card, moves);
                check(shown(title), `click (${name}) opens ${column} card ${i + 1}`);
                if (name === 'still') await shot('click-1-' + column);
                b.closeCard();
                await wait(100);
            }
        }
        check(read() === before, 'clicking changes nothing on the board');
        const twice = list('Todo')[1];
        const [dx, dy] = b.tiles.get(twice.id).get_transformed_position();
        pointer.notify_absolute_motion(at(), dx + 40, dy + 30);
        await wait(120);
        for (const state of ['PRESSED', 'RELEASED', 'PRESSED', 'RELEASED']) {
            pointer.notify_button(at(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState[state]);
            await wait(50);
        }
        await wait(300);
        check(!!b.editing && shown(twice.text), 'a double click opens the card for editing');
        b.closeCard();
        await wait(100);
        const [one, two] = list('Todo');
        await press(one, []);
        await press(two, []);
        check(shown(two.text), 'clicking another card switches to it');
        b.closeCard();
        await wait(500);
        const moved = list('Todo')[0];
        const title = moved.text;
        const [tx] = b.tiles.get(moved.id).get_transformed_position();
        const [lx] = b.lanes[2].get_transformed_position();
        await press(moved, [[20 * s, 0], [60 * s, 10], [lx - tx, 20], [lx - tx, 40]]);
        check(b.column('Doing').items.some(c => c.text === title) && !b.drawer, 'a real drag still moves the card');
        await shot('click-2-dragged');
        const [bx] = b.lanes[4].get_transformed_position();
        pointer.notify_absolute_motion(at(), bx + 40, 100 * s);
        await wait(150);
        d.close();
        // Venom's takes longer here than on a screen, which paces it
        for (let i = 0; i < 100 && Main.uiGroup.get_children().find(a => a.name === 'dashboard-space')?.get_children().some(a => a.visible); i++)
            await wait(50);
        await wait(300);
        const [px, py] = global.get_pointer();
        const under = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, px, py);
        const space = Main.uiGroup.get_children().find(a => a.name === 'dashboard-space');
        check(!space?.contains(under), 'closing leaves the desktop clickable');
    } catch (e) {
        note('FAIL cardclick ' + e.message + '\n' + e.stack);
    }
}

// Widgets must never be drawn above an app window, not even for one frame while windows restack.
async function stacking() {
    const check = (ok, title) => note((ok ? 'PASS ' : 'FAIL ') + title);
    const app = Shell.AppSystem.get_default().lookup_app('org.gnome.TextEditor.desktop');
    const windows = () => app.get_windows();
    app.activate();
    for (let i = 0; i < 40 && !windows().length; i++)
        await wait(200);
    windows()[0].maximize(Meta.MaximizeFlags.BOTH);
    await wait(1500);
    app.open_new_window(-1);
    for (let i = 0; i < 40 && windows().length < 2; i++)
        await wait(200);
    const [a, b] = windows();
    check(!!a && !!b, 'two windows');
    a.maximize(Meta.MaximizeFlags.BOTH);
    b.maximize(Meta.MaximizeFlags.BOTH);
    await wait(1500);
    let frames = 0, above = 0;
    // what is about to be painted: is the widget layer over a window that is showing?
    const id = global.stage.connect('before-paint', () => {
        const children = global.window_group.get_children();
        const layer = children.findIndex(c => c.name === 'deskwidgets');
        const under = children.slice(0, layer).some(c => {
            const win = c.get_meta_window?.();
            // Zorin's desktop icons are a window too, and belong under the widgets
            return win && c.visible && win.get_window_type() === Meta.WindowType.NORMAL &&
                !/^(Desktop Icons [0-9]+|@!)/.test(win.get_title() ?? '');
        });
        frames++;
        if (under && children[layer].visible)
            above++;
    });
    for (let i = 0; i < 40; i++) {
        (i % 2 ? a : b).activate(global.get_current_time());
        global.stage.queue_redraw();
        await wait(60);
    }
    global.stage.disconnect(id);
    check(frames > 20 && above === 0, `widgets above a window in ${above} of ${frames} frames`);
    await shot('stacking-end');
    a.minimize();
    b.minimize();
    await wait(1200);
    const layer = global.window_group.get_children().find(c => c.name === 'deskwidgets');
    check(layer?.visible && layer.get_children().some(c => c.mapped && c.opacity === 255), 'widgets come back on the empty desktop');
    await shot('stacking-desktop');
}

async function dashboard() {
    const check = (ok, title) => note((ok ? 'PASS ' : 'FAIL ') + title);
    const root = OUT + '/notes-' + GLib.uuid_string_random();
    const read = path => new TextDecoder().decode(GLib.file_get_contents(root + '/' + path)[1]);
    const write = (path, text) => GLib.file_set_contents(root + '/' + path, text);
    let d = globalThis.__deskwidgetsTest?.dashboard;
    check(!!d, 'dashboard hooks');
    if (!d)
        return;
    d.setNotesDir(root);
    try {
        const before = d.rss();
        const primary = () => Main.uiGroup.get_children().find(a => a.name === 'dashboard-space')
            ?.get_child_at_index(Main.layoutManager.primaryIndex);
        const child = name => primary()?.get_children().find(a => a.name === name);
        const settled = async opening => {
            const deadline = GLib.get_monotonic_time() + 5000000;
            while (GLib.get_monotonic_time() < deadline) {
                if (opening ? child('dashboard-content')?.opacity === 255 && !child('dashboard-goo')
                    : !primary()?.visible)
                    return true;
                await wait(20);
            }
            return false;
        };
        const samples = [];
        const observer = {};
        let invalid = false;
        let middle = false;
        let snapped = false;
        global.stage.connectObject('after-paint', () => {
            const canvas = child('dashboard-goo');
            const content = child('dashboard-content');
            if (!canvas?.mapped || !canvas.opacity || !content || content.opacity === 255)
                return;
            // the canvas has room for all of it from the start: the goo is what its shader draws in there
            const body = canvas.get_effects()[0]._values.body ?? [];
            const [x, y] = [canvas.x + body[0], canvas.y + body[1]];
            const [w, h] = [body[2] - body[0], body[3] - body[1]].map(Math.round);
            if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) {
                invalid = true;
                return;
            }
            const last = samples.at(-1);
            if (!last || (w >= last.w && h > last.h))
                samples.push({w, h, x: Math.round(x), y: Math.round(y)});
            const ratio = h / primary().height;
            middle = ratio >= 0.34 && ratio <= 0.78;
        }, observer);
        // the goo of Lite; Venom's web is looked at in flood.js
        const style = globalThis.__parasiteTest?._settings, chosen = style?.get_string('style');
        style?.set_string('style', 'lite');
        await wait(300);
        try {
            d.open();
            const deadline = GLib.get_monotonic_time() + 5000000;
            while (GLib.get_monotonic_time() < deadline && child('dashboard-content')?.opacity !== 255) {
                if (middle && child('dashboard-goo')?.mapped) {
                    await shot('dashboard-01-pour');
                    snapped = true;
                    break;
                }
                await wait(5);
            }
            check(await settled(true), 'opening spring settled');
        } finally {
            global.stage.disconnectObject(observer);
            style?.set_string('style', chosen);
        }
        note('Painted goo sizes ' + samples.map(s => s.w + 'x' + s.h + '@' + s.x + ',' + s.y).join(' '));
        check(!invalid && samples.length >= 3, 'finite goo grows across at least three painted sizes before reveal');
        check(snapped, 'mid-pour screenshot');
        if (child('dashboard-coach')) {
            await shot('dashboard-01b-coach');
            d.keyPress(Clutter.KEY_Return);
            check(!child('dashboard-coach'), 'dismiss first-open coach');
        }
        check(d.isOpen() && d.state().grabbed, 'open with grab');
        d.page(0);
        await wait(300);
        const initialWidth = d.board().actor.width;
        const notesWidth = d.notes().actor.width;
        check(Math.abs(initialWidth / (initialWidth + notesWidth) - 0.64) < 0.002, '64/36 work split');
        await shot('dashboard-02-work');
        d.keyPress(Clutter.KEY_Page_Down, Clutter.ModifierType.CONTROL_MASK);
        await wait(450);
        check(d.state().pages.includes(1), 'keyboard to Widgets');
        await shot('dashboard-03-widgets');
        d.page(0);
        const n = d.notes();
        const find = (actor, test) => !actor ? null : test(actor) ? actor
            : actor.get_children().map(a => find(a, test)).find(Boolean);
        const press = name => find(n.actor, a => (a.label === name || a.accessible_name === name) && a instanceof St.Button)?.emit('clicked', 1);
        check(!n.path && !find(n.actor, a => a.label === 'Today' || a.label === 'Inbox'), 'notes open as a wall, no Today or Inbox');
        press('+ New note');
        await wait(300);
        n.entry.set_text('plain ');
        press('Write in pink');
        n.entry.clutter_text.insert_text('pink', -1);
        await wait(900);
        check(read(n.path) === 'plain <span style="color:#ff8fa4">pink</span>', 'typing takes the chosen colour');
        check(n.entry.get_text() === 'plain pink' && n.entry.clutter_text.get_attributes()?.get_attributes().length === 1, 'tags stay hidden, colour shows');
        n.entry.clutter_text.set_selection(0, 5);
        press('Write in green');
        await wait(900);
        check(read(n.path).startsWith('<span style="color:#77dfae">plain</span>'), 'a dot recolours the selection');
        n.entry.clutter_text.set_selection(-1, -1);
        press('Write in white');
        await shot('dashboard-note-ink');
        const first = n.path;
        press('‹ Notes');
        await wait(400);
        check(!!find(n.actor, a => a.accessible_name === 'Open ' + first), 'the wall shows the new note');
        await shot('dashboard-note-wall');
        press('Open ' + first);
        await wait(300);
        check(!n.entry && !!find(n.actor, a => a.accessible_name === 'Edit paragraph'), 'opens rendered');
        press('Edit paragraph');
        check(n.entry?.get_text() === 'plain pink', 'click opens the paragraph');
        press('Delete');
        check(!!find(n.actor, a => a.label === 'Delete?'), 'delete asks first');
        // the trash only works where the notes share a disk with home
        if (OUT.startsWith(GLib.getenv('REAL_HOME') ?? '\0')) {
            press('Delete?');
            await wait(400);
            check(!n.path && !GLib.file_test(root + '/' + first, GLib.FileTest.EXISTS), 'delete moves the note to the trash');
        } else {
            press('‹ Notes');
        }
        press('+ New note');
        await wait(300);
        n.entry.set_text('# Launch\n- [ ] Review the checklist\nMeet at `14:30`');
        await wait(1000);
        check(read(n.path).includes('Launch'), 'notes autosave');
        write(n.path, '# External change\n- [ ] Check release notes');
        await wait(1000);
        press('Edit heading');
        check(n.entry.get_text().includes('External change'), 'external reload');
        n.entry.set_text('Local changes');
        write(n.path, 'Changed elsewhere');
        await wait(950);
        check(n.doc.conflict && read(n.path) === 'Changed elsewhere', 'conflicting edit protected');
        await shot('dashboard-04-conflict');
        n.doc.load();
        const b = d.board('personal');
        const id = d.addCard('Inbox', 'Release notes #docs @{2025-11-13} #123 branch:dev-12-2026');
        d.keyPress(Clutter.KEY_Right, Clutter.ModifierType.SHIFT_MASK);
        check(b.find(id)?.name === 'Todo', 'Shift + Right moves focused card');
        await wait(350);
        const tile = b.tiles.get(id);
        const [x, y] = tile.get_transformed_position();
        const lane = b.lanes[2];
        const [left, top] = lane.get_transformed_position();
        b.drag = {card: b.find(id).items.find(c => c.id === id), tile, x, y};
        b.motion(left + lane.width / 2, top + 40);
        await wait(200);
        await shot('dashboard-05-drag');
        b.endDrag(true);
        check(b.find(id)?.name === 'Doing', 'simulated drag to Doing');
        for (const title of ['Fix #123', 'Check staging #ops', 'Test branch:release'])
            d.addCard(2, title);
        await wait(350);
        check(b.lanes[2].get_first_child().get_last_child().has_style_class_name('db-over'), 'red WIP count');
        check(b.actor.width === initialWidth && n.actor.width === notesWidth, 'split stable after editing');
        await shot('dashboard-06-wip');
        d.keyPress(Clutter.KEY_Delete);
        check(!b.doc.text.includes('Test branch:release'), 'Delete focused card');
        d.keyPress(Clutter.KEY_question);
        await wait(250);
        await shot('dashboard-06b-shortcuts');
        const path = 'boards/personal.md';
        write(path, read(path) + '\n- [x] Old card <!-- done: 2020-01-01 -->\n  - [x] detail\nunknown line\n');
        await wait(1000);
        const archived = read(path);
        check(archived.includes('## Archive\n- [x] Old card') && archived.includes('  - [x] detail') &&
            archived.includes('unknown line'), 'archive with unknown lines preserved');
        check(d.capture('Remember the meeting') && read('inbox.md').includes('Remember the meeting'), 'capture note');
        check(d.capture('t Buy tea') && read(path).includes('## Inbox\n- [ ] Buy tea') &&
            read(path).includes('## Archive'), 'capture Personal, archive survives');
        check(d.capture('@demo Ship') && read('boards/demo.md').includes('Ship'), 'capture repo');
        d.setSharing(true);
        await wait(350);
        check(d.state().hidden && !n.entry && !n.sheet && !b.tiles.size, 'private content removed');
        await shot('dashboard-07-sharing');
        d.quick(false);
        await wait(400);
        d.typeCapture('Masked capture');
        check(d.state().masked, 'capture text hidden');
        await wait(750);
        await shot('dashboard-08-private-capture');
        d.keyPress(Clutter.KEY_Return);
        check(!d.state().capture && read('inbox.md').includes('Masked capture'), 'Enter saves while sharing');
        d.setSharing(false);
        d.close();
        check(await settled(false), 'closing spring settled');
        check(!d.isOpen() && !d.state().grabbed, 'closed and released');
        await shot('dashboard-09-closed');
        note('RSS before first open KiB ' + before);
        const base = d.rss();
        for (let i = 0; i < 10; i++) {
            d.open();
            if (!await settled(true))
                throw Error('Opening stalled in cycle ' + i);
            d.close();
            if (!await settled(false))
                throw Error('Closing stalled in cycle ' + i);
        }
        const after = d.rss();
        note('RSS KiB warm ' + base + ' after 10 ' + after + ' delta ' + (after - base));
        check(base > 0 && after > 0 && !d.state().grabbed, 'ten cycles and RSS measured');
        d.open();
        await wait(500);
        Main.screenShield.lock(false);
        await wait(7000);
        states('locked');
        check(!globalThis.__deskwidgetsTest && !d.state().grabbed, 'disabled on lock while open');
        Main.screenShield.deactivate(false);
        await wait(7000);
        states('unlocked');
        const fresh = globalThis.__deskwidgetsTest?.dashboard;
        check(fresh && fresh !== d && !fresh.isOpen(), 'clean re-enable');
        d = fresh;
        d.setNotesDir(root);
        d.open();
        check(await settled(true), 'reopen settled');
        const again = d.notes().path === null;
        d.notes().select(n.path);
        check(d.isOpen() && again && !!find(d.notes().actor, a => a instanceof St.Label && a.text === 'Changed elsewhere'), 'reopen after unlock');
        await shot('dashboard-10-unlocked');
        note('Two-monitor mapping and unplug covered by gjs -m tests/unit.js');
        const log = new TextDecoder().decode(GLib.file_get_contents(OUT + '/shell.log')[1]);
        check(!/Shader compilation failed|already disposed/i.test(log), 'no shader or disposed warnings so far');
    } catch (e) {
        note('FAIL dashboard ' + e.message + '\n' + e.stack);
    } finally {
        d?.close();
        await wait(600);
        states('end');
    }
}

async function dashagents() {
    const check = (ok, title) => note((ok ? 'PASS ' : 'FAIL ') + title);
    const root = OUT + '/agents-' + GLib.uuid_string_random();
    GLib.mkdir_with_parents(root + '/boards', 0o700);
    const board = 'aurora';
    GLib.file_set_contents(root + '/boards/aurora.md',
        '---\nkanban-plugin: board\naliases: [lego]\n---\n## Todo\n\n## Doing (3)\n\n## Review\n\n## Done\n');
    GLib.file_set_contents(root + '/boards/legacy.md', '## Todo\n');
    let d, b;
    async function open() {
        d = globalThis.__deskwidgetsTest.dashboard;
        d.setNotesDir(root);
        d.fixture({name: board, path: root + '/repo'});
        d.open();
        await wait(1100);
        d.keyPress(Clutter.KEY_Return);
        d.page(0);
        b = d.board(board);
        await wait(400);
    }
    // A short-lived stdio client, with no real CLI, credentials or repositories.
    async function agent(name, args) {
        const requests = [
            {id: 1, method: 'initialize', params: {protocolVersion: '2025-06-18', capabilities: {},
                clientInfo: {name: 'codex-mcp-client', version: 'fixture'}}},
            {method: 'notifications/initialized'},
            {id: 2, method: 'tools/call', params: {name, arguments: {board, ...args}}},
        ];
        const input = requests.map(req => JSON.stringify({jsonrpc: '2.0', ...req})).join('\n') + '\n';
        const p = Gio.Subprocess.new(['/usr/bin/node', d.server, root],
            Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE);
        return new Promise((resolve, reject) => p.communicate_utf8_async(input, null, (proc, res) => {
            try {
                const [, out, err] = proc.communicate_utf8_finish(res);
                const reply = JSON.parse(out.trim().split('\n').at(-1));
                if (!proc.get_successful() || reply.id !== 2 || reply.result?.isError)
                    throw Error(err + out);
                resolve(JSON.parse(reply.result.content[0].text));
            } catch (e) { reject(e); }
        }));
    }
    async function until(test, title) {
        for (let i = 0; i < 70; i++) {
            if (test()) { check(true, title); return; }
            await wait(100);
        }
        throw Error('Timeout: ' + title);
    }
    const find = column => b.column(column)?.items.find(c => c.text?.startsWith('Check release'));
    const has = (actor, text) => !!actor && (actor instanceof St.Label && actor.text.includes(text) ||
        actor.get_children().some(child => has(child, text)));
    const order = () => check(b.columns.map(c => c.name).join('|') === 'Todo|Doing|Review|Done', 'file order');
    const workingTile = () => b.tiles.get(find('Doing')?.id);
    try {
        const before = globalThis.__deskwidgetsTest.dashboard.rss();
        await open();
        d.quick(false);
        d.typeCapture('@le');
        await wait(450);
        await shot('agents-01-autocomplete');
        d.keyPress(Clutter.KEY_Return);
        check(d.state().capture, 'ambiguous prefix waits for choice');
        d.keyPress(Clutter.KEY_Escape);
        const {id} = await agent('add_card', {column: 'Todo', title: 'Check release notes',
            details: 'Compare the release checklist with the deployment guide.\nReport missing steps.', tags: ['release']});
        await until(() => find('Todo'), 'MCP add visible live');
        order();
        await agent('start_work', {id, agent: 'Codex', note: 'Checking the release checklist.'});
        await until(() => has(workingTile(), 'since ') && has(workingTile(), 'Codex'), 'live working chip');
        await until(() => d.notice() === 'Codex started a card on aurora', 'start notification');
        order();
        await shot('agents-02-working');
        workingTile().grab_key_focus();
        d.keyPress(Clutter.KEY_Return);
        await agent('comment_card', {id, author: 'Codex', text: 'Private question about migrations'});
        await until(() => has(b.drawer?.thread, 'Private question') && has(b.drawer?.log, 'commented'), 'live thread and activity');
        b.drawer.input.set_text('Include the rollback steps.');
        b.drawer.input.clutter_text.emit('activate');
        await until(() => has(b.drawer?.thread, 'Include the rollback') && has(b.drawer?.log, 'Me · commented'), 'dashboard comment');
        await shot('agents-03-comments');
        d.setSharing(true);
        await wait(400);
        check(d.state().hidden && !b.tiles.size && !b.drawer && !has(b.screen.body, 'Private question'), 'sharing removes private thread');
        await shot('agents-04-private');
        d.setSharing(false);
        d.setTime(Date.now() + 35 * 60000);
        await until(() => has(workingTile(), 'last update 35 min ago') || has(workingTile(), 'last update 36 min ago'), 'stale chip');
        await shot('agents-05-stale');
        d.setTime(null);
        await agent('add_cards', {cards: Array.from({length: 6}, (_, i) => ({title: 'Release step ' + (i + 1), column: 'Todo'}))});
        await until(() => d.notice() === 'Codex added 6 cards to aurora' && b.column('Todo').items.filter(c => c.id).length === 6,
            'bulk notification and live card count');
        await shot('agents-06-bulk');
        Main.screenShield.lock(false);
        await wait(7000);
        check(!globalThis.__deskwidgetsTest && !d.state().grabbed, 'disabled and released grab on lock');
        Main.screenShield.deactivate(false);
        await wait(7000);
        await open();
        await until(() => has(workingTile(), 'since '), 'working card restored after unlock');
        await agent('finish_work', {id, summary: 'Checklist and rollback steps verified.'});
        await until(() => find('Done') && !find('Doing') && d.notice() === 'Codex finished a card on aurora', 'live completion');
        order();
        check(!find('Done').text.includes('@working('), 'working marker cleared');
        b.details(find('Done'));
        await until(() => has(b.drawer?.thread, 'Checklist and rollback'), 'completion summary');
        await shot('agents-07-finished');
        d.keyPress(Clutter.KEY_Escape);
        check(d.isOpen() && !b.drawer && d.notes().actor.visible, 'Esc returns to Notes');
        d.close();
        await wait(850);
        for (let i = 0; i < 10; i++) {
            d.open();
            await wait(650);
            d.close();
            await wait(650);
        }
        const after = d.rss();
        note('Dashboard RSS KiB before ' + before + ', after ' + after + ', delta ' + (after - before));
        // a fairer number: after warm-up and a garbage collection, what do 10 more cycles leave behind?
        const System = (await import('system')).default;
        System.gc();
        await wait(1500);
        const warm = d.rss();
        for (let i = 0; i < 10; i++) {
            d.open();
            await wait(650);
            d.close();
            await wait(650);
        }
        System.gc();
        await wait(1500);
        const settled = d.rss();
        note('Warm RSS KiB ' + warm + ' after 10 more cycles + gc ' + settled + ' delta ' + (settled - warm));
        await wait(70000);
        System.gc();
        await wait(2000);
        note('RSS 70 s after closing (teardown) + gc ' + d.rss() + ' vs before first open ' + before);
        const shell = new TextDecoder().decode(GLib.file_get_contents(OUT + '/shell.log')[1]);
        check(!/already disposed|Shader compilation failed/i.test(shell), 'no disposed or shader warnings');
    } catch (e) {
        note('FAIL dashagents ' + e.message + '\n' + e.stack);
    } finally {
        d?.close();
        states('end');
    }
}

async function run() {
    // headless mutter has no input devices, and crashes without them (handoff note); keep them alive
    const seat = (Clutter.get_default_backend?.() ?? global.stage.get_context().get_backend()).get_default_seat();
    globalThis._shotTestDevices = [Clutter.InputDeviceType.KEYBOARD_DEVICE, Clutter.InputDeviceType.POINTER_DEVICE]
        .map(type => seat.create_virtual_device(type));
    // an icon that has no place yet is at NaN: GNOME's own code crashes when a window opens while the mouse is there
    const [, mouse] = globalThis._shotTestDevices, move = mouse.notify_absolute_motion.bind(mouse);
    mouse.notify_absolute_motion = (time, x, y) => (Number.isFinite(x + y) ? move(time, x, y) : note(`FAIL the mouse was sent to ${x}, ${y}`));
    // headless timings are unreliable: be generous
    await wait(12000);
    if (Main.overview.visible) { // plain GNOME logs in to it, and nothing on the desktop is mapped behind it
        Main.overview.hide();
        await wait(1500);
    }
    note(`scale ${global.display.get_monitor_scale(global.display.get_primary_monitor())} size ${global.screen_width}x${global.screen_height}`);
    try {
        const reply = await new Promise((done, fail) => Gio.DBus.session.call('org.gnome.Mutter.DisplayConfig',
            '/org/gnome/Mutter/DisplayConfig', 'org.gnome.Mutter.DisplayConfig', 'GetCurrentState', null, null,
            Gio.DBusCallFlags.NONE, 5000, null, (bus, res) => {
                try {
                    done(bus.call_finish(res));
                } catch (e) {
                    fail(e);
                }
            }));
        note(`display ${reply.print(true).slice(0, 600)}`);
    } catch (e) {
        note(`display ? ${e.message}`);
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'github') {
        const {github} = await import('./github.js');
        return github({wait, note, shot});
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'desktop-switch') {
        const {desktop} = await import('./desktop.js');
        return desktop({wait, note, shot});
    }
    if (['cost', 'speeds', 'frames', 'timers', 'unlockbar', 'toll', 'hoard'].includes(GLib.getenv('SHOT_SCENARIO'))) {
        const module = await import('./cost.js');
        await module[GLib.getenv('SHOT_SCENARIO')]({wait, note, shot});
        return shot('end');
    }
    if (['thrift', 'venomaside'].includes(GLib.getenv('SHOT_SCENARIO'))) {
        const module = await import('./thrift.js');
        await module[GLib.getenv('SHOT_SCENARIO')]({wait, note});
        return shot('end');
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'clicks') {
        const {clicks} = await import('./clicks.js');
        return clicks({wait, note, shot});
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'tools') {
        const {tools} = await import('./tools.js');
        return tools({wait, note, shot});
    }
    states('start');
    await shot('1-desktop');
    if (GLib.getenv('SHOT_SCENARIO')?.startsWith('identity-')) {
        const {identity} = await import('./identity.js');
        return identity(GLib.getenv('SHOT_SCENARIO').slice(9), {note, wait, shot});
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'pods-beside') {
        // desktop pods live on the same layer as the widgets and Zorin's icons
        const desk = GLib.build_filenamev([GLib.get_home_dir(), 'Desktop']);
        for (const n of ['one.txt', 'two.pdf', 'three.png'])
            GLib.file_set_contents(`${desk}/${n}`, 'fixture');
        await wait(6000);
        await shot('2-beside');
        states('beside');
        note('stack ' + global.get_window_actors().map(a => a.meta_window)
            .map(w => `${w.get_title()} [type ${w.get_window_type()}]`).join(' | '));
        Main.screenShield.lock(false);
        await wait(4000);
        Main.screenShield.deactivate(false);
        await wait(7000);
        states('after unlock');
        note('pods after unlock: ' + global.get_window_actors()
            .filter(a => a.meta_window.get_title() === 'Desk Pods').length);
        await shot('3-unlocked');
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'editor') {
        const {editor} = await import('./editor.js');
        return editor({note, wait, shot, OUT});
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'dashagents')
        return dashagents();
    if (GLib.getenv('SHOT_SCENARIO') === 'freeze') {
        const {freeze} = await import('./freeze.js');
        return freeze({note, wait});
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'who')
        return (await import('./who.js')).who({note, wait, shot});
    if (GLib.getenv('SHOT_SCENARIO') === 'day')
        return (await import('./cost.js')).day({note, wait, shot});
    if (GLib.getenv('SHOT_SCENARIO') === 'tags')
        return (await import('./tags.js')).tags({note, wait, shot});
    if (GLib.getenv('SHOT_SCENARIO') === 'projects')
        return (await import('./projects.js')).projects({note, wait, shot});
    if (GLib.getenv('SHOT_SCENARIO') === 'previews')
        return (await import('./previews.js')).previews({note, wait, shot});
    if (GLib.getenv('SHOT_SCENARIO') === 'skins') {
        const {skins} = await import('./skins.js');
        return skins({note, wait, shot});
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'dress-bar')
        return (await import('./dress-bar.js')).dressBar({note, wait, shot});
    if (GLib.getenv('SHOT_SCENARIO')?.startsWith('dressed-desk-'))
        return (await import('./dressed-desk.js')).dressedDesk({note, wait, shot}, GLib.getenv('SHOT_SCENARIO').slice(13));
    if (GLib.getenv('SHOT_SCENARIO') === 'lite-looks')
        return (await import('./lite-looks.js')).liteLooks({note, wait, shot});
    if (GLib.getenv('SHOT_SCENARIO') === 'wet-looks')
        return (await import('./wet-looks.js')).wetLooks({note, wait, shot});
    if (['look-laps', 'look-locks'].includes(GLib.getenv('SHOT_SCENARIO')))
        return (await import('./laps.js'))[GLib.getenv('SHOT_SCENARIO').slice(5)]({note, wait, shot});
    if (['tuck', 'tuck-held'].includes(GLib.getenv('SHOT_SCENARIO')))
        return (await import('./tuck.js'))[GLib.getenv('SHOT_SCENARIO') === 'tuck' ? 'tuck' : 'held']({note, wait, shot});
    if (GLib.getenv('SHOT_SCENARIO') === 'arrange')
        return (await import('./arrange.js')).arrange({note, wait, shot});
    if (['faces', 'dressed'].includes(GLib.getenv('SHOT_SCENARIO')))
        return (await import('./faces.js'))[GLib.getenv('SHOT_SCENARIO')]({note, wait, shot});
    if (GLib.getenv('SHOT_SCENARIO') === 'widget-sets') {
        const {sets} = await import('./sets.js');
        return sets({note, wait, shot});
    }
    if (['starters', 'widget-views', 'widget-cost', 'widget-tab', 'widget-film'].includes(GLib.getenv('SHOT_SCENARIO'))) {
        const {starters} = await import('./starters.js');
        return starters(GLib.getenv('SHOT_SCENARIO'), {note, wait, shot});
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'sticky') {
        const {sticky} = await import('./sticky.js');
        return sticky({note, wait, shot});
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'gallery') {
        const {gallery} = await import('./gallery.js');
        return gallery({note, wait, shot});
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'widgets')
        return widgetSystem();
    if (GLib.getenv('SHOT_SCENARIO') === 'stacking')
        return stacking();
    if (GLib.getenv('SHOT_SCENARIO') === 'cardclick')
        return cardclick();
    if (GLib.getenv('SHOT_SCENARIO') === 'cardedit')
        return cardedit();
    if (GLib.getenv('SHOT_SCENARIO') === 'dashboard')
        return dashboard();
    if (GLib.getenv('SHOT_SCENARIO') === 'deskwidgets')
        return deskwidgets();
    if (GLib.getenv('SHOT_SCENARIO') === 'parasite-after-lock') {
        Main.screenShield.lock(false);
        await wait(8000);
        Main.screenShield.deactivate(false);
        await wait(8000);
        states('unlocked');
        await shot('1b-unlocked');
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'codepulse') {
        await codepulse();
        states('end');
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'parasite-switches') {
        await parasiteSwitches();
        states('end');
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'islehome-bezel') {
        await islehomeBezel();
        states('end');
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'tone') {
        const {tone} = await import('./tone.js');
        await tone({note, wait, shot}).catch(e => note(`FAIL tone ${e} ${e.stack}`));
        states('end');
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'stylemenu') {
        await styleMenu();
        states('end');
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'idlecpu') {
        // idle cost: let everything settle, then measure the shell's own CPU and how often the stage repaints
        try {
            GLib.spawn_async(null, [GLib.get_home_dir() + '/.local/bin/isled'], null, GLib.SpawnFlags.DEFAULT, null);
        } catch (e) {}
        await wait(15000);
        const ticks = () => {
            const f = new TextDecoder().decode(GLib.file_get_contents('/proc/self/stat')[1]);
            const v = f.slice(f.lastIndexOf(')') + 2).split(' ');
            return Number(v[11]) + Number(v[12]);
        };
        let paints = 0;
        const id = global.stage.connect('after-paint', () => paints++);
        const t0 = ticks(), w0 = GLib.get_monotonic_time();
        await wait(20000);
        const t1 = ticks(), w1 = GLib.get_monotonic_time();
        global.stage.disconnect(id);
        note(`IDLE cpu ${((t1 - t0) / 100 / ((w1 - w0) / 1e6) * 100).toFixed(1)}% paints/s ${(paints / ((w1 - w0) / 1e6)).toFixed(1)}`);
        states('end');
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'captureclose') {
        await captureClose();
        states('end');
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'pills') {
        const {pills} = await import('./pills.js');
        await pills({note, wait, shot}).catch(e => note(`FAIL pills ${e} ${e.stack}`));
        states('end');
        return;
    }
    if (/^(cat|yarn|guide|pet)/.test(GLib.getenv('SHOT_SCENARIO') ?? '')) {
        const name = GLib.getenv('SHOT_SCENARIO'), module = await import(`./${name.match(/^(cat|yarn|guide|pet)/)[0]}.js`);
        await module[name]({note, wait, shot, out: OUT}).catch(e => note(`FAIL ${name} ${e} ${e.stack}`));
        states('end');
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'realkeys') {
        const {realkeys} = await import('./realkeys.js');
        await realkeys({note, wait, shot, out: OUT}).catch(e => note(`FAIL realkeys ${e} ${e.stack}`));
        states('end');
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'captureesc') {
        await captureEsc();
        states('end');
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'dashbutton') {
        await dashButton();
        states('end');
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'looks') {
        await looksScenario();
        states('end');
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'pourprobe') {
        await pourProbe();
        states('end');
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'menudestroy') {
        await menuDestroy();
        states('end');
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'barjitter') {
        await barJitter();
        states('end');
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'bezel') {
        await bezel();
        states('end');
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO')?.startsWith('flood-')) {
        await (await import('./flood.js')).default[GLib.getenv('SHOT_SCENARIO').slice(6)]({wait, note, shot});
        states('end');
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO')?.startsWith('grab-')) {
        await (await import('./grab.js')).default[GLib.getenv('SHOT_SCENARIO').slice(5)]({wait, note, shot});
        states('end');
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO')?.startsWith('web-')) {
        await (await import('./web.js')).default[GLib.getenv('SHOT_SCENARIO').slice(4)]({wait, note, shot});
        states('end');
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO')?.startsWith('pull-')) {
        await (await import('./pull.js')).default[GLib.getenv('SHOT_SCENARIO').slice(5)]({wait, note, shot});
        states('end');
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO')?.startsWith('sacs-')) {
        const {sacs} = await import('./sacs.js');
        return sacs(GLib.getenv('SHOT_SCENARIO').slice(5), {note, wait, shot});
    }
    if (GLib.getenv('SHOT_SCENARIO')?.startsWith('two-')) {
        await (await import('./two.js')).default[GLib.getenv('SHOT_SCENARIO').slice(4)]({wait, note, shot});
        states('end');
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO')?.startsWith('strip-')) {
        await (await import('./strip.js')).default[GLib.getenv('SHOT_SCENARIO').slice(6)]({wait, note, shot});
        states('end');
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO')?.startsWith('rest-')) {
        await (await import('./rest.js')).default[GLib.getenv('SHOT_SCENARIO').slice(5)]({wait, note, shot});
        states('end');
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO')?.startsWith('graft-')) {
        await (await import('./graft.js')).default[GLib.getenv('SHOT_SCENARIO').slice(6)]({wait, note, shot});
        states('end');
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO')?.startsWith('venom')) {
        const venom = await import('./venom.js');
        await {'venom-look': venom.venomLook, 'venom-cost': venom.venomCost, 'venom-check': venom.venomCheck, 'venom-memory': venom.venomMemory, 'venom-peak': venom.venomPeak, 'venom-small': venom.venomSmall, 'venom-light': venom.venomLight}[GLib.getenv('SHOT_SCENARIO')]({wait, note, shot});
        states('end');
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'islandgoo') {
        await islandGoo();
        states('end');
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'islehome') {
        await islehome();
        states('end');
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'windows') {
        await windowsGoo();
        states('end');
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'hover') {
        await hover();
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'rows') {
        try {
            GLib.spawn_async(null, [GLib.get_home_dir() + '/.local/bin/isled'], null, GLib.SpawnFlags.DEFAULT, null);
        } catch (e) {}
        await wait(8000);
        rows();
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'bar') {
        await bar();
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'pickmap') {
        // stand-ins for the tray icons on the real bar (folder, app grid, cloud)
        for (const [key, icon] of [['fake-folder', 'folder-symbolic'], ['fake-grid', 'view-app-grid-symbolic'],
            ['fake-cloud', 'weather-overcast-symbolic']]) {
            const button = new PanelMenu.Button(0.5, key);
            button.add_child(new St.Icon({icon_name: icon, style_class: 'system-status-icon'}));
            button.menu.addMenuItem(new PopupMenu.PopupMenuItem(`${key} menu`));
            Main.panel.addToStatusArea(key, button, 0, 'right');
        }
        await wait(3000);
        await shot('2-bar-with-trays');
        const island = Main.layoutManager.uiGroup.get_children().find(a => a.name === 'isleIsland');
        if (island) {
            const [ix, iy] = island.get_transformed_position(), [iw, ih] = island.get_transformed_size();
            note(`island actor ${Math.round(ix)}-${Math.round(ix + iw)} x ${Math.round(iy)}-${Math.round(iy + ih)} reactive=${island.reactive} shoulder=${island._shoulder?.value}`);
        }
        pickmap();
        await clickmap();
        await jitter();
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'dialogs') {
        await dialogs();
        states('end');
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO')?.startsWith('switcher')) {
        await switcher(GLib.getenv('SHOT_SCENARIO') === 'switcher-close');
        states('end');
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'parasite-close') {
        await parasiteClose();
        states('end');
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO')?.startsWith('parasite')) {
        await parasite();
        states('end');
        return;
    }
    if (GLib.getenv('SHOT_SCENARIO') === 'updates') {
        await updatesCard();
        return;
    }
    // no fade, so the screenshot shows the lock screen and not the dimming in front of it
    if (Main.screenShield._shortLightbox)
        Main.screenShield._shortLightbox.lightOn = () => {};
    Main.screenShield.lock(false);
    await wait(8000);
    await shot('2-lock');
    // the screens are described anew while locked: dressed again, once
    const {stateObj: dress} = Main.extensionManager.lookup('lockrice@local'), first = dress._scene?.canvas;
    let gone = false;
    first?.connect('destroy', () => (gone = true));
    Main.layoutManager._monitorsChanged();
    await wait(3000);
    note(`${first && gone && dress._scene?.canvas.mapped ? 'PASS' : 'FAIL'} one shape after the screens changed`);
    Main.screenShield.showDialog();
    await wait(5000);
    Main.screenShield._dialog._showPrompt();
    await wait(3000);
    const {_promptBox: page} = Main.screenShield._dialog;
    note(`${page.mapped && page.opacity === 255 ? 'PASS' : 'FAIL'} the password page is there`);
    await shot('3-password');
    Main.screenShield.deactivate(false);
    await wait(8000);
    await shot('4-unlocked');
    states('end');
}

// opens each menu and photographs the goo growing, settled, closing and gone
async function parasite() {
    try {
        GLib.spawn_async(null, [GLib.get_home_dir() + '/.local/bin/isled'], null, GLib.SpawnFlags.DEFAULT, null);
    } catch (e) {}
    await wait(6000);
    const P = globalThis.__parasiteTest;
    note(`parasite ${P ? `parts: ${P.partNames.join(', ')}` : 'MISSING'}`);
    if (!P)
        return;
    const taskbar = (global.zorinTaskbar?.panels ?? []).map(p => p?.panel?.statusArea?.['zorin-menu']).find(Boolean);
    const menus = [['quick', Main.panel.statusArea.quickSettings?.menu], ['zorin', taskbar?._menu]];
    for (const [name, menu] of menus) {
        if (!menu) {
            note(`menu ${name} MISSING`);
            continue;
        }
        menu.open(true);
        {
            const src = menu.sourceActor;
            const [x, y] = src.get_transformed_position(), [w, h] = src.get_transformed_size();
            const node = src.get_theme_node();
            const m = [0, 1, 2, 3].map(side => node.get_margin(side));
            note(`menu ${name} source ${src.constructor.name} at ${x},${y} size ${w}x${h} margins(t,r,b,l)=${m} radius=${node.get_border_radius(0)}`);
        }
        for (const t of [0.15, 0.45, 0.8]) {
            P.freeze(t);
            await wait(700);
            await shot(`${name}-a-open-${t}`);
        }
        P.unfreeze();
        await wait(3500);
        await shot(`${name}-b-settled`);
        menu.close(true);
        await wait(30);
        P.freeze(0.5);
        await wait(700);
        await shot(`${name}-c-closing`);
        P.unfreeze();
        await wait(3500);
        await shot(`${name}-d-closed`);
        note(`menu ${name} open=${menu.isOpen} goo-left=${P.shownCount}`);
    }
}

async function parasiteSwitches() {
    const P = globalThis.__parasiteTest;
    const menu = Main.panel.statusArea.quickSettings?.menu;
    if (!P || !menu)
        return note('FAIL missing Parasite or Quick Settings');
    const settings = new Gio.Settings({
        settings_schema: Gio.SettingsSchemaSource.new_from_directory(
            `${GLib.get_user_data_dir()}/gnome-shell/extensions/parasite@local/schemas`,
            Gio.SettingsSchemaSource.get_default(), false).lookup('org.gnome.shell.extensions.parasite', false),
    });
    const check = (ok, text) => note(`${ok ? 'PASS' : 'FAIL'} ${text}`);
    const all = ['menus', 'switcher', 'dialogs', 'windows', 'island', 'reactions'];
    function parts(label, off) {
        const expected = all.filter(key => key !== off);
        const names = P.partNames;
        check(names.length === expected.length && expected.every(key => names.includes(key)),
            `${label} parts=${names.join(',')}`);
    }
    async function toggle(key, on) {
        settings.set_boolean(key, on);
        await wait(250);
        parts(`${key} ${on ? 'on' : 'off'}`, on ? null : key);
    }
    const original = menu.box.get_style();
    async function open() {
        P.manual(true);
        menu.open(true);
        for (let i = 0; i < 180; i++) {
            P.advance(1 / 60);
            await wait(8);
        }
        const menus = P._parts.find(part => part.name === 'menus');
        const canvas = menus?._states.get(menu)?.growth?.canvas;
        check(menu.isOpen && canvas?.visible && menu.box.get_style() !== original,
            `quick open visible=${canvas?.visible} shown=${P.shownCount}`);
        return canvas;
    }
    parts('initial');
    try {
        const canvas = await open();
        // A dropped part disappears from shownCount even if its canvas leaked.
        let destroyed = false;
        canvas?.connect('destroy', () => { destroyed = true; });
        await toggle('menus', false);
        const left = P._parts.filter(part => part.shownCount && part.name !== 'island').map(part => part.name);   // an alert may pop meanwhile
        check(destroyed && !left.length, `destroyed=${destroyed} goo-left=${left}`);
        check(menu.isOpen && menu.box.get_style() === original && menu.box.opacity === 255,
            `quick still open=${menu.isOpen} style=${menu.box.get_style()} opacity=${menu.box.opacity}`);
        await shot('switches-menus-off');
        menu.close(true);
        await wait(600);
        await toggle('menus', true);
        await open();
        menu.close(true);
        await wait(400);
        let k = 0;
        for (; k < 240; k++) {
            const busy = P.advance(1 / 60);
            await wait(8);
            if (!busy)
                break;
        }
        check(k < 240 && !menu.isOpen && P.shownCount === 0 && menu.box.get_style() === original,
            `menu quick closed in ${k} frames, goo-left=${P.shownCount}`);
        P.manual(false);
        for (const key of ['windows', 'island']) {
            await toggle(key, false);
            await toggle(key, true);
        }
    } finally {
        menu.close(false);
        P.manual(false);
        await wait(800);
    }
}

async function islehomeBezel() {
    const B = globalThis.__barstylesTest;
    const H = globalThis.__isleHomeTest;
    if (!B || !H)
        return note('FAIL missing Bar Styles or Isle Home');
    const before = B.mode();
    function find(actor, style) {
        if (!actor.mapped)
            return null;
        if (actor.has_style_class_name?.(style))
            return actor;
        for (const child of actor.get_children()) {
            const match = find(child, style);
            if (match)
                return match;
        }
        return null;
    }
    async function inspect(mode, label) {
        const button = find(global.stage, 'ih-preview');
        const title = button && find(button, 'isle-home-row-title')?.text;
        const detail = button && find(button, 'ih-detail')?.text;
        // with the wallpaper picker running the card is Wallpaper & feel, its detail starting with the bar style
        const picker = globalThis.__deskwidgetsTest?.looks;
        const ok = B.mode() === mode && (picker ? title === 'Wallpaper & feel' && detail?.startsWith(label)
            : title === 'Bar style' && detail === label);
        note(`${ok ? 'PASS' : 'FAIL'} mode=${B.mode()} tile=${title} / ${detail}`);
        await shot('islehome-' + mode);
        return button;
    }
    try {
        B.setMode('bezel');
        await wait(3500);
        for (let i = 0; i < 10 && !H.openHome(); i++)
            await wait(1000);
        await wait(4000);
        const button = await inspect('bezel', 'Bezel');
        if (!button)
            return;
        const pointer = globalThis._shotTestDevices[1];
        const [x, y] = button.get_transformed_position();
        const [w, h] = button.get_transformed_size();
        pointer.notify_absolute_motion(GLib.get_monotonic_time(), x + w / 2, y + h / 2);
        await wait(150);
        pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
        await wait(60);
        pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
        await wait(3500);
        // the card opens the wallpaper picker; without it, it cycles the bar style
        const picker = globalThis.__deskwidgetsTest?.looks?.picker;
        if (picker) {
            note(`${picker.opened ? 'PASS' : 'FAIL'} the card opens the wallpaper picker`);
            picker.close();
            B.setMode('grouped');
            await wait(2500);
            for (let i = 0; i < 10 && !H.openHome(); i++)
                await wait(1000);
            await wait(3000);
        }
        await inspect('grouped', 'Grouped');
    } finally {
        const kb = globalThis._shotTestDevices[0];
        for (const state of [Clutter.KeyState.PRESSED, Clutter.KeyState.RELEASED])
            kb.notify_keyval(GLib.get_monotonic_time(), Clutter.KEY_Escape, state);
        await wait(1500);
        B.setMode(before);
        await wait(2500);
        note(`${B.mode() === before ? 'PASS' : 'FAIL'} restore ${before} mode=${B.mode()}`);
    }
}

// Wallpaper & feel: the grid menu (tiles, no Dashboard), the picker poured from the island, a wallpaper applied
// with the goo wave, a pinned and an automatic accent, closing by a click outside, then Isle Home's card and arrows
async function looksScenario() {
    const L = globalThis.__deskwidgetsTest?.looks;
    if (!L)
        return note('FAIL no wallpaper picker (deskwidgets looks)');
    const ok = (cond, what) => note(`${cond ? 'PASS' : 'FAIL'} ${what}`);
    const pointer = globalThis._shotTestDevices[1];
    async function click(actor, dx = 0.5, dy = 0.5) {
        // a wallpaper card may be scrolled out of the picker's view: bring it in first
        const card = L.picker.cards?.find(c => c.actor === actor);
        if (card && L.picker.scroller) {
            const adjustment = L.picker.scroller.hadjustment;
            adjustment.value = Math.max(0, card.actor.get_allocation_box().x1 - 40);
            await wait(300);
        }
        const [x, y] = actor.get_transformed_position();
        const [w, h] = actor.get_transformed_size();
        pointer.notify_absolute_motion(GLib.get_monotonic_time(), x + w * dx, y + h * dy);
        await wait(150);
        pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
        await wait(60);
        pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
    }
    const actors = actor => [actor, ...actor.get_children().flatMap(child => actors(child))];
    const labels = actor => actors(actor).filter(a => a instanceof St.Label && a.mapped).map(a => a.text);
    function find(actor, style, list = []) {
        if (actor.mapped && actor.has_style_class_name?.(style))
            list.push(actor);
        for (const child of actor.get_children())
            find(child, style, list);
        return list;
    }
    const accentFile = () => {
        try {
            return new TextDecoder().decode(GLib.file_get_contents(GLib.get_user_config_dir() + '/goo-accent')[1]).trim();
        } catch {
            return '';
        }
    };
    const clockColor = () => {
        const ext = Main.extensionManager.lookup('modernclock@gnome-port');
        if (!ext)
            return null;
        const source = Gio.SettingsSchemaSource.new_from_directory(ext.dir.get_child('schemas').get_path(),
            Gio.SettingsSchemaSource.get_default(), false);
        return new Gio.Settings({settings_schema: source.lookup('org.gnome.shell.extensions.modernclock', false)})
            .get_string('time-color');
    };
    const rgba = hex => `rgba(${[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(',')},1)`;

    await wait(4000);
    const bar = Main.extensionManager.lookup('barstyles@local')?.stateObj;
    const menu = Main.panel.statusArea['barstyles@local']?.menu;
    if (!menu || !bar)
        return note('FAIL no grid menu');
    menu.open(false);
    await wait(900);
    const texts = labels(menu.box);
    ok(!texts.some(t => t.startsWith('Dashboard')), 'no Dashboard in the grid menu: ' + JSON.stringify(texts));
    ok(['Spread', 'Grouped', 'Island', 'Bezel'].every(t => texts.includes(t)), 'four bar tiles');
    ok(texts.includes('Wallpaper & feel'), 'Wallpaper & feel item');
    await shot('1-menu');
    await click(bar._looksItem);
    for (const name of ['2a-pour', '2b-pour'])
        await (async () => { await wait(120); await shot(name); })();
    await wait(2000);
    ok(L.picker.opened, 'picker opens from the menu');
    await shot('2-picker');
    for (let i = 0; i < 40 && L.picker.cards.filter(c => c.accent).length < Math.min(5, L.picker.cards.length); i++)
        await wait(500);
    const dressed = L.picker.cards.filter(c => c.accent);
    ok(L.picker.cards.length > 3 && dressed.length >= 5, `cards ${L.picker.cards.length}, previews ${dressed.length}`);
    note('accents ' + dressed.slice(0, 8).map(c => GLib.path_get_basename(c.path) + '=' + c.accent).join(' '));
    await shot('3-picker-previews');

    // you may have pinned colours of your own: the checks start from the wallpapers'
    dressed.forEach(c => L.remember(c.path, {feel: 'auto'}));
    const target = dressed.find(c => c.path !== L.current && /\.jpe?g$/i.test(c.path));
    const before = L.current;
    await click(target.actor);
    for (let i = 0; i < 8; i++)
        await (async () => { await wait(150); await shot('4-wave-' + i); })();
    await wait(3500);
    ok(L.current === target.path && L.current !== before, 'wallpaper is now ' + GLib.path_get_basename(L.current ?? '') + ' (wanted ' + GLib.path_get_basename(target.path) + ', was ' + GLib.path_get_basename(before ?? '') + ')');
    ok(accentFile() === target.accent, `accent file ${accentFile()} = ${target.accent}`);
    const clock = clockColor();
    ok(clock === null || clock === rgba(target.accent), 'Modern Clock colour ' + clock);
    await shot('5-after');

    const swatch = L.picker.swatches[1];
    await click(swatch);
    await wait(1000);
    ok(L.feel === swatch._color && accentFile() === swatch._color, 'pinned colour ' + L.feel);
    await shot('6-pinned');
    await click(L.picker.auto);
    await wait(1000);
    ok(L.feel === 'auto' && accentFile() === target.accent, 'back to the wallpaper colour ' + accentFile());

    // each wallpaper keeps its own feel and bar style: A gets a pinned colour and its own bar, B is left alone
    const B2 = Main.extensionManager.lookup('barstyles@local')?.stateObj;
    const defaultBar = B2.mode;
    await click(L.picker.swatches[2]);
    await wait(800);
    await click(L.picker.barChip);
    await wait(2500);
    const aBar = B2.mode, aColor = L.picker.swatches[2]._color;
    ok(aBar !== defaultBar && L.feel === aColor, `A: colour ${L.feel}, bar ${aBar} (default ${defaultBar})`);
    const other = L.picker.cards.find(c => c.accent && c.path !== target.path && c.path !== before && /\.jpe?g$/i.test(c.path));
    await click(other.actor);
    await wait(6000);
    ok(L.current === other.path && L.feel === 'auto' && accentFile() === other.accent,
        `B keeps its own colour: feel ${L.feel}, accent ${accentFile()} = ${other.accent}`);
    const bBar = L.lookFor(other.path).bar ?? defaultBar;
    ok(B2.mode === bBar, `B gets its own bar or the default: ${B2.mode} (${bBar})`);
    await shot('6b-other');
    await click(target.actor);
    await wait(6000);
    ok(L.current === target.path && L.feel === aColor && accentFile() === aColor, `back on A: colour ${accentFile()}`);
    ok(B2.mode === aBar, `back on A: bar ${B2.mode}`);
    await shot('6c-back');
    await click(L.picker.auto);
    await wait(500);

    const m = Main.layoutManager.primaryMonitor;
    pointer.notify_absolute_motion(GLib.get_monotonic_time(), m.x + m.width / 2, m.y + m.height - 120);
    await wait(150);
    pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
    await wait(60);
    pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
    await wait(1500);
    ok(!L.picker.opened && !Main.uiGroup.get_children().some(a => a.name === 'looks-space'), 'a click outside closes it');
    await shot('7-closed');

    const H = globalThis.__isleHomeTest;
    if (!H)
        return note('FAIL no Isle Home');
    for (let i = 0; i < 10 && !H.openHome(); i++)
        await wait(1000);
    await wait(4000);
    const card = find(global.stage, 'ih-preview')[0];
    const cardTexts = card ? labels(card) : [];
    ok(cardTexts.includes('Wallpaper & feel'), 'Isle Home card: ' + JSON.stringify(cardTexts));
    await shot('8-islehome');
    const arrows = card ? find(card, 'ih-wall-arrow') : [];
    const was = L.current;
    if (arrows.length === 2)
        await click(arrows[1]);
    await wait(5000);
    ok(L.current !== was, 'Isle arrow changed the wallpaper to ' + GLib.path_get_basename(L.current ?? ''));
    await shot('9-isle-next');
    const again = find(global.stage, 'ih-preview')[0];
    if (again)
        await click(again, 0.5, 0.6);
    await wait(2500);
    ok(L.picker.opened, 'Isle Home card opens the picker');
    for (let i = 0; i < 20 && !L.picker.cards.length; i++)
        await wait(250);
    ok(L.picker.cards.some(c => c.path === before), 'the first wallpaper is still offered: ' + GLib.path_get_basename(before ?? ''));
    await shot('10-picker-from-isle');
    L.picker.close();
    await wait(1500);
    // the wallpaper button in Isle Home's top row
    for (let i = 0; i < 10 && !H.openHome(); i++)
        await wait(1000);
    await wait(4000);
    const isleButton = find(global.stage, 'ih-action').find(a => a.accessible_name === 'Wallpaper & feel');
    ok(!!isleButton, 'wallpaper button in Isle');
    await shot('11-isle-button');
    if (isleButton)
        await click(isleButton);
    await wait(2500);
    ok(L.picker.opened, 'the Isle button opens the picker');
    await shot('12-picker-from-button');
    L.picker.close();
    await wait(1500);
    ok(L.settings.get_strv('looks-toggle').length === 0, 'no keyboard shortcut by default');
}

// steps each menu's close by hand, a 60 fps frame at a time, photographing it to the frame the goo is removed
async function parasiteClose() {
    const P = globalThis.__parasiteTest;
    if (!P)
        return note('parasite MISSING');
    const taskbar = (global.zorinTaskbar?.panels ?? []).map(p => p?.panel?.statusArea?.['zorin-menu']).find(Boolean);
    for (const [name, menu] of [['quick', Main.panel.statusArea.quickSettings?.menu], ['zorin', taskbar?._menu]]) {
        if (!menu) {
            note(`menu ${name} MISSING`);
            continue;
        }
        P.manual(true);
        menu.open(true);
        // like real frames: GNOME lays the menu out and draws between steps
        for (let i = 0; i < 180; i++) {
            P.advance(1 / 60);
            await wait(8);
        }
        await wait(600);
        await shot(`${name}-0-open`);
        menu.close(true);
        await wait(400);
        let k = 0;
        for (; k < 240; k++) {
            const busy = P.advance(1 / 60);
            await wait(8);
            const pad = String(k).padStart(3, '0');
            if (!busy) {
                await wait(200);
                await shot(`${name}-${pad}-gone`);
                break;
            }
            if (k % 2 === 0)
                await shot(`${name}-${pad}`);
        }
        note(`menu ${name} closed in ${k} frames, goo-left=${P.shownCount}`);
        P.manual(false);
    }
}

// opens two apps, then Alt+Tab: photographs the goo growing, settled, being swallowed and gone.
// byFrame: steps the close by hand a 60 fps frame at a time instead, to the frame the goo is removed.
async function switcher(byFrame) {
    const P = globalThis.__parasiteTest;
    note(`parasite ${P ? `parts: ${P.partNames.join(', ')}` : 'MISSING'}`);
    if (!P)
        return;
    for (const id of ['org.gnome.Calculator.desktop', 'org.gnome.TextEditor.desktop'])
        Shell.AppSystem.get_default().lookup_app(id)?.activate();
    await wait(9000);
    note(`windows ${global.get_window_actors().length}`);
    await shot('s-0-desktop');
    const popup = new AltTab.AppSwitcherPopup();
    popup._resetNoModsTimeout = () => {};   // no Alt key held in a test: keep it up until we close it
    note(`switcher shown ${popup.show(false, 'switch-applications', 0)}`);
    if (byFrame) {
        P.manual(true);
        await wait(400);
        for (let i = 0; i < 180; i++) {
            P.advance(1 / 60);
            await wait(8);
        }
        await shot('s-1-open');
        popup.fadeAndDestroy();
        await wait(400);
        let k = 0;
        for (; k < 240; k++) {
            const busy = P.advance(1 / 60);
            await wait(8);
            const pad = String(k).padStart(3, '0');
            if (!busy) {
                await wait(200);
                await shot(`s-2-${pad}-gone`);
                break;
            }
            if (k % 2 === 0)
                await shot(`s-2-${pad}`);
        }
        note(`switcher closed in ${k} frames, goo-left=${P.shownCount}`);
        P.manual(false);
        return;
    }
    await wait(400);
    for (const t of [0.15, 0.45, 0.8]) {
        P.freeze(t);
        await wait(700);
        await shot(`s-a-open-${t}`);
    }
    P.unfreeze();
    await wait(3500);
    await shot('s-b-settled');
    popup.fadeAndDestroy();
    await wait(30);
    P.freeze(0.5);
    await wait(700);
    await shot('s-c-closing');
    P.unfreeze();
    await wait(3500);
    await shot('s-d-closed');
    note(`switcher goo-left=${P.shownCount}`);
}

// a Power Off dialog made of GNOME's own dialog pieces: growing, settled, closing, gone; its close step by step;
// then Alt+F2 (a dialog GNOME keeps and reuses) opened, closed and opened again
async function dialogs() {
    const P = globalThis.__parasiteTest;
    note(`parasite ${P ? `parts: ${P.partNames.join(', ')}` : 'MISSING'}`);
    if (!P)
        return;
    const powerOff = () => {
        const d = new ModalDialog.ModalDialog({styleClass: 'end-session-dialog'});
        d.contentLayout.add_child(new Dialog.MessageDialogContent({title: 'Power Off',
            description: 'The system will power off automatically in 60 seconds.'}));
        d.addButton({label: 'Cancel', action: () => d.close(), key: Clutter.KEY_Escape});
        d.addButton({label: 'Restart', action: () => {}});
        d.addButton({label: 'Power Off', action: () => {}, default: true});
        return d;
    };
    let d = powerOff();
    d.open();
    await wait(300);
    for (const t of [0.15, 0.45, 0.8]) {
        P.freeze(t);
        await wait(700);
        await shot(`d-a-open-${t}`);
    }
    P.unfreeze();
    await wait(3500);
    await shot('d-b-settled');
    d.close();
    await wait(30);
    P.freeze(0.5);
    await wait(700);
    await shot('d-c-closing');
    P.unfreeze();
    await wait(3500);
    await shot('d-d-closed');
    note(`dialog goo-left=${P.shownCount}`);

    // the close, a 60 fps frame at a time, to the frame the goo is removed
    d = powerOff();
    P.manual(true);
    d.open();
    await wait(300);
    for (let i = 0; i < 180; i++) {
        P.advance(1 / 60);
        await wait(8);
    }
    await shot('e-0-open');
    d.close();
    await wait(400);
    let k = 0;
    for (; k < 240; k++) {
        const busy = P.advance(1 / 60);
        await wait(8);
        const pad = String(k).padStart(3, '0');
        if (!busy) {
            await wait(200);
            await shot(`e-1-${pad}-gone`);
            break;
        }
        if (k % 2 === 0)
            await shot(`e-1-${pad}`);
    }
    note(`dialog closed in ${k} frames, goo-left=${P.shownCount}`);
    P.manual(false);

    // Alt+F2: kept and reused by GNOME
    for (const round of [1, 2]) {
        Main.openRunDialog();
        await wait(3500);
        await shot(`r-${round}-open`);
        const run = Main.layoutManager.modalDialogGroup.get_children().filter(c => c instanceof ModalDialog.ModalDialog);
        note(`dialogs open: ${run.map(c => `${c.constructor.name}:${c.state}`).join(', ')}`);
        run.forEach(c => c.close(global.get_current_time()));
        await wait(3500);
        note(`after close: ${run.map(c => `${c.constructor.name}:${c.state}:${c.visible}`).join(', ')}`);
        await shot(`r-${round}-closed`);
        note(`run dialog round ${round} goo-left=${P.shownCount}`);
    }
    // one that GNOME throws away after its goo has already gone back up
    const late = new ModalDialog.ModalDialog({destroyOnClose: false});
    late.open();
    await wait(1500);
    late.close();
    await wait(2500);
    const kept = P._parts.find(p => p.name === 'dialogs')._states, before = kept.size;
    late.destroy();
    await wait(300);
    note(`${kept.size === before - 1 ? 'PASS' : 'FAIL'} a dialog thrown away later is let go of (${before} to ${kept.size})`);
}

// what a click would land on, all along the top bar, against where each top-bar item is drawn
function pickmap() {
    const label = actor => {
        for (let a = actor; a; a = a.get_parent()) {
            if (a === Main.panel)
                return 'panel (empty)';
            if (a.name === 'isleIsland')
                return 'isle island';
            const n = a.constructor?.name ?? '?';
            if (a._delegate?.menu !== undefined || /Button|Indicator|QuickSettings|DateMenu|Menu/.test(n))
                return `${n}${a.accessible_name ? `(${a.accessible_name})` : ''}`;
        }
        return `${actor?.constructor?.name ?? 'nothing'}${actor?.name ? `#${actor.name}` : ''}`;
    };
    const y = Math.round(Main.panel.get_transformed_position()[1] + Main.panel.height / 2);
    let run = null;
    const runs = [];
    for (let x = 0; x <= global.screen_width; x += 8) {
        const what = x < global.screen_width ? label(global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, x, y)) : null;
        if (!run || run.what !== what) {
            if (run)
                runs.push(`${run.from}-${x}: ${run.what}`);
            run = {from: x, what};
        }
    }
    note(`click map at y=${y}:\n  ${runs.join('\n  ')}`);
    for (const box of [Main.panel._leftBox, Main.panel._centerBox, Main.panel._rightBox]) {
        for (const child of box.get_children()) {
            if (!child.visible)
                continue;
            const [x] = child.get_transformed_position(), [w] = child.get_transformed_size();
            const inner = child.get_first_child?.();
            note(`drawn ${box.name || box.style_class}: ${label(inner ?? child)} ${Math.round(x)}-${Math.round(x + w)} (box translation ${box.translation_x})`);
        }
    }
}

// real clicks (virtual mouse) all along the top bar: which menu opens at each point
async function clickmap() {
    const pointer = globalThis._shotTestDevices[1];
    const menus = () => {
        const all = [];
        const panels = new Set([Main.panel, ...(global.zorinTaskbar?.panels ?? []).map(p => p?.panel)]);
        for (const panel of panels) {
            for (const [key, button] of Object.entries(panel?.statusArea ?? {})) {
                for (const menu of [button?.menu, button?._menu]) {
                    if (menu?.isOpen)
                        all.push(key);
                }
            }
        }
        return all;
    };
    const y = Math.round(Main.panel.get_transformed_position()[1] + Main.panel.height / 2);
    const runs = [];
    let run = null;
    for (let x = 4; x < global.screen_width; x += 24) {
        const t = GLib.get_monotonic_time();
        pointer.notify_absolute_motion(t, x, y);
        await wait(60);
        pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
        await wait(40);
        pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
        await wait(250);
        const open = menus().join('+') || '-';
        // a menu opened by a click that was not on its button (as drawn right now): a ghost button
        for (const panel of new Set([Main.panel, ...(global.zorinTaskbar?.panels ?? []).map(p => p?.panel)])) {
            for (const [key, button] of Object.entries(panel?.statusArea ?? {})) {
                for (const menu of [button?.menu, button?._menu]) {
                    if (!menu?.isOpen)
                        continue;
                    const [bx] = menu.sourceActor.get_transformed_position(), [bw] = menu.sourceActor.get_transformed_size();
                    const seen = menu.sourceActor.get_paint_opacity?.() ?? 255;
                    if (x < bx || x > bx + bw || seen === 0)
                        note(`GHOST: click at ${x} opened ${key}, drawn at ${Math.round(bx)}-${Math.round(bx + bw)} opacity ${seen}`);
                }
            }
        }
        if (!run || run.open !== open) {
            if (run)
                runs.push(`${run.from}-${x}: ${run.open}`);
            run = {from: x, open};
        }
        // close whatever opened, and wait for it to be gone
        Main.panel.menuManager?.activeMenu?.close(0);
        for (const panel of [Main.panel, ...(global.zorinTaskbar?.panels ?? []).map(p => p?.panel)])
            Object.values(panel?.statusArea ?? {}).forEach(b => [b?.menu, b?._menu].forEach(m => m?.isOpen && m.close(0)));
        await wait(150);
    }
    runs.push(`${run.from}-${global.screen_width}: ${run.open}`);
    note(`menu opened by a click at y=${y}:\n  ${runs.join('\n  ')}`);
}

// a maximised window; a press on empty top-bar space dragged down 80 px: does the window move?
async function jitter() {
    Shell.AppSystem.get_default().lookup_app('org.gnome.TextEditor.desktop')?.activate();
    await wait(6000);
    const win = global.get_window_actors().map(a => a.meta_window).find(w => w.get_window_type() === Meta.WindowType.NORMAL);
    if (!win)
        return note('jitter: no window');
    win.maximize(Meta.MaximizeFlags.BOTH);
    await wait(1500);
    const before = win.get_frame_rect();
    let grabs = 0;
    const grabId = global.display.connect('grab-op-begin', () => grabs++);
    const pointer = globalThis._shotTestDevices[1];
    const y = Math.round(Main.panel.get_transformed_position()[1] + Main.panel.height / 2);
    const x = 400;   // far left of the bar: empty in the grouped look
    pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
    await wait(100);
    pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
    await wait(100);
    for (let i = 1; i <= 8; i++) {
        pointer.notify_absolute_motion(GLib.get_monotonic_time(), x + i * 5, y + i * 10);
        await wait(40);
    }
    await wait(200);
    const during = win.get_frame_rect();
    pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
    await wait(800);
    const after = win.get_frame_rect();
    const r = q => `${q.x},${q.y} ${q.width}x${q.height}`;
    global.display.disconnect(grabId);
    note(`jitter: window grabs started by the press: ${grabs}; before ${r(before)} during ${r(during)} after ${r(after)}`);
}

// what is drawn on top vs what takes a click, at every point of the top bar: a panel button taking the click where
// the island is drawn on top is a ghost
function ghostSweep(tag) {
    const y = Math.round(Main.panel.get_transformed_position()[1] + Main.panel.height / 2);
    const inIsland = a => {
        for (; a; a = a.get_parent()) {
            if (a.name === 'isleIsland')
                return true;
        }
        return false;
    };
    const buttonOf = a => {
        for (; a; a = a.get_parent()) {
            if (a === Main.panel)
                return null;
            if (a.menu !== undefined || a._menu !== undefined)
                return a;
        }
        return null;
    };
    const runs = [];
    let run = null;
    for (let x = 0; x < global.screen_width; x += 4) {
        const drawn = global.stage.get_actor_at_pos(Clutter.PickMode.ALL, x, y);
        const clicked = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, x, y);
        const button = buttonOf(clicked);
        const ghost = button && (inIsland(drawn) || (button.get_paint_opacity?.() ?? 255) === 0);
        const what = ghost ? `GHOST ${button.accessible_name || button.constructor.name} under ${inIsland(drawn) ? 'island' : 'nothing visible'}` : null;
        if (what !== run?.what) {
            if (run?.what)
                runs.push(`${run.from}-${x}: ${run.what}`);
            run = {from: x, what};
        }
    }
    if (run?.what)
        runs.push(`${run.from}-${global.screen_width}: ${run.what}`);
    const island = Main.layoutManager.uiGroup.get_children().find(a => a.name === 'isleIsland');
    const [ix] = island?.get_transformed_position() ?? [0], [iw] = island?.get_transformed_size() ?? [0];
    note(`${tag}: island ${Math.round(ix)}-${Math.round(ix + iw)}; ghosts: ${runs.length ? runs.join('; ') : 'none'}`);
}

// with one top-bar menu open, slide the pointer across the bar without clicking: which menu is open at each x
async function hoverSweep(tag) {
    const pointer = globalThis._shotTestDevices[1];
    const y = Math.round(Main.panel.get_transformed_position()[1] + Main.panel.height / 2);
    const openNow = () => Object.entries(Main.panel.statusArea).filter(([, b]) => b?.menu?.isOpen || b?._menu?.isOpen).map(([k]) => k).join('+') || '-';
    pointer.notify_absolute_motion(GLib.get_monotonic_time(), global.screen_width - 300, y);
    Main.panel.statusArea.quickSettings.menu.open(false);
    await wait(500);
    const runs = [];
    let run = null;
    for (let x = global.screen_width - 300; x > 0; x -= 12) {
        pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
        await wait(60);
        const open = openNow();
        if (open !== run?.open) {
            if (run)
                runs.push(`${x + 12}-${run.from}: ${run.open}`);
            run = {from: x, open};
        }
    }
    runs.push(`0-${run.from}: ${run.open}`);
    Main.panel.menuManager.activeMenu?.close(0);
    note(`${tag} hover (right to left) with a menu open:\n  ${runs.join('\n  ')}`);
    await wait(500);
}

async function bar() {
    // Isle's helper, so the island sits at its idle size as on the real desktop
    try {
        GLib.spawn_async(null, [GLib.get_home_dir() + '/.local/bin/isled'], null, GLib.SpawnFlags.DEFAULT, null);
    } catch (e) {
        note(`isled: ${e.message}`);
    }
    for (const [key, icon] of [['fake-folder', 'folder-symbolic'], ['fake-grid', 'view-app-grid-symbolic'],
        ['fake-cloud', 'weather-overcast-symbolic']]) {
        const button = new PanelMenu.Button(0.5, key);
        button.add_child(new St.Icon({icon_name: icon, style_class: 'system-status-icon'}));
        button.menu.addMenuItem(new PopupMenu.PopupMenuItem(`${key} menu`));
        Main.panel.addToStatusArea(key, button, 0, 'right');
    }
    await wait(8000);
    await shot('b-1-idle');
    ghostSweep('idle');
    await hoverSweep('idle');

    // the island grows: the pointer over it
    const pointer = globalThis._shotTestDevices[1];
    const y = Math.round(Main.panel.get_transformed_position()[1] + Main.panel.height / 2);
    pointer.notify_absolute_motion(GLib.get_monotonic_time(), global.screen_width / 2, y);
    for (const ms of [150, 400, 1200]) {
        await wait(ms);
        ghostSweep(`island hovered +${ms}ms`);
    }
    await shot('b-2-hovered');

    // pointer away: the island shrinks back, the icons must come back and work again
    pointer.notify_absolute_motion(GLib.get_monotonic_time(), 200, global.screen_height / 2);
    await wait(3000);
    await shot('b-3-unhovered');
    ghostSweep('after the island shrank back');
    const works = [];
    for (const key of ['barstyles@local', 'fake-cloud', 'fake-grid', 'fake-folder', 'quickSettings']) {
        const button = Main.panel.statusArea[key];
        const [bx] = button.get_transformed_position(), [bw] = button.get_transformed_size();
        const x = Math.round(bx + bw / 2);
        pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
        await wait(80);
        pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
        await wait(40);
        pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
        await wait(300);
        works.push(`${key}@${x}: ${button.menu?.isOpen ? 'opens' : 'NOTHING'} (opacity ${button.get_paint_opacity()})`);
        button.menu?.close(0);
        pointer.notify_absolute_motion(GLib.get_monotonic_time(), 200, global.screen_height / 2);
        await wait(600);
    }
    note(`clicking each icon after: ${works.join(', ')}`);

    // the jitter: a maximised window, a press on empty bar space
    Shell.AppSystem.get_default().lookup_app('org.gnome.TextEditor.desktop')?.activate();
    await wait(6000);
    const win = global.get_window_actors().map(a => a.meta_window).find(w => w.get_window_type() === Meta.WindowType.NORMAL);
    if (!win)
        return note('jitter: no window');
    win.maximize(Meta.MaximizeFlags.BOTH);
    await wait(1500);
    for (const x of [400, Math.round(global.screen_width * 0.43), Math.round(global.screen_width * 0.57), global.screen_width - 400]) {
        pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
        await wait(300);
        const lands = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, x, y);
        const drag = Main.panel._getDraggableWindowForPosition?.(x);
        const focusBefore = global.display.focus_window?.title;
        const rects = [];
        let grabs = 0;
        const grabId = global.display.connect('grab-op-begin', () => grabs++);
        const r = () => {
            const q = win.get_frame_rect();
            return `${q.x},${q.y} ${q.width}x${q.height}`;
        };
        pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
        for (let i = 0; i < 4; i++) {
            await wait(30);
            rects.push(r());
        }
        pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
        for (let i = 0; i < 6; i++) {
            await wait(50);
            rects.push(r());
        }
        global.display.disconnect(grabId);
        const open = Object.entries(Main.panel.statusArea).filter(([, b]) => b?.menu?.isOpen).map(([k]) => k);
        note(`press at x=${x}: lands on ${lands?.constructor?.name}${lands === Main.panel ? ' (empty bar)' : ''}, ` +
            `drag window ${drag?.title ?? 'none'}, grabs ${grabs}, focus ${focusBefore} -> ${global.display.focus_window?.title}, ` +
            `menus open ${open.join('+') || '-'}, window frames: ${[...new Set(rects)].join(' | ')}`);
        Main.panel.menuManager.activeMenu?.close(0);
        await wait(400);
    }
}

// every row of the top bar: which button takes a click at each x, against where that button is drawn
function rows() {
    const buttonOf = a => {
        for (; a; a = a.get_parent()) {
            if (a.menu !== undefined || a._menu !== undefined || a.constructor?.name === 'ActivitiesButton')
                return a;
        }
        return null;
    };
    const [, py] = Main.panel.get_transformed_position();
    const ph = Main.panel.height;
    note(`panel ${py}-${py + ph}, panelBox ${JSON.stringify(Main.layoutManager.panelBox.get_transformed_position())} ${Main.layoutManager.panelBox.height}`);
    // Open Bar's invisible strips that pass clicks on to a button
    const strips = new Map();
    for (const [name, w] of [['left corner strip', Main.panel.leftFittsWidget], ['right corner strip', Main.panel.rightFittsWidget]])
        if (w)
            strips.set(w, name);
    for (const box of [Main.panel._leftBox, Main.panel._centerBox, Main.panel._rightBox]) {
        for (const item of box.get_children()) {
            if (item.FittsWidget)
                strips.set(item.FittsWidget, `top strip of ${item.child?.accessible_name || item.child?.constructor.name}`);
        }
    }
    note(`Open Bar strips: ${strips.size}`);
    for (let y = 0; y < py + ph + 8; y += 4) {
        const runs = [];
        let run = null;
        for (let x = 0; x < global.screen_width; x += 2) {
            const picked = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, x, y);
            const b = buttonOf(picked);
            let what = strips.has(picked) ? `STRIP ${strips.get(picked)}` : null;
            if (!what && b) {
                const [bx] = b.get_transformed_position(), [bw] = b.get_transformed_size();
                const name = b.accessible_name || b.constructor.name;
                what = x >= bx && x <= bx + bw ? name : `${name} (drawn ${Math.round(bx)}-${Math.round(bx + bw)})`;
            }
            if (what !== run?.what) {
                if (run?.what)
                    runs.push(`${run.from}-${x}: ${run.what}`);
                run = {from: x, what};
            }
        }
        if (run?.what)
            runs.push(`${run.from}-${global.screen_width}: ${run.what}`);
        note(`y=${y}: ${runs.join('; ') || 'nothing'}`);
    }
}

// hover the island, then move away: every 50 ms, each side icon's visibility against where the island really is.
// An icon not drawn (opacity 0) while the island is not over it is a visible blink.
async function hover() {
    try {
        GLib.spawn_async(null, [GLib.get_home_dir() + '/.local/bin/isled'], null, GLib.SpawnFlags.DEFAULT, null);
    } catch (e) {}
    await wait(9000);
    const pointer = globalThis._shotTestDevices[1];
    const y = Math.round(Main.panel.get_transformed_position()[1] + Main.panel.height / 2);
    const island = Main.layoutManager.uiGroup.get_children().find(a => a.name === 'isleIsland');
    const icons = [];
    for (const box of [Main.panel._leftBox, Main.panel._rightBox])
        box.get_children().filter(c => c.visible && c.width > 1).forEach(c => icons.push(c));
    const name = c => c.get_first_child()?.accessible_name || c.get_first_child()?.constructor.name;
    let blinks = 0, samples = 0;
    const sample = async (phase, ms) => {
        for (let t = 0; t < ms; t += 50) {
            const [ix] = island.get_transformed_position(), [iw] = island.get_transformed_size();
            const row = [];
            for (const c of icons) {
                const [cx] = c.get_transformed_position(), [cw] = c.get_transformed_size();
                const covered = cx < ix + iw && cx + cw > ix;
                const shown = c.get_paint_opacity();
                if (shown === 0 && !covered) {
                    blinks++;
                    row.push(`${name(c)}:BLINK`);
                } else {
                    row.push(`${name(c)}:${shown === 0 ? 'hid' : covered ? 'under' : 'ok'}`);
                }
            }
            samples++;
            for (const c of icons) {
                const [cx] = c.get_transformed_position();
                c._shotFrom ??= cx;
                c._shotMoved = Math.max(c._shotMoved ?? 0, Math.abs(cx - c._shotFrom));
            }
            if (t % 200 === 0)
                note(`${phase} +${t}ms island ${Math.round(ix)}-${Math.round(ix + iw)} | ${row.join(' ')}`);
            if ([100, 300, 700].includes(t))
                await shot(`h-${phase}-${t}`);
            await wait(50);
        }
    };
    await shot('h-0-rest');
    pointer.notify_absolute_motion(GLib.get_monotonic_time(), global.screen_width / 2, y);
    await sample('expand', 2000);
    pointer.notify_absolute_motion(GLib.get_monotonic_time(), global.screen_width / 2, global.screen_height / 2);
    await sample('compress', 2500);
    note(`hover: ${blinks} blink samples out of ${samples * icons.length}; icons moved at most ${Math.round(Math.max(...icons.map(c => c._shotMoved ?? 0)))} px`);
}

// an app window opening and closing, with the goo held at points and the close stepped frame by frame
async function windowsGoo() {
    const P = globalThis.__parasiteTest;
    note(`parasite ${P ? `parts: ${P.partNames.join(', ')}` : 'MISSING'}`);
    if (!P)
        return;
    let mapped = null;
    const mapId = global.window_manager.connect('map', (wm, actor) => {
        if (actor.meta_window?.get_window_type() === Meta.WindowType.NORMAL)
            mapped = actor;
    });
    P.manual(true);
    Shell.AppSystem.get_default().lookup_app('org.gnome.Calculator.desktop')?.activate();
    for (let i = 0; i < 200 && !mapped; i++)
        await wait(50);
    global.window_manager.disconnect(mapId);
    if (!mapped)
        return note('windows: no window mapped');
    const win = mapped.meta_window;
    note(`windows: mapped ${win.get_title()} frame ${JSON.stringify(win.get_frame_rect())} goo=${P.shownCount}`);
    await wait(600);
    for (const t of [0.15, 0.4, 0.75]) {
        P.freeze(t);
        await wait(500);
        await shot(`w-a-open-${t}`);
    }
    P.unfreeze();
    for (let i = 0; i < 90; i++) {
        P.advance(1 / 60);
        await wait(8);
    }
    await wait(300);
    await shot('w-b-settled');
    note(`windows: after open goo=${P.shownCount}`);
    win.delete(global.get_current_time());
    await wait(60);
    for (const t of [0.15, 0.4, 0.75]) {
        P.freeze(t);
        await wait(500);
        await shot(`w-c-closing-${t}`);
    }
    P.freeze(0.4);
    P.unfreeze();
    let k = 0;
    for (; k < 120; k++) {
        const busy = P.advance(1 / 60);
        await wait(8);
        const pad = String(k).padStart(3, '0');
        if (!busy || P.shownCount === 0) {
            await wait(300);
            await shot(`w-d-${pad}-gone`);
            break;
        }
        await shot(`w-d-${pad}`);
    }
    note(`windows: closed in ${k} frames, goo=${P.shownCount}`);
    P.manual(false);
}

// Isle's Home with the added cards: opened by the test hook, then by clicking the system pill; then lock/unlock
async function islehome() {
    try {
        GLib.spawn_async(null, [GLib.get_home_dir() + '/.local/bin/isled'], null, GLib.SpawnFlags.DEFAULT, null);
    } catch (e) {}
    await wait(9000);
    const H = globalThis.__isleHomeTest;
    note(`islehome hook ${H ? 'present' : 'MISSING'}`);
    if (!H)
        return;
    await shot('i-0-rest');
    let opened = false;
    for (let i = 0; i < 10 && !opened; i++) {
        opened = H.openHome();
        if (!opened)
            await wait(1000);
    }
    note(`openHome ${opened}`);
    await wait(4000);
    await shot('i-1-home');
    note(`cards ${JSON.stringify(H.cards())}`);
    note(`state ${JSON.stringify(H.state())}`);
    const kb = globalThis._shotTestDevices[0];
    kb.notify_keyval(GLib.get_monotonic_time(), Clutter.KEY_Escape, Clutter.KeyState.PRESSED);
    kb.notify_keyval(GLib.get_monotonic_time(), Clutter.KEY_Escape, Clutter.KeyState.RELEASED);
    await wait(2000);
    await shot('i-2-closed');
    // a real click on the system pill
    const pill = Main.panel.statusArea.quickSettings;
    const [px, py] = pill.get_transformed_position(), [pw, ph] = pill.get_transformed_size();
    const pointer = globalThis._shotTestDevices[1];
    pointer.notify_absolute_motion(GLib.get_monotonic_time(), px + pw / 2, py + ph / 2);
    await wait(150);
    pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
    await wait(60);
    pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
    await wait(3500);
    await shot('i-3-pill-click');
    const island = Main.layoutManager.uiGroup.get_children().find(a => a.name === 'isleIsland');
    note(`after pill click: gnome menu open=${pill.menu.isOpen}, island ${island ? `${Math.round(island.width)}x${Math.round(island.height)}` : 'none'}, cards ${JSON.stringify(H.cards())}`);
    pointer.notify_absolute_motion(GLib.get_monotonic_time(), 200, global.screen_height / 2);
    kb.notify_keyval(GLib.get_monotonic_time(), Clutter.KEY_Escape, Clutter.KeyState.PRESSED);
    kb.notify_keyval(GLib.get_monotonic_time(), Clutter.KEY_Escape, Clutter.KeyState.RELEASED);
    await wait(2000);
    Main.screenShield.lock(false);
    await wait(7000);
    Main.screenShield.deactivate(false);
    await wait(7000);
    states('unlocked');
    note(`after unlock: hook ${globalThis.__isleHomeTest ? 'present' : 'gone'}`);
    if (globalThis.__isleHomeTest) {
        note(`reopen ${globalThis.__isleHomeTest.openHome()}`);
        await wait(4000);
        await shot('i-4-home-after-unlock');
        note(`cards ${JSON.stringify(globalThis.__isleHomeTest.cards())}`);
    }
}

// the island opening into Home and closing, with Parasite's island goo held at points, then the close stepped
async function islandGoo() {
    try {
        GLib.spawn_async(null, [GLib.get_home_dir() + '/.local/bin/isled'], null, GLib.SpawnFlags.DEFAULT, null);
    } catch (e) {}
    await wait(9000);
    const P = globalThis.__parasiteTest, H = globalThis.__isleHomeTest;
    note(`parts ${P?.partNames?.join(', ')} home ${H ? 'yes' : 'no'}`);
    if (!P || !H)
        return;
    await shot('g-0-rest');
    P.manual(true);
    H.openHome();
    await wait(150);
    for (const t of [0.15, 0.35, 0.55, 0.8]) {
        P.freeze(t);
        await wait(500);
        await shot(`g-a-open-${t}`);
    }
    P.unfreeze();
    for (let i = 0; i < 120; i++) {
        P.advance(1 / 60);
        await wait(8);
    }
    await wait(2500);
    await shot('g-b-open');
    note(`open goo=${P.shownCount}`);
    const kb = globalThis._shotTestDevices[0];
    kb.notify_keyval(GLib.get_monotonic_time(), Clutter.KEY_Escape, Clutter.KeyState.PRESSED);
    kb.notify_keyval(GLib.get_monotonic_time(), Clutter.KEY_Escape, Clutter.KeyState.RELEASED);
    await wait(120);
    for (const t of [0.15, 0.35, 0.55]) {
        P.freeze(t);
        await wait(500);
        await shot(`g-c-close-${t}`);
    }
    P.unfreeze();
    let k = 0;
    for (; k < 240; k++) {
        const busy = P.advance(1 / 60);
        await wait(8);
        const pad = String(k).padStart(3, '0');
        if (!busy) {
            await wait(300);
            await shot(`g-d-${pad}-gone`);
            break;
        }
        if (k % 2 === 0)
            await shot(`g-d-${pad}`);
    }
    note(`closed in ${k} frames, goo=${P.shownCount}`);
    P.manual(false);
}

// the bezel bar style: at rest, island open, a maximised window, fullscreen, after unlock; then back to grouped
async function bezel() {
    try {
        GLib.spawn_async(null, [GLib.get_home_dir() + '/.local/bin/isled'], null, GLib.SpawnFlags.DEFAULT, null);
    } catch (e) {}
    await wait(9000);
    const B = globalThis.__barstylesTest;
    note(`barstyles hook ${B ? B.mode() : 'MISSING'}`);
    if (!B)
        return;
    const isle = new Gio.Settings({
        settings_schema: Gio.SettingsSchemaSource.new_from_directory(
            `${GLib.get_user_data_dir()}/gnome-shell/extensions/isle@zickrian.github.io/schemas`,
            Gio.SettingsSchemaSource.get_default(), false).lookup('org.gnome.shell.extensions.isle', true),
    });
    const keys = ['top-bar-color', 'top-bar-opacity', 'top-bar-style', 'top-bar-black-with-windows', 'island-in-top-bar', 'island-theme'];
    const snap = () => keys.map(k => `${k}=${isle.get_value(k).print(false)}`).join(' ');
    const before = snap();
    note(`isle before: ${before}`);
    await shot('b-0-grouped');
    B.setMode('bezel');
    await wait(3500);
    note(`mode ${B.mode()} corners ${JSON.stringify(B.corners())}`);
    note(`isle in bezel: ${snap()}`);
    await shot('b-1-bezel');
    const pointer = globalThis._shotTestDevices[1];
    const y = Math.round(Main.panel.get_transformed_position()[1] + Main.panel.height / 2);
    pointer.notify_absolute_motion(GLib.get_monotonic_time(), global.screen_width / 2, y);
    await wait(2500);
    await shot('b-2-island-open');
    pointer.notify_absolute_motion(GLib.get_monotonic_time(), 300, global.screen_height / 2);
    await wait(2000);
    Shell.AppSystem.get_default().lookup_app('org.gnome.TextEditor.desktop')?.activate();
    await wait(6000);
    const win = global.get_window_actors().map(a => a.meta_window).find(w => w.get_window_type() === Meta.WindowType.NORMAL);
    win?.maximize(Meta.MaximizeFlags.BOTH);
    await wait(2500);
    await shot('b-3-maximised');
    win?.make_fullscreen();
    await wait(2500);
    note(`fullscreen corners ${JSON.stringify(B.corners())}`);
    await shot('b-4-fullscreen');
    win?.unmake_fullscreen();
    win?.unmaximize(Meta.MaximizeFlags.BOTH);
    await wait(2000);
    Main.screenShield.lock(false);
    await wait(7000);
    await shot('b-5-locked');
    Main.screenShield.deactivate(false);
    await wait(7000);
    states('unlocked');
    await shot('b-6-unlocked');
    note(`after unlock mode ${globalThis.__barstylesTest?.mode()}`);
    globalThis.__barstylesTest?.setMode('grouped');
    await wait(3000);
    const after = snap();
    note(`isle after back to grouped: ${after}`);
    note(`isle settings restored: ${after === before}`);
    await shot('b-7-grouped-again');
}

async function styleMenu() {
    try {
        GLib.spawn_async(null, [GLib.get_home_dir() + '/.local/bin/isled'], null, GLib.SpawnFlags.DEFAULT, null);
    } catch (e) {}
    await wait(9000);
    const button = Main.panel.statusArea['barstyles@local'];
    note(`button ${button ? 'found' : 'MISSING'} mode ${globalThis.__barstylesTest?.mode()}`);
    if (!button)
        return;
    const report = tag => {
        const [x, y] = button.get_transformed_position();
        const bp = button.menu._boxPointer;
        const [bx, by] = bp.get_transformed_position();
        const extra = Main.uiGroup.get_children().filter(a => a.visible && a !== Main.layoutManager.panelBox &&
            (a.constructor.name.includes('Goo') || a.name?.includes?.('parasite') || a.style_class?.includes?.('parasite')))
            .map(a => `${a.constructor.name}:${a.name}@${Math.round(a.x)},${Math.round(a.y)} ${Math.round(a.width)}x${Math.round(a.height)} op${a.opacity}`);
        note(`${tag}: open=${button.menu.isOpen} button@${Math.round(x)},${Math.round(y)} parent=${button.get_parent()?.get_parent()?.name ?? button.get_parent()?.name} box visible=${bp.visible} op=${bp.opacity} @${Math.round(bx)},${Math.round(by)} ${Math.round(bp.width)}x${Math.round(bp.height)} extras=${JSON.stringify(extra)}`);
        note(`${tag} uiGroup: ${Main.uiGroup.get_children().filter(a => a.visible).map(a => `${a.constructor.name}/${a.name ?? ''}`).join(' ')}`);
    };
    for (const [target, label] of [['spread', 'spread'], ['capsule', 'one island'], ['grouped', 'grouped'], ['bezel', 'bezel'], ['capsule2', 'one island']]) {
        button.menu.open(true);
        await wait(1500);
        report(`open-for-${target}`);
        await shot(`m-${target}-0-open`);
        // the menu's four tiles (Spread, Grouped, Island, Bezel)
        const id = {'spread': 'spread', 'one island': 'capsule', 'grouped': 'grouped', 'bezel': 'bezel'}[label];
        const tile = Main.extensionManager.lookup('barstyles@local')?.stateObj?._tiles?.get(id);
        note(`tile ${id} ${tile ? 'found' : 'MISSING'}`);
        if (!tile) {
            note('FAIL no tile for ' + label);
            return;
        }
        tile.emit('clicked', 1);
        for (const ms of [200, 800, 2500]) {
            await wait(ms);
            report(`after-${target}-${ms}`);
        }
        await shot(`m-${target}-1-after`);
    }
}

// Watches the grouped bar for its side groups flying back to the bar's ends (shift 0) and logs what the bar looked
// like at that moment, while the usual things happen: notifications, menus, the Code popup, the island resizing.
async function barJitter() {
    try {
        GLib.spawn_async(null, [GLib.get_home_dir() + '/.local/bin/isled'], null, GLib.SpawnFlags.DEFAULT, null);
    } catch (e) {}
    await wait(9000);
    const panel = Main.panel, left = panel._leftBox, right = panel._rightBox, center = panel._centerBox;
    let last = null, events = 0;
    const sample = tag => {
        const island = Main.layoutManager.uiGroup.get_children().find(a => a.name === 'isleIsland');
        const now = {l: left._barstylesShift ?? 0, r: right._barstylesShift ?? 0};
        // after unlock the groups must appear in place, not slide in from the ends: watch the real translation too
        const real = {l: Math.round(left.translation_x), r: Math.round(right.translation_x)};
        if (tag === 'unlocked' && left.mapped && now.l > 100 && Math.abs(real.l - now.l) > 100)
            note(`SLIDE-IN unlocked l real ${real.l} target ${now.l}`);
        if (last && ((last.l > 100 && now.l < 50) || (last.r < -100 && now.r > -50))) {
            events++;
            note(`JUMP ${tag} l ${last.l}->${now.l} r ${last.r}->${now.r} center x=${Math.round(center.x)} w=${Math.round(center.width)} ` +
                `vis=${center.visible} leftW=${Math.round(left.width)} rightW=${Math.round(right.width)} panelW=${Math.round(panel.width)} ` +
                `island=${island ? `${Math.round(island.x)},${Math.round(island.width)} vis=${island.visible} mapped=${island.mapped}` : 'none'} ` +
                `centerKids=${JSON.stringify(center.get_children().map(c => `${c.constructor.name}:${Math.round(c.width)}:${c.visible}`))} ` +
                `right x=${Math.round(right.x)} pref=${JSON.stringify(right.get_preferred_width(-1).map(Math.round))} ` +
                `kids=${JSON.stringify(right.get_children().map(c => `${c.constructor.name}:${Math.round(c.width)}/${Math.round(c.get_preferred_width(-1)[1])}:${c.visible}`))} ` +
                `leftpref=${JSON.stringify(left.get_preferred_width(-1).map(Math.round))}`);
        }
        last = now;
    };
    let tag = 'idle';
    const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 50, () => {
        sample(tag);
        return GLib.SOURCE_CONTINUE;
    });
    note(`start l=${left._barstylesShift} r=${right._barstylesShift} center w=${Math.round(center.width)}`);
    await wait(5000);
    for (let i = 0; i < 3; i++) {
        tag = 'notify' + i;
        Main.notify('Test notification ' + i, 'Body text that is a bit long for the island ' + i);
        await wait(6000);
    }
    tag = 'code-popup';
    const code = Main.panel.statusArea['codepulse@local'];
    code?.menu.open(true);
    await wait(3000);
    code?.menu.close(true);
    await wait(3000);
    tag = 'quick-settings';
    Main.panel.statusArea.quickSettings?.menu.open(true);
    await wait(2000);
    Main.panel.statusArea.quickSettings?.menu.close(true);
    await wait(3000);
    tag = 'overview';
    Main.overview.show();
    await wait(3000);
    Main.overview.hide();
    await wait(4000);
    tag = 'lock';
    Main.screenShield.lock(false);
    await wait(6000);
    Main.screenShield.deactivate(false);
    tag = 'unlocked';
    await wait(9000);
    tag = 'idle-end';
    await wait(15000);
    GLib.source_remove(id);
    note(`jumps ${events}`);
}

// A top-bar button removed while its menu is open (what an add-on does when it is switched off or its screen locks):
// Parasite must put its goo away without touching the menu's already-freed actors.
async function menuDestroy() {
    for (let round = 0; round < 3; round++) {
        const button = new PanelMenu.Button(0.5, 'Destroy test');
        button.add_child(new St.Icon({icon_name: 'emblem-system-symbolic', style_class: 'system-status-icon'}));
        button.menu.addMenuItem(new PopupMenu.PopupMenuItem('One'));
        button.menu.addMenuItem(new PopupMenu.PopupMenuItem('Two'));
        Main.panel.addToStatusArea('destroy-test-' + round, button, 0, 'right');
        await wait(2500);
        button.menu.open(true);
        await wait(1200);
        note(`round ${round} open=${button.menu.isOpen} goo=${globalThis.__parasiteTest?.shownCount}`);
        button.destroy();
        await wait(1500);
        note(`round ${round} after destroy goo=${globalThis.__parasiteTest?.shownCount}`);
    }
    await shot('menudestroy');
}

// Samples the dashboard's pour: which actors exist, how big the goo canvas is and whether it is visible, at several
// moments, plus screenshots, to tell "goo not drawn" from "screenshot missed it".
async function pourProbe() {
    const d = globalThis.__deskwidgetsTest?.dashboard;
    if (!d)
        return note('no hook');
    const dump = tag => {
        const lines = [];
        const walk = (a, depth) => {
            if (depth > 3)
                return;
            const fx = a.get_effects?.().map(e => e.constructor.name).join(',');
            if (a.width * a.height > 0 && (fx || depth <= 2))
                lines.push(`${'  '.repeat(depth)}${a.constructor.name}:${a.name ?? ''} vis=${a.visible} op=${a.opacity} ${Math.round(a.x)},${Math.round(a.y)} ${Math.round(a.width)}x${Math.round(a.height)}${fx ? ' fx=' + fx : ''}`);
            a.get_children().forEach(c => walk(c, depth + 1));
        };
        Main.layoutManager.uiGroup.get_children().filter(a => /dash|deskwidgets/i.test(a.name ?? '') || a.get_effects().length)
            .forEach(a => walk(a, 0));
        note(`${tag}: ${lines.length ? '\n' + lines.join('\n') : 'nothing named dash in uiGroup'}`);
    };
    d.open();
    for (const ms of [20, 60, 120, 200]) {
        await wait(ms === 20 ? 20 : 40);
        dump('t~' + ms);
    }
    await wait(1500);
    dump('open');
    d.close();
    await wait(60);
    dump('closing');
    await wait(1000);
    note('uiGroup top: ' + Main.layoutManager.uiGroup.get_children().map(a => a.name || a.constructor.name).join(' '));
}

// The dashboard's top-bar button: a real pointer click opens it, a second click closes it, and it survives lock/unlock.
async function dashButton() {
    const check = (ok, label) => note((ok ? 'PASS ' : 'FAIL ') + label);
    const pointer = globalThis._shotTestDevices[1];
    const click = async actor => {
        const [x, y] = actor.get_transformed_position();
        const [w, h] = actor.get_transformed_size();
        pointer.notify_absolute_motion(GLib.get_monotonic_time(), x + w / 2, y + h / 2);
        await wait(300);
        pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
        pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
    };
    // without its helper Isle warns about that, right over the button
    try {
        GLib.spawn_async(null, [GLib.get_home_dir() + '/.local/bin/isled'], null, GLib.SpawnFlags.DEFAULT, null);
    } catch (e) {}
    await wait(9000);
    for (const round of ['first', 'after unlock']) {
        const button = Main.panel.statusArea['deskwidgets-dashboard'];
        const d = globalThis.__deskwidgetsTest?.dashboard;
        check(!!button && !!d, `${round}: button in the bar`);
        if (!button || !d)
            return;
        const [bx] = button.get_transformed_position();
        note(`${round}: button at x=${Math.round(bx)} in ${button.get_parent()?.get_parent()?.name}`);
        await click(button);
        await wait(1800);
        check(d.isOpen(), `${round}: click opens the dashboard`);
        check(button.has_style_pseudo_class('active'), `${round}: button looks pressed while open`);
        await shot(`dashbutton-${round === 'first' ? 1 : 3}-open`);
        await click(button);
        await wait(1500);
        check(!d.isOpen(), `${round}: second click closes it`);
        check(!button.has_style_pseudo_class('active'), `${round}: button released after close`);
        await shot(`dashbutton-${round === 'first' ? 2 : 4}-closed`);
        if (round === 'first') {
            Main.screenShield.lock(false);
            await wait(7000);
            Main.screenShield.deactivate(false);
            await wait(8000);
        }
    }
}

// Quick capture must close on Esc (and on a click outside) and give the keyboard and mouse back, in both versions:
// plain (Super+Alt+N) and clipboard (Super+Shift+N, which arrives with the clipboard text in the box).
async function captureEsc() {
    const check = (ok, label) => note((ok ? 'PASS ' : 'FAIL ') + label);
    const d = globalThis.__deskwidgetsTest?.dashboard;
    const [kbd, pointer] = globalThis._shotTestDevices;
    // raw evdev key codes: the headless virtual keyboard has no keymap for keyvals
    const CODES = {[Clutter.KEY_Escape]: 1, [Clutter.KEY_a]: 30, [Clutter.KEY_Tab]: 15, [Clutter.KEY_Return]: 28, [Clutter.KEY_Down]: 108, [Clutter.KEY_n]: 49};
    const key = async sym => {
        kbd.notify_key(GLib.get_monotonic_time(), CODES[sym], Clutter.KeyState.PRESSED);
        await wait(40);
        kbd.notify_key(GLib.get_monotonic_time(), CODES[sym], Clutter.KeyState.RELEASED);
        await wait(700);
    };
    // the full dashboard too: a real Esc key press must close it
    d.open();
    await wait(1500);
    global.stage.set_key_focus(null);
    await key(Clutter.KEY_n);
    const typing = () => global.stage.get_key_focus() instanceof Clutter.Text;
    check(d.isOpen() && typing(), 'dashboard: N starts a new card, even with nothing focused');
    await key(Clutter.KEY_Escape);
    check(d.isOpen() && !typing(), 'dashboard: Esc first closes the new card only');
    const before = global.stage.get_key_focus();
    await key(Clutter.KEY_Tab);
    check(global.stage.get_key_focus() !== before && d.isOpen(), 'dashboard: Tab moves on');
    await key(Clutter.KEY_Escape);
    await wait(800);
    note('after one Esc: open ' + d.isOpen() + ' focus ' + global.stage.get_key_focus());
    check(!d.isOpen() && !d.state().grabbed, 'dashboard: real Esc closes it and releases the keyboard');
    let under = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, global.screen_width / 2, global.screen_height / 2);
    while (under && under.name !== 'dashboard-space')
        under = under.get_parent();
    check(!under, 'dashboard: closed, it no longer takes clicks meant for the desktop');
    if (d.isOpen()) {
        await key(Clutter.KEY_Escape);
        await wait(800);
        note('after two: open ' + d.isOpen());
    }
    St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, 'copied error message from the terminal');
    await wait(500);
    for (const [name, clip] of [['plain', false], ['clipboard', true], ['clipboard, after typing', true]]) {
        d.quick(clip);
        await wait(1200);
        const st = () => JSON.stringify({pill: !!d.state().capture, grabbed: d.state().grabbed, open: d.isOpen()});
        note(`${name} opened: ${st()} focus=${global.stage.get_key_focus()?.constructor.name}`);
        if (name.includes('typing'))
            await key(Clutter.KEY_a);
        await shot('capture-' + name.replace(/[^a-z]+/g, '-'));
        await key(Clutter.KEY_Escape);
        note(`${name} after Esc: ${st()}`);
        check(!d.state().capture && !d.state().grabbed, `${name}: Esc closes it and releases the keyboard`);
        if (d.state().capture || d.state().grabbed) {
            // fall back so the next round can run
            pointer.notify_absolute_motion(GLib.get_monotonic_time(), 200, global.screen_height - 200);
            pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
            pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
            await wait(800);
            note(`${name} after click outside: ${st()}`);
        }
    }
    // a suggested board: Enter on the highlighted one, or Tab, picks it and nothing is saved yet
    for (const [name, press] of [['Down and Enter', [Clutter.KEY_Down, Clutter.KEY_Return]], ['Tab', [Clutter.KEY_Tab]]]) {
        d.quick(false);
        await wait(1200);
        const field = global.stage.get_key_focus();
        field.text = '@pers';
        field.set_cursor_position(-1);
        await wait(300);
        for (const sym of press)
            await key(sym);
        check(!!d.state().capture && field.text === '@personal ', `${name} picks the suggested board and keeps the box open: "${field.text}"`);
        await key(Clutter.KEY_Escape);
        check(!d.state().capture, `${name}: Esc still closes it`);
    }
}

// Quick capture, with real pointer clicks (the headless virtual keyboard delivers no keys): the × button closes it,
// and a click outside the pill closes it, in both versions, giving the keyboard and mouse back each time.
async function captureClose() {
    const check = (ok, label) => note((ok ? 'PASS ' : 'FAIL ') + label);
    const d = globalThis.__deskwidgetsTest?.dashboard;
    const pointer = globalThis._shotTestDevices[1];
    const clickAt = async (x, y) => {
        pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
        await wait(200);
        pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
        await wait(60);
        pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
        await wait(900);
    };
    const findClose = () => {
        let found = null;
        const walk = a => {
            if (found)
                return;
            if (a instanceof St.Button && a.label === '×' && a.mapped)
                found = a;
            a.get_children().forEach(walk);
        };
        walk(Main.uiGroup);
        return found;
    };
    St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, 'copied error message from the terminal');
    await wait(500);
    for (const [name, clip] of [['plain', false], ['clipboard', true]]) {
        d.quick(clip);
        await wait(1300);
        const close = findClose();
        check(!!close, `${name}: has a visible close button`);
        if (name === 'clipboard')
            await shot('capture-clipboard-with-close');
        if (close) {
            const [x, y] = close.get_transformed_position();
            const [w, h] = close.get_transformed_size();
            await clickAt(x + w / 2, y + h / 2);
        }
        check(!d.state().capture && !d.state().grabbed, `${name}: × closes it and releases keyboard and mouse`);
        d.quick(clip);
        await wait(1300);
        await clickAt(300, global.screen_height - 300);
        check(!d.state().capture && !d.state().grabbed, `${name}: a click outside closes it`);
    }
    // the dashboard itself still opens and closes, and nothing is left grabbed
    d.open();
    await wait(1500);
    d.close();
    await wait(1500);
    check(!d.isOpen() && !d.state().grabbed, 'dashboard still opens and closes cleanly');
}

export default class ShotTest {
    enable() {
        if (globalThis._shotTestStarted)
            return;
        globalThis._shotTestStarted = true;
        run().catch(e => note(`FAIL ${e.message}\n${e.stack}`)).finally(() => {
            note('end of the scenario');       // tests/cats.sh looks for it
            global.context.terminate();
        });
    }

    disable() {}
}

// Updates card (updatescard-test@local): real data, then fixtures, then lock/unlock rebuild
async function updatesCard() {
    const check = (ok, text) => note(`${ok ? 'PASS' : 'FAIL'} ${text}`);
    const extState = () => {
        const ext = Main.extensionManager.lookup('updatescard-test@local');
        return ext ? NAMES[ext.state] + (ext.error ? ` ${ext.error}` : '') : 'MISSING';
    };
    const state = () => JSON.stringify(globalThis.__updatesTest?.state() ?? null);
    note(`updatescard ext ${extState()}`);
    const first = globalThis.__updatesTest;
    check(!!first, 'updates test hook present');
    if (!first)
        return;
    // the card starts a real check 10 s after start(); wait for it to finish (up to 120 s)
    for (let i = 0; i < 120 && !(first.state().subtitle ?? '').startsWith('Checked'); i++)
        await wait(1000);
    note(`real ${state()}`);
    check((first.state().subtitle ?? '').startsWith('Checked') && !first.state().checking, 'real check finished');
    await shot('up-1-real');
    for (const [name, pill] of [['zero', 'All up to date'], ['forty', '40 waiting'], ['error', "Can't check"]]) {
        await first.inject(name);
        await wait(1500);
        note(`${name} ${state()}`);
        check(first.state().pill === pill, `${name} fixture pill "${first.state().pill}"`);
        await shot(`up-${name === 'zero' ? 2 : name === 'forty' ? 3 : 4}-${name}`);
        // the card must grow and shrink with its content: nothing may hang out below its background
        const card = first.card?.actor;
        if (card) {
            const bottom = Math.max(...card.get_children().filter(c => c.visible).map(c => c.y + c.height));
            check(card.height + 1 >= bottom, `${name} fits: card ${Math.round(card.height)} content ${Math.round(bottom)}`);
        }
    }
    // the host currently forces 430 logical on every card: check it still fits
    await first.inject('forty');
    first.card.actor.width = 430 * St.ThemeContext.get_for_stage(global.stage).scale_factor;
    await wait(1500);
    note(`narrow ${state()}`);
    await shot('up-3b-forty-430');
    first.card.actor.width = -1;
    await first.inject('error');
    check(!!Shell.AppSystem.get_default().lookup_app('update-manager.desktop'),
        'Software Updater app (update-manager.desktop) found (not launched)');
    if (Main.screenShield._shortLightbox)
        Main.screenShield._shortLightbox.lightOn = () => {};
    Main.screenShield.lock(false);
    await wait(8000);
    note(`locked ext ${extState()} hook=${!!globalThis.__updatesTest}`);
    check(!globalThis.__updatesTest, 'card destroyed while locked (hook cleared)');
    await shot('up-5-locked');
    Main.screenShield.deactivate(false);
    // the add-ons come back one after the other
    for (let i = 0; i < 100 && !(globalThis.__updatesTest?.state().subtitle?.startsWith('Checked')); i++)
        await wait(200);
    const second = globalThis.__updatesTest;
    note(`unlocked ext ${extState()} ${state()}`);
    check(!!second && second !== first && second.card !== first.card, 'new card instance after unlock');
    check(first.card.actor === null && first.card._sources.length === 0 && first.card._sleepId === 0,
        'old card left no timers or D-Bus subscriptions');
    check(second?.state().started && second.state().sources >= 1 && second.state().sleep, 'new card started');
    // the cache written by the real check shows immediately after the rebuild
    check((second?.state().subtitle ?? '').startsWith('Checked'), `cached result shown at once ("${second?.state().subtitle}")`);
    await shot('up-6-unlocked');
}

// Code (codepulse@local): fixtures for the GitHub tabs, the real ~/Projects for Tree (read-only), lock and unlock
async function codepulse() {
    let H = null;
    for (let i = 0; i < 20 && !(H = globalThis.__codepulseTest); i++)
        await wait(500);
    note(`codepulse hook ${H ? 'present' : 'MISSING'}`);
    if (!H)
        return;
    // the throwaway home has no ~/.gitconfig: hand over the real identity so "your commits" can be told apart
    try {
        const [, bytes] = GLib.file_get_contents((GLib.getenv('REAL_HOME') || GLib.get_home_dir()) + '/.gitconfig');
        const text = new TextDecoder().decode(bytes);
        const name = /^\s*name\s*=\s*(.+)$/m.exec(text)?.[1]?.trim(), email = /^\s*email\s*=\s*(.+)$/m.exec(text)?.[1]?.trim();
        if (name) {
            H.setIdentity(name, email ?? '');
            globalThis._codepulseIdentity = [name, email ?? ''];
        }
        note(`identity ${name ? 'set' : 'missing'}`);
    } catch (e) {
        note(`identity ? ${e.message}`);
    }
    // the throwaway HOME makes '~' point at an empty folder: search the real ones
    const HOME = GLib.getenv('REAL_HOME') || GLib.get_home_dir();
    const FOLDERS = [HOME + '/Projects', HOME + '/Desktop'];
    const check = (condition, label) => note((condition ? 'PASS ' : 'FAIL ') + label);
    H.setProjects(FOLDERS);
    // first as the user is today: no token (Status fetches githubstatus.com live, Tree reads git)
    note(`signed out ${H.signedOut()} open ${H.open()}`);
    for (const tab of ['inbox', 'profile', 'status', 'tree']) {
        H.show(tab);
        await wait(tab === 'status' || tab === 'tree' ? 3500 : 1500);
        await shot(`c-out-${tab}`);
    }
    note(`signed-out state ${JSON.stringify(H.state())}`);
    H.close();
    await wait(1000);
    note(`fixtures badge ${JSON.stringify(await H.fixtures())}`);
    await wait(1000);
    await shot('c-0-badge');
    note(`open ${H.open()}`);
    await wait(2500);
    for (const tab of ['inbox', 'actions', 'pulls', 'issues', 'profile', 'status']) {
        H.show(tab);
        await wait(1800);
        await shot(`c-tab-${tab}`);
    }
    H.show('tree');
    for (let i = 0; i < 30 && !H.overviewLoaded(); i++)
        await wait(500);
    await wait(1500);
    await shot('c-tab-tree');
    const repos = H.repos();
    note(`repos ${JSON.stringify(repos)}`);
    note(`rows ${JSON.stringify(H.localRows())}`);
    check(repos.length > 0, 'local repos found');
    check(!repos.some(p => p.includes('.worktrees/')), '.worktrees folders skipped');
    note(`state ${JSON.stringify(H.state())}`);
    note(`opened ${H.openRepo(repos[0])}`);
    for (let i = 0; i < 20 && !H.treeLoaded(); i++)
        await wait(500);
    await wait(1500);
    await shot('c-tab-tree-repo');
    note(`repo state ${JSON.stringify(H.state().tree)}`);
    H.picker(true);
    await wait(1200);
    await shot('c-tab-tree-picker');
    H.picker(false);
    H.showAll();
    await wait(1000);
    const kb = globalThis._shotTestDevices[0];
    kb.notify_keyval(GLib.get_monotonic_time(), Clutter.KEY_Escape, Clutter.KeyState.PRESSED);
    kb.notify_keyval(GLib.get_monotonic_time(), Clutter.KEY_Escape, Clutter.KeyState.RELEASED);
    await wait(2000);
    note(`after Esc ${JSON.stringify(H.state().open)}`);
    await shot('c-1-closed');
    note(`notification sent ${H.announce()}`);
    await wait(2500);
    await shot('c-1b-notification');
    Main.screenShield.lock(false);
    await wait(7000);
    states('locked');
    note(`while locked hook ${globalThis.__codepulseTest ? 'present' : 'gone'}`);
    Main.screenShield.deactivate(false);
    await wait(7000);
    states('unlocked');
    const H2 = globalThis.__codepulseTest;
    note(`after unlock hook ${H2 ? 'present' : 'gone'} same ${H2 === H}`);
    if (!H2)
        return;
    H2.setProjects(FOLDERS);
    if (globalThis._codepulseIdentity)
        H2.setIdentity(...globalThis._codepulseIdentity);
    await H2.fixtures();
    note(`reopen ${H2.open()}`);
    H2.show('tree');
    for (let i = 0; i < 30 && !H2.overviewLoaded(); i++)
        await wait(500);
    await wait(1500);
    await shot('c-2-tree-after-unlock');
    note(`state after unlock ${JSON.stringify(H2.state())}`);
    // lock with the popup still open: the extension must go away and come back cleanly
    Main.screenShield.lock(false);
    await wait(7000);
    states('locked-open');
    Main.screenShield.deactivate(false);
    await wait(7000);
    states('unlocked-open');
    const H3 = globalThis.__codepulseTest;
    note(`after second unlock hook ${H3 ? 'present' : 'gone'} open ${H3?.state().open}`);
    H3?.close();
    await wait(1000);
    note(`closed at end ${H3?.state().open}`);
}
