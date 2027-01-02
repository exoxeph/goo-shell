// SPDX-License-Identifier: GPL-3.0-or-later
// Who keeps the desktop busy: counts and times every timer and signal handler by the line that set it up, and who asks for redraws,
// while nothing is touched: at rest, after unlocking, after another wallpaper, and with an app over it.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';
import System from 'system';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {openBusy, pace} from './cost.js';

const counts = new Map(), asks = new Map();
const LINE = /([\w.-]+@[\w.-]+|ui|misc|core)\/([^\s:]*\.js):(\d+)/;
const site = () => {
    const lines = new Error().stack.split('\n').slice(2).map(line => line.match(LINE)).filter(m => m && !m[0].startsWith('shot@test') && !/signals?\.js|signalTracker|overrides|wears\.js/.test(m[0]));
    return lines.length ? lines.slice(0, 2).map(m => `${m[1]}/${m[2]}:${m[3]}`).join(' < ') : 'somewhere';
};
const OURS = 'ui/extensionSystem.js:271 < ui/extensionSystem.js:483';     // this test itself
const timed = (kind, fn) => {
    const name = `${kind} ${site()}`;
    return function (...args) {
        const start = GLib.get_monotonic_time();
        try {
            return fn.apply(this, args);
        } finally {
            const now = counts.get(name) ?? [0, 0, 0], took = GLib.get_monotonic_time() - start;
            counts.set(name, [now[0] + 1, now[1] + took, Math.max(now[2], took)]);
        }
    };
};

/** Before the add-ons start. */
export function listen() {
    for (const [name, at] of [['timeout_add', 2], ['timeout_add_seconds', 2], ['idle_add', 1]]) {
        const real = GLib[name];
        GLib[name] = (...args) => real.apply(GLib, args.with(at, timed(name, args[at])));
    }
    // programs started: the desktop stands still while its memory is made ready for that
    for (const [holder, name] of [[Gio.SubprocessLauncher.prototype, 'spawnv'], [Gio.Subprocess, 'new']]) {
        const real = holder[name];
        holder[name] = function (...args) {
            return timed(`starts ${args[0].find(word => !word.includes('=') && !word.startsWith('-'))}`, real).apply(this, args);
        };
    }
    const {connect} = GObject.Object.prototype;
    GObject.Object.prototype.connect = function (signal, fn) {
        return connect.call(this, signal, timed(signal, fn));
    };
    for (const [Kind, name] of [[Clutter.Actor, 'queue_redraw'], [Clutter.Actor, 'queue_relayout'], [St.DrawingArea, 'queue_repaint'], [Clutter.Actor, 'ease']]) {
        const real = Kind.prototype[name];
        Kind.prototype[name] = function (...args) {
            const from = `${name} ${site()}`;
            asks.set(from, (asks.get(from) ?? 0) + 1);
            return real.apply(this, args);
        };
    }
}

/** What JavaScript's own clean-up says: {majorGCCount, minorGCCount, sliceCount, gcBytes, lastStartReason, …}. */
function heap() {
    const path = `${GLib.getenv('SHOT_OUT')}/heap.txt`;
    System.dumpMemoryInfo(path);
    const text = new TextDecoder().decode(GLib.file_get_contents(path)[1]);
    return JSON.parse(text.split('```json').at(-1).split('```')[0]);     // it adds to the file
}

// GNOME cleans up every ten seconds while anything goes on, and everything stands still for it: how long that takes now, the middle of eleven times
function sweep() {
    const took = Array.from({length: 11}, () => {
        const from = GLib.get_monotonic_time();
        System.gc();
        return (GLib.get_monotonic_time() - from) / 1000;
    });
    return took.sort((a, b) => a - b)[5].toFixed(1);
}

