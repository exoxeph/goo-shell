// Showcase capture for the README GIFs (tests/shell-shot.sh with SHOT_SCENARIO=showcase-<name>).
// Each scenario saves a numbered frame sequence; tools/showcase/edit.py turns them into GIFs.
//
// Motion is filmed in slow motion: GLib.get_monotonic_time (which every goo spring and timer here reads), GLib's
// timeouts and GNOME's own easing are all slowed by the same factor, so a screenshot every ~0.3 s of real time is a
// smooth frame in "show" time. Every frame records its show time; edit.py resamples to a steady frame rate.
// Parasite's goo can also be stepped frame by frame (its own test hooks), which is exact.
//
// Privacy: everything visible is demo data (the user's name, the Wi-Fi network, notes, boards, repos, GitHub).
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as AltTab from 'resource:///org/gnome/shell/ui/altTab.js';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';
import * as Dialog from 'resource:///org/gnome/shell/ui/dialog.js';

const OUT = GLib.getenv('SHOT_OUT');
// the folder with demo notes and repos (tools/showcase/demo.sh): tests/shell-shot.sh starts the shell with a clean
// environment, so the capture script leaves its path in <output folder>/showcase-demo
const DEMO = (() => {
    try {
        return new TextDecoder().decode(GLib.file_get_contents(`${OUT}/showcase-demo`)[1]).trim();
    } catch {
        return GLib.getenv('SHOWCASE_DEMO') ?? '';
    }
})();
const DEMO_NAME = 'Goo Demo';
const REAL_NAME = GLib.get_real_name();
const REAL_USER = GLib.getenv('USER') ?? GLib.get_user_name();
const REAL_HOME = `/home/${REAL_USER}`;

// ── the clock ────────────────────────────────────────────────────────────────
const realMono = GLib.get_monotonic_time;
const realTimeout = GLib.timeout_add;
const realTimeoutSeconds = GLib.timeout_add_seconds;
const realDateNow = Date.now;
const realRealTime = GLib.get_real_time;
let wall0 = 0, mono0 = 0;
let factor = 1, realStart = 0, showStart = 0;
const showNow = () => showStart + (realMono() - realStart) / factor;

function slow(k) {
    const now = realMono();
    showStart = showNow();
    realStart = now;
    factor = k;
    St.Settings.get().slow_down_factor = k;
}

function installClock() {
    realStart = realMono();
    showStart = realStart;
    wall0 = realRealTime();
    mono0 = realStart;
    GLib.get_monotonic_time = () => Math.round(showNow());
    GLib.get_real_time = () => Math.round(wall0 + showNow() - mono0);
    Date.now = () => Math.round((wall0 + showNow() - mono0) / 1000);
    GLib.timeout_add = (priority, ms, fn, ...rest) => realTimeout(priority, Math.round(ms * factor), fn, ...rest);
    GLib.timeout_add_seconds = (priority, s, fn, ...rest) =>
        realTimeout(priority, Math.round(s * 1000 * factor), fn, ...rest);
}

function restoreClock() {
    slow(1);
    GLib.get_monotonic_time = realMono;
    GLib.get_real_time = realRealTime;
    Date.now = realDateNow;
    GLib.timeout_add = realTimeout;
    GLib.timeout_add_seconds = realTimeoutSeconds;
}

// a real-time wait (the driver's own pacing), in show time when show is true
const wait = (ms, show = false) => new Promise(done => realTimeout(GLib.PRIORITY_DEFAULT, Math.round(show ? ms * factor : ms), () => {
    done();
    return GLib.SOURCE_REMOVE;
}));

function note(line) {
    const file = Gio.File.new_for_path(`${OUT}/log.txt`);
    const stream = file.append_to(Gio.FileCreateFlags.NONE, null);
    stream.write_all(new TextEncoder().encode(`${line}\n`), null);
    stream.close(null);
}

// a frame: <clip>-<n>.png, and a line "<clip> <n> <show ms>" in frames.txt
const counters = new Map();
async function frame(clip, area = null) {
    const n = counters.get(clip) ?? 0;
    counters.set(clip, n + 1);
    mask();
    await wait(16);
    const t = showNow() / 1000;
    const name = `${clip}-${String(n).padStart(4, '0')}`;
    const stream = Gio.File.new_for_path(`${OUT}/${name}.png`).replace(null, false, Gio.FileCreateFlags.NONE, null);
    const shooter = new Shell.Screenshot();
    await new Promise((done, fail) => {
        const finish = (obj, res) => {
            try {
                if (area)
                    obj.screenshot_area_finish(res);
                else
                    obj.screenshot_finish(res);
                done();
            } catch (e) {
                fail(e);
            }
        };
        if (area)
            shooter.screenshot_area(...area, stream, finish);
        else
            shooter.screenshot(false, stream, finish);
    });
    stream.close(null);
    const file = Gio.File.new_for_path(`${OUT}/frames.txt`);
    const s = file.append_to(Gio.FileCreateFlags.NONE, null);
    s.write_all(new TextEncoder().encode(`${clip} ${n} ${t.toFixed(1)}\n`), null);
    s.close(null);
}

// films for `ms` of show time, as fast as the screenshots allow
async function film(clip, ms, area = null) {
    const end = showNow() + ms * 1000;
    while (showNow() < end)
        await frame(clip, area);
}

// steps Parasite by hand: `count` frames of 1/fps each, a screenshot every frame
// (edit.py spaces stepped clips evenly; GNOME's own fades run on the slowed clock, paced to match)
async function step(clip, P, count, {fps = 50, area = null, stopWhenIdle = false} = {}) {
    let idle = 0;
    for (let i = 0; i < count; i++) {
        const t0 = realMono();
        const busy = P.advance(1 / fps);
        await frame(clip, area);
        const left = 1000 / fps * factor - (realMono() - t0) / 1000;
        if (left > 0)
            await wait(left);
        idle = busy ? 0 : idle + 1;
        if (stopWhenIdle && idle >= 6)
            break;
    }
}

// ── demo data and privacy ───────────────────────────────────────────────────
const MASKS = [];
async function privacy() {
    GLib.get_real_name = () => DEMO_NAME;
    // the networks this machine is on (Quick Settings and Isle show their names)
    try {
        const NM = (await import('gi://NM')).default;
        const client = NM.Client.new(null);
        for (const c of client.get_connections() ?? [])
            MASKS.push(c.get_id());
        for (const dev of client.get_devices() ?? []) {
            const bytes = dev.get_active_access_point?.()?.get_ssid()?.get_data();
            if (bytes)
                MASKS.push(NM.utils_ssid_to_utf8(bytes));
        }
    } catch (e) {
        note(`networks: ${e.message}`);
    }
    note(`masking ${MASKS.length} network names`);
    // the Wi-Fi card shows the real network until it is given samples: a healthy demo network
    healthyWifi();
}

function healthyWifi() {
    globalThis.__deskwidgetsTest?.injectSamples([3, 2, 4, 3, 1, 3, 4, 2, 3, 4, 3, 2, 3],
        [39, 37, 43, 41, 36, 42, 40, 45, 38, 41, 43, 40, 41], 95, 866);
}

// the real name and home folder never reach a frame (GNOME's user widgets read them from AccountsService)
function mask() {
    const pairs = [[REAL_NAME, DEMO_NAME], [REAL_HOME, '~'], [REAL_NAME.split(' ')[0], 'Goo'],
        ...MASKS.map(m => [m, 'Goo-Lab 5G'])];
    // the demo folder lives in a temporary path: show it as an ordinary projects folder
    if (DEMO)
        pairs.unshift([`${DEMO}/projects`, '~/Projects'], [DEMO, '~']);
    for (const [from, to] of pairs) {
        if (from && from.length > 2)
            relabel(global.stage, from, to);
    }
}

// replaces a label's text anywhere under `actor`
function relabel(actor, from, to) {
    if (actor instanceof St.Label && actor.text?.includes(from))
        actor.text = actor.text.replaceAll(from, to);
    for (const child of actor.get_children?.() ?? [])
        relabel(child, from, to);
}

function isled() {
    try {
        GLib.spawn_async(null, [`${REAL_HOME}/.local/bin/isled`], null,
            GLib.SpawnFlags.DEFAULT, null);
    } catch (e) {
        note(`isled: ${e.message}`);
    }
}