export async function who({wait, note}) {
    pace();
    let paints = 0;
    global.stage.connect('after-paint', () => paints++);
    const background = new Gio.Settings({schema_id: 'org.gnome.desktop.background'}), mine = background.get_string('picture-uri-dark');
    const only = GLib.getenv('WHO');       // WHO='the dashboard|a window': just those
    const tell = async (when, ms = 9000, act = null) => {
        if (only && !new RegExp(only).test(when))
            return;
        counts.clear();
        asks.clear();
        paints = 0;
        const begun = GLib.get_monotonic_time(), before = heap();
        await (act ? act() : wait(ms));
        ms = (GLib.get_monotonic_time() - begun) / 1000;
        note(`== ${when}: ${(paints / ms * 1000).toFixed(1)} frames a second`);
        const after = heap(), grew = key => after[key] - before[key];
        note(`   cleaned up ${grew('majorGCCount')} times in ${grew('sliceCount')} pieces, ${grew('minorGCCount')} small ones; ${(before.gcBytes / 1e6).toFixed(0)} to ${(after.gcBytes / 1e6).toFixed(0)} MB, last for ${after.lastStartReason}`);
        counts.delete(`after-paint ${OURS}`);
        counts.delete(`before-update ${OURS}`);
        [...counts].filter(([, [, , most]]) => most > 8000).sort((a, b) => b[1][2] - a[1][2]).slice(0, 14).forEach(([name, [n, , most]]) => note(`   HOLDS UP ${(most / 1000).toFixed(0)} ms (${n}x) ${name}`));
        [...counts].sort((a, b) => b[1][1] - a[1][1]).slice(0, 14).forEach(([name, [n, us]]) => note(`   ${(us / ms / 10).toFixed(2)}% ${n}x ${name}`));
        [...asks].sort((a, b) => b[1] - a[1]).slice(0, 8).forEach(([name, n]) => note(`   asks ${n}x ${name}`));
    };
    await wait(13000);
    Main.overview.hide();
    await wait(3000);
    note(`a full clean-up takes ${sweep()} ms, ${(heap().gcBytes / 1e6).toFixed(1)} MB`);
    await tell('at rest');
    if (only === 'none')
        return;
    // five small projects, as the Code add-on and its card read them
    const code = Main.extensionManager.lookup('codepulse@local'), {onlyHere} = await import(`file://${code.path}/projects.js`), git = code.stateObj._git;
    GLib.spawn_command_line_sync(`sh -c 'for i in 1 2 3 4 5; do git init -q "$0/p$i" && git -C "$0/p$i" -c user.name=a -c user.email=a@b commit -q --allow-empty -m x; git clone -q "$0/p$i" "$0/c$i"; done' ${GLib.get_home_dir()}/five`);
    await wait(2000);
    await tell('reading five projects', 0, async () => {
        for (let i = 1; i <= 5; i++) {
            const o = await git.overview(`${GLib.get_home_dir()}/five/c${i}`);
            o.here = await onlyHere(git, o);
            if (o.here.error || !o.hasRemote)
                note('FAIL a project could not be read');
        }
    });
    const {menu} = Main.panel.statusArea.quickSettings, dash = Main.extensionManager.lookup('deskwidgets@local').stateObj.dashboard;
    const twice = act => async () => {
        for (let i = 0; i < 3; i++)
            await act();
    };
    await tell('quick settings', 0, twice(async () => {
        menu.open();
        await wait(1200);
        menu.close();
        await wait(1000);
    }));
    await tell('the dashboard', 0, twice(async () => {
        dash.open();
        await wait(2000);
        dash.close();
        await wait(1200);
    }));
    await tell('a window comes and goes', 0, twice(async () => {
        const app = openBusy('maximized');
        await wait(2000);
        global.get_window_actors().map(a => a.meta_window).find(w => w.title === 'Busy window')?.minimize();
        await wait(1200);
        app.force_exit();
        await wait(600);
    }));
    const other = mine.replace(/[^/]*$/, 'koi.jpg');
    await tell('another wallpaper', 0, async () => {
        for (const uri of [other, mine]) {
            ['picture-uri', 'picture-uri-dark'].forEach(key => background.set_string(key, uri));
            await wait(5000);
        }
    });
    await tell('lock and unlock', 0, async () => {
        Main.screenShield.lock(false);
        await wait(3000);
        Main.screenShield.deactivate(false);
        await wait(7000);
    });
    await tell('unlocked');
    const app = openBusy('floating');
    await wait(4000);
    await tell('an app that draws');
    app.force_exit();
    note(`a full clean-up takes ${sweep()} ms, ${(heap().gcBytes / 1e6).toFixed(1)} MB`);
    note('end of who');
}