const pointer = () => globalThis._shotTestDevices[1];
async function moveTo(x, y) {
    pointer().notify_absolute_motion(realMono(), x, y);
    await wait(30);
}
async function click(x, y) {
    await moveTo(x, y);
    pointer().notify_button(realMono(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
    await wait(50);
    pointer().notify_button(realMono(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
}
async function clickActor(actor) {
    const [x, y] = actor.get_transformed_position();
    const [w, h] = actor.get_transformed_size();
    await click(x + w / 2, y + h / 2);
}

function rect(actor) {
    const [x, y] = actor.get_transformed_position();
    const [w, h] = actor.get_transformed_size();
    return [x, y, w, h].map(Math.round);
}

// ── scenarios ────────────────────────────────────────────────────────────────
const SCENES = {};

SCENES.probe = async () => {
    note(`patched mono ${GLib.get_monotonic_time === realMono ? 'NO' : 'yes'} name ${GLib.get_real_name()}`);
    const t0 = realMono();
    for (let i = 0; i < 4; i++)
        await frame('probe');
    note(`full frame ${((realMono() - t0) / 4000).toFixed(0)} ms`);
    const t1 = realMono();
    for (let i = 0; i < 4; i++)
        await frame('probearea', [0, 0, 1920, 1200]);
    note(`area frame ${((realMono() - t1) / 4000).toFixed(0)} ms`);
    slow(8);
    const v0 = showNow(), r0 = realMono();
    await wait(800);
    note(`slow 8: real ${(realMono() - r0) / 1000} ms show ${(showNow() - v0) / 1000} ms mono ${(GLib.get_monotonic_time() - v0) / 1000}`);
    slow(1);
};


const quiet = async (ms = 9000) => {
    isled();
    await wait(ms);
    demoCards();
    await wait(600);
};
// demo data on the desktop cards: a healthy demo network, and a fixed list of updates
function demoCards() {
    healthyWifi();
    globalThis.__updatesTest?.inject('forty');
}
const K = 25;   // slow-motion factor for full-screen filming (a full frame takes about a second)
const KS = 55;  // for Parasite stepped at 50 fps: GNOME's own fades keep pace with the goo
const P = () => globalThis.__parasiteTest;

// 1. the lock screen: the notch drops the goo body with the clock and mascot; then the password; then unlocking
SCENES.lock = async () => {
    await quiet();
    // no dimming fade in front of the lock screen (it would be black for the whole slowed-down lock)
    for (const box of [Main.screenShield._shortLightbox, Main.screenShield._longLightbox])
        if (box)
            box.lightOn = () => {};
    await frame('lock');
    slow(K);
    Main.screenShield.lock(false);
    await film('lock', 4200);
    Main.screenShield.showDialog();
    await film('lock', 2200);
    Main.screenShield.deactivate(false);
    // the desktop cards are rebuilt on unlock: demo data again, at once
    for (let i = 0; i < 20; i++) {
        await frame('lock');
        demoCards();
    }
    await film('lock', 3500);
};

// 2. the four top-bar styles
SCENES.barstyles = async () => {
    await quiet();
    const B = globalThis.__barstylesTest;
    if (!B)
        return note('FAIL no barstyles hook');
    const before = B.mode();
    B.setMode('spread');
    await wait(3000);
    slow(10);
    for (const mode of ['spread', 'grouped', 'capsule', 'bezel', 'grouped']) {
        if (mode !== 'spread')
            B.setMode(mode);
        note(`mode ${mode} at ${(showNow() / 1000).toFixed(0)}`);
        await film('bar', mode === 'bezel' ? 2600 : 2000);
    }
    slow(1);
    B.setMode(before);
    await wait(1500);
};

// 3 + 9. the island opening into Isle Home (Parasite's drips) and closing; Home's cards on the way
SCENES.island = async () => {
    await quiet();
    const H = globalThis.__isleHomeTest;
    if (!H || !P())
        return note('FAIL hooks');
    await frame('island');
    slow(K);
    let opened = false;
    for (let i = 0; i < 10 && !opened; i++) {
        opened = H.openHome();
        if (!opened)
            await wait(300);
    }
    note(`home opened ${opened}`);
    await film('island', 3200);
    note(`cards ${JSON.stringify(H.cards())}`);
    // a click outside closes Home
    await click(600, 1700);
    await film('island', 2600);
};

// 4. menus pour out of their button and drain back: Quick Settings, the Zorin menu, the Code popup
SCENES.menus = async () => {
    await quiet();
    const taskbar = (global.zorinTaskbar?.panels ?? []).map(p => p?.panel?.statusArea?.['zorin-menu']).find(Boolean);
    const menus = [['quick', Main.panel.statusArea.quickSettings?.menu], ['zorin', taskbar?._menu]];
    for (const [name, menu] of menus) {
        if (!menu) {
            note(`menu ${name} MISSING`);
            continue;
        }
        P().manual(true);
        slow(KS);
        await frame(`menu-${name}`);
        menu.open(true);
        await step(`menu-${name}`, P(), 50);
        await step(`menu-${name}`, P(), 10);
        menu.close(true);
        await step(`menu-${name}`, P(), 140, {stopWhenIdle: true});
        slow(1);
        P().manual(false);
        await wait(1500);
    }
};

// 5. Alt+Tab hangs from the island
SCENES.switcher = async () => {
    await quiet(6000);
    for (const id of ['org.gnome.Calculator.desktop', 'org.gnome.TextEditor.desktop', 'org.gnome.Nautilus.desktop'])
        Shell.AppSystem.get_default().lookup_app(id)?.activate();
    await wait(9000);
    healthyWifi();
    const popup = new AltTab.AppSwitcherPopup();
    popup._resetNoModsTimeout = () => {};
    P().manual(true);
    slow(KS);
    await frame('switcher');
    note(`switcher shown ${popup.show(false, 'switch-applications', 0)}`);
    await step('switcher', P(), 70);
    popup._select?.(1);
    await step('switcher', P(), 24);
    popup.fadeAndDestroy();
    await step('switcher', P(), 140, {stopWhenIdle: true});
    slow(1);
    P().manual(false);
};

// 6. a dialog hangs from the island
SCENES.dialogs = async () => {
    await quiet();
    const d = new ModalDialog.ModalDialog({styleClass: 'end-session-dialog'});
    d.contentLayout.add_child(new Dialog.MessageDialogContent({title: 'Power Off',
        description: 'The system will power off automatically in 60 seconds.'}));
    d.addButton({label: 'Cancel', action: () => d.close(), key: Clutter.KEY_Escape});
    d.addButton({label: 'Restart', action: () => {}});
    d.addButton({label: 'Power Off', action: () => {}, default: true});
    P().manual(true);
    slow(KS);
    await frame('dialog');
    d.open();
    await step('dialog', P(), 100);
    d.close();
    await step('dialog', P(), 140, {stopWhenIdle: true});
    slow(1);
    P().manual(false);
};

// 7. a window opens and closes as goo
SCENES.windows = async () => {
    await quiet();
    let mapped = null;
    const mapId = global.window_manager.connect('map', (wm, actor) => {
        if (actor.meta_window?.get_window_type() === Meta.WindowType.NORMAL)
            mapped = actor;
    });
    P().manual(true);
    slow(KS);
    await frame('window');
    Shell.AppSystem.get_default().lookup_app('org.gnome.Calculator.desktop')?.activate();
    for (let i = 0; i < 400 && !mapped; i++)
        await wait(25);
    global.window_manager.disconnect(mapId);
    if (!mapped)
        return note('FAIL no window');
    await step('window', P(), 90);
    mapped.meta_window.delete(global.get_current_time());
    await step('window', P(), 120, {stopWhenIdle: true});
    slow(1);
    P().manual(false);
};

// 8. the Activities overview
SCENES.overview = async () => {
    await quiet(6000);
    Shell.AppSystem.get_default().lookup_app('org.gnome.TextEditor.desktop')?.activate();
    await wait(5000);
    const wm = global.workspace_manager;
    for (let i = wm.n_workspaces; i < 3; i++)
        wm.append_new_workspace(false, global.get_current_time());
    await wait(1000);
    healthyWifi();
    P().manual(true);
    slow(KS);
    await frame('overview');
    Main.overview.show();
    await step('overview', P(), 90);
    Main.overview.hide();
    await step('overview', P(), 120, {stopWhenIdle: true});
    slow(1);
    P().manual(false);
};

// 10. the taskbar: goo pills, a swell under the pointer, previews on tendrils; and the stats
SCENES.taskbar = async () => {
    await quiet(6000);
    for (const id of ['org.gnome.Calculator.desktop', 'org.gnome.TextEditor.desktop'])
        Shell.AppSystem.get_default().lookup_app(id)?.activate();
    await wait(8000);
    for (const w of global.get_window_actors().map(a => a.meta_window))
        w.minimize();
    await wait(2000);
    healthyWifi();
    const y = global.screen_height - 48;
    await moveTo(1400, global.screen_height / 2);
    slow(12);
    await frame('taskbar');
    for (let x = 30; x <= 520; x += 14) {
        await moveTo(x, y);
        await frame('taskbar');
    }
    await film('taskbar', 2500);
    await moveTo(1400, global.screen_height / 2);
    await film('taskbar', 1500);
    slow(1);
    for (let i = 0; i < 6; i++) {
        await wait(1000);
        await frame('stats');
    }
};

// 11 + 12. Wi-Fi doctor states, and the Updates card
SCENES.widgets = async () => {
    await quiet();
    const hook = globalThis.__deskwidgetsTest;
    const router = [3, 2, 4, 3, 1, 3, 4, 2, 3, 4, 3, 2, 3];
    const internet = [39, 37, 43, 41, 36, 42, 40, 45, 38, 41, 43, 40, 41];
    const up = globalThis.__updatesTest;
    await up?.inject('forty');
    hook.injectSamples(router, internet, 95, 866);
    await wait(1500);
    await frame('wifi');
    hook.injectSamples([3, 2, 4, 3, 140, 215, 85, 280, 164, 315, 160, 210, 180],
        [39, 37, 43, 41, 170, 330, null, 410, 356, 450, null, 390, 420], 93, 6);
    await wait(1500);
    await frame('wifi');
    hook.injectSamples(router, internet.map(v => v * 9), 95, 866);
    await wait(1500);
    await frame('wifi');
    note(`wifi ${JSON.stringify(hook.wifiState())}`);
    for (const name of ['zero', 'forty', 'error']) {
        await up?.inject(name);
        await wait(1500);
        await frame('updates');
    }
    note(`updates ${JSON.stringify(up?.state())}`);
};

// 13. the Code widget: badge, popup tabs, Tree, all repos
SCENES.code = async () => {
    await quiet();
    let H = null;
    for (let i = 0; i < 20 && !(H = globalThis.__codepulseTest); i++)
        await wait(500);
    if (!H)
        return note('FAIL no codepulse hook');
    H.setIdentity('Goo Demo', 'demo@example.com');
    H.setProjects([`${DEMO}/projects`]);
    await H.fixtures();
    await wait(1500);
    await frame('code');
    slow(K);
    H.open();
    await film('code', 1400);
    slow(1);
    for (const tab of ['inbox', 'actions', 'pulls', 'issues', 'profile', 'status']) {
        H.show(tab);
        await wait(1500);
        await frame('code');
    }
    H.show('actions');
    H.expandRun();
    await wait(1200);
    await frame('code');
    H.show('tree');
    for (let i = 0; i < 30 && !H.overviewLoaded(); i++)
        await wait(500);
    await wait(1500);
    await frame('code');
    note(`repos ${JSON.stringify(H.repos())}`);
    H.openRepo(H.repos().find(p => p.endsWith('/aurora-notes')) ?? H.repos()[0]);
    for (let i = 0; i < 20 && !H.treeLoaded(); i++)
        await wait(500);
    await wait(1500);
    await frame('code');
    H.picker(true);
    await wait(1200);
    await frame('code');
    H.picker(false);
    H.showAll();
    await wait(1500);
    await frame('code');
    note(`state ${JSON.stringify(H.state())}`);
};

// 14 + 15. the dashboard: pour open, board and notes, quick capture, an agent working a card, sharing, drain
SCENES.dashboard = async () => {
    await quiet();
    const root = `${OUT}/demo-notes`;
    GLib.spawn_command_line_sync(`cp -a ${DEMO}/notes ${root}`);
    let d = globalThis.__deskwidgetsTest?.dashboard;
    if (!d)
        return note('FAIL no dashboard hooks');
    d.setNotesDir(root);
    d.fixture({name: 'aurora', path: `${DEMO}/projects/aurora-notes`});
    // the coach shows on the first open: open once and dismiss it, off camera
    d.open();
    await wait(1500);
    d.keyPress(Clutter.KEY_Return);
    d.close();
    await wait(1500);
    slow(K);
    await frame('dash-open');
    d.open();
    await film('dash-open', 1800);
    slow(1);
    d.page(0);
    d.board('personal');
    await wait(1200);
    await frame('dash-board');
    // quick capture pill
    d.close();
    await wait(1500);
    slow(8);
    d.quick(false);
    await film('dash-capture', 1000);
    for (const text of ['B', 'Buy', 'Buy oat', 'Buy oat milk', 'Buy oat milk #life']) {
        d.typeCapture(text);
        await frame('dash-capture');
        await frame('dash-capture');
    }
    await film('dash-capture', 600);
    d.keyPress(Clutter.KEY_Return);
    await film('dash-capture', 600);
    slow(1);
    // an agent works a card on the aurora board, through the notes MCP server
    d.open();
    await wait(1500);
    d.page(0);
    const b = d.board('aurora');
    await wait(800);
    await frame('dash-agent');
    const agent = (name, args) => new Promise((resolve, reject) => {
        const requests = [
            {id: 1, method: 'initialize', params: {protocolVersion: '2025-06-18', capabilities: {},
                clientInfo: {name: 'claude-code', version: 'demo'}}},
            {method: 'notifications/initialized'},
            {id: 2, method: 'tools/call', params: {name, arguments: {board: 'aurora', ...args}}},
        ];
        const input = requests.map(r => JSON.stringify({jsonrpc: '2.0', ...r})).join('\n') + '\n';
        const p = Gio.Subprocess.new(['/usr/bin/node', d.server, root],
            Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE);
        p.communicate_utf8_async(input, null, (proc, res) => {
            try {
                const [, out, err] = proc.communicate_utf8_finish(res);
                const reply = JSON.parse(out.trim().split('\n').at(-1));
                if (reply.result?.isError)
                    throw Error(err + out);
                resolve(JSON.parse(reply.result.content[0].text));
            } catch (e) {
                reject(e);
            }
        });
    });
    const {id} = await agent('add_card', {column: 'Todo', title: 'Add an offline mode',
        details: 'Keep the last sync on disk.\nShow a banner while offline.', tags: ['sync']});
    await wait(1200);
    await frame('dash-agent');
    await agent('start_work', {id, agent: 'Claude Code', note: 'Reading the sync module first.'});
    await wait(1500);
    await frame('dash-agent');
    const tile = () => b.tiles.get(b.column('Doing')?.items.find(c => c.text?.startsWith('Add an offline'))?.id);
    tile()?.grab_key_focus();
    d.keyPress(Clutter.KEY_Return);
    await wait(900);
    await frame('dash-agent');
    await agent('comment_card', {id, author: 'Claude Code', text: 'Cache lives in ~/.cache/aurora. OK to keep 30 days?'});
    await wait(1200);
    await frame('dash-agent');
    if (b.drawer) {
        b.drawer.input.set_text('Yes, 30 days is fine.');
        b.drawer.input.clutter_text.emit('activate');
    }
    await wait(1200);
    await frame('dash-agent');
    await agent('finish_work', {id, summary: 'Offline mode done: cached sync plus an offline banner.'});
    await wait(1500);
    await frame('dash-agent');
    d.keyPress(Clutter.KEY_Escape);
    await wait(800);
    await frame('dash-agent');
    // 15. screen sharing: cards and notes are hidden
    d.setSharing(true);
    await wait(800);
    await frame('dash-share');
    d.setSharing(false);
    await wait(800);
    await frame('dash-share');
    // the goo drains back
    slow(K);
    await frame('dash-close');
    d.close();
    await film('dash-close', 1600);
    slow(1);
};

// 14. the dashboard's pour and drain alone, slower still (their springs settle in a fraction of a second)
SCENES.dashpour = async () => {
    await quiet();
    const root = `${OUT}/demo-notes`;
    GLib.spawn_command_line_sync(`cp -a ${DEMO}/notes ${root}`);
    const d = globalThis.__deskwidgetsTest?.dashboard;
    if (!d)
        return note('FAIL no dashboard hooks');
    d.setNotesDir(root);
    d.open();
    await wait(1500);
    d.keyPress(Clutter.KEY_Return);
    d.page(0);
    d.close();
    await wait(1500);
    slow(70);
    await frame('pour');
    d.open();
    await film('pour', 900);
    slow(1);
    await wait(1500);
    note(`open ${d.isOpen()}`);
    slow(70);
    await frame('drain');
    d.close();
    await film('drain', 900);
    slow(1);
};

// 16. Wallpaper & feel: Isle's wallpaper button pours the picker out of the island; a wallpaper floods out and the clock
// takes its colour; a pinned colour and a bar style belong to that wallpaper; another wallpaper keeps its own; back again
SCENES.looks = async () => {
    await quiet();
    const L = globalThis.__deskwidgetsTest?.looks;
    const H = globalThis.__isleHomeTest;
    if (!L || !H)
        return note('FAIL hooks');
    const find = (actor, test, list = []) => {
        if (actor.mapped && test(actor))
            list.push(actor);
        for (const child of actor.get_children())
            find(child, test, list);
        return list;
    };
    const centre = actor => {
        const [x, y, w, h] = rect(actor);
        return [x + w / 2, y + h / 2];
    };
    for (let i = 0; i < 10 && !H.openHome(); i++)
        await wait(300);
    await wait(2500);
    const button = find(global.stage, a => a.has_style_class_name?.('ih-action') && a.accessible_name === 'Wallpaper & feel')[0];
    if (!button)
        return note('FAIL no wallpaper button in Isle');
    await moveTo(...centre(button));
    for (let i = 0; i < 4; i++)
        await frame('looks');
    slow(K);
    await clickActor(button);
    await film('looks', 2600);
    // the previews come in (not filmed)
    slow(1);
    for (let i = 0; i < 40 && L.picker.cards.filter(c => c.accent).length < Math.min(7, L.picker.cards.length); i++)
        await wait(500);
    const cards = L.picker.cards.filter(c => c.accent && c.path !== L.current);
    note(`cards ${L.picker.cards.length}: ${cards.slice(0, 6).map(c => GLib.path_get_basename(c.path)).join(' ')}`);
    await frame('looks');
    const [a, b] = [cards[1], cards[3]];
    await moveTo(...centre(a.actor));
    await frame('looks');
    slow(K);
    await clickActor(a.actor);
    await film('looks', 3600);
    // a colour and a bar style of its own
    await clickActor(L.picker.swatches[1]);
    await film('looks', 1400);
    await clickActor(L.picker.barChip);
    await film('looks', 2600);
    // another wallpaper: its own colour and the default bar
    await clickActor(b.actor);
    await film('looks', 3800);
    // back: the colour and bar come with it
    await clickActor(a.actor);
    await film('looks', 3800);
    note(`A ${GLib.path_get_basename(a.path)} feel ${L.feel}`);
    // a click outside drains it back into the island
    await click(1920, 2100);
    await film('looks', 2000);
};

export async function run(name) {
    const scene = SCENES[name.replace(/^showcase-/, '')];
    if (!scene)
        return note(`FAIL no showcase scene ${name}`);
    installClock();
    try {
        await privacy();
        await wait(500);
        await scene();
    } catch (e) {
        note(`FAIL ${name}: ${e.message}\n${e.stack}`);
    } finally {
        restoreClock();
    }
}

export {slow, wait, frame, film, step, note, relabel, isled, moveTo, click, clickActor, rect, healthyWifi, showNow, SCENES,
    Clutter, Main, Meta, Shell, AltTab, ModalDialog, Dialog, DEMO};
