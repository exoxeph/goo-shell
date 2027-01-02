// SPDX-License-Identifier: GPL-3.0-or-later
// Runs in a throwaway GNOME Shell on a clean system: pictures of what a stranger sees, and a measured list of
// anything in a bar, the dock or the widgets that sits on top of something else.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const began = GLib.get_monotonic_time() / 1000;
const OUT = GLib.getenv('STRANGER_OUT');
const wait = ms => new Promise(done => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => (done(), GLib.SOURCE_REMOVE)));

function note(line) {
    const stream = Gio.File.new_for_path(`${OUT}/log.txt`).append_to(Gio.FileCreateFlags.NONE, null);
    stream.write_all(new TextEncoder().encode(line + '\n'), null);
    stream.close(null);
}

async function shot(name) {
    const stream = Gio.File.new_for_path(`${OUT}/${name}.png`).replace(null, false, Gio.FileCreateFlags.NONE, null);
    await new Promise((done, fail) => new Shell.Screenshot().screenshot(false, stream, (shooter, result) => {
        try { done(shooter.screenshot_finish(result)); } catch (e) { fail(e); }
    }));
    stream.close(null);
}

const rect = actor => {
    const [x, y] = actor.get_transformed_position(), [w, h] = actor.get_transformed_size();
    return {x, y, w, h};
};
const cross = (a, b) => [Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)];
const all = (root, test, out = []) => {
    if (!root.visible || !root.mapped || root.opacity < 20)
        return out;
    if (test(root))
        out.push(root);
    else
        root.get_children().forEach(child => all(child, test, out));
    return out;
};
const nameOf = actor => {
    const own = actor.text ?? actor.icon_name ?? actor.gicon?.to_string?.() ?? '';
    let up = actor;
    while (up && !up.accessible_name && !/Button|Icon_|Indicator/.test(up.constructor.name))
        up = up.get_parent();
    return `${up?.accessible_name || up?.constructor.name || '?'}<${String(own).split('/').pop().slice(0, 30)}>`;
};
const related = (a, b) => {
    let up = a;
    for (let i = 0; i < 3 && up; i++)
        up = up.get_parent();
    return !!up?.contains(b);
};

function clashes(when) {
    const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
    const monitor = Main.layoutManager.primaryMonitor;
    const roots = new Set([Main.panel]);
    for (const p of global.zorinTaskbar?.panels ?? [])
        roots.add(p.panel ?? p);
    const dock = all(Main.uiGroup, a => a.name === 'dashtodockContainer')[0];
    if (dock)
        roots.add(dock);
    const leaves = [...roots].flatMap(root => root.get_stage?.() ? all(root, a =>
        (a instanceof St.Icon || a instanceof St.Label && !!a.text?.trim()) && a.width > 2 && a.height > 2) : []);
    const found = new Set();
    const pieces = leaves.map(actor => ({actor, name: nameOf(actor), ...rect(actor)}));
    const island = Main.layoutManager.uiGroup.get_children().find(a => a.name === 'isleIsland' && a.mapped);
    if (island) {
        const r = rect(island), w = island._width?.value, h = island._height?.value;
        // opened (a greeting, its home) it covers the bar on purpose for a moment
        if (Number.isFinite(w) && Number.isFinite(h) && h < 2 * Main.panel.height)
            pieces.push({actor: island, name: 'ISLAND', x: r.x + (r.w - w) / 2, y: monitor.y, w, h});
    }
    pieces.forEach((a, i) => {
        if (a.actor !== island && !dock?.contains(a.actor) && (a.x < monitor.x - 2 || a.x + a.w > monitor.x + monitor.width + 2))
            found.add(`OFFSCREEN ${a.name}`);
        for (const b of pieces.slice(i + 1)) {
            const [w, h] = cross(a, b);
            if (w > 3 * scale && h > 3 * scale && !island?.contains(a.actor) && !(a.actor !== island && b.actor !== island && related(a.actor, b.actor)))
                found.add(`OVERLAP ${a.name} / ${b.name} ${Math.round(w)}x${Math.round(h)}`);
        }
    });
    const layer = global.window_group.get_children().find(a => a.name === 'deskwidgets' && a.mapped);
    const cards = (layer?.get_children() ?? []).filter(a => a.visible).map((actor, i) => ({name: 'widget ' + i, ...rect(actor)}));
    const bars = [...roots].filter(r => r.mapped && r.get_stage()).map(r => ({name: 'bar ' + (r.name ?? ''), ...rect(r)}));
    // the desktop pods stick out this far from the left edge
    if (global.get_window_actors().some(a => a.meta_window.get_title() === 'Desk Pods'))
        cards.filter(a => a.x < monitor.x + 62 * scale).forEach(a => found.add(`OVERLAP ${a.name} / desktop pods`));
    // text and icons on a light bar must be dark
    for (const {actor, name} of pieces.filter(p => p.actor !== island)) {
        let up = actor, bar = null;
        for (; up && !bar; up = up.get_parent()) {
            const c = up.get_theme_node?.().get_background_color();
            if (c?.alpha > 150)
                bar = c;
        }
        if (!bar || actor.gicon && !/symbolic/.test(actor.gicon.to_string?.() ?? ''))
            continue;
        const lum = c => [c.red, c.green, c.blue].map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
            .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
        const [hi, lo] = [lum(actor.get_theme_node().get_foreground_color()), lum(bar)].sort((x, y) => y - x);
        if ((hi + 0.05) / (lo + 0.05) < 3)
            found.add(`OVERLAP faint ${name} ${((hi + 0.05) / (lo + 0.05)).toFixed(1)}:1`);
    }
    cards.forEach((a, i) => {
        for (const b of [...cards.slice(i + 1), ...bars.filter(b => b.name !== 'bar dashtodockContainer')]) {
            const [w, h] = cross(a, b);
            if (w > 3 * scale && h > 3 * scale)
                found.add(`OVERLAP ${a.name} / ${b.name} ${Math.round(w)}x${Math.round(h)}`);
        }
        if (a.y + a.h > monitor.y + monitor.height + 2 || a.x + a.w > monitor.x + monitor.width + 2)
            found.add(`OFFSCREEN ${a.name}`);
    });
    const free = Main.layoutManager.getWorkAreaForMonitor(Main.layoutManager.primaryIndex);
    note(`${when} free area ${free.x},${free.y} ${free.width}x${free.height}`);
    note(`MEASURED ${when}: ${pieces.length} pieces, ${cards.length} widgets, ${found.size} clashes`);
    for (const line of found)
        note(`${when} ${line}`);
}

async function run() {
    let changed = began;
    global.display.connect('workareas-changed', () => {
        const a = Main.layoutManager.getWorkAreaForMonitor(Main.layoutManager.primaryIndex);
        changed = GLib.get_monotonic_time() / 1000;
        note(`t=${Math.round(GLib.get_monotonic_time() / 1000 - began)} area now ${a.x},${a.y} ${a.width}x${a.height}`);
    });
    await wait(11000);
    // Zorin rebuilds its taskbar at login, and with several of these running at once that can take a while
    for (let i = 0; i < 30 && GLib.get_monotonic_time() / 1000 - changed < 6000; i++)
        await wait(1000);
    const monitor = Main.layoutManager.primaryMonitor;
    // GNOME's bar above and Zorin's below: what one shows the other leaves out
    for (const {panel} of global.zorinTaskbar?.panels ?? []) {
        const twice = panel === Main.panel || !Main.layoutManager.panelBox.visible ? [] : ['dateMenu', 'quickSettings', 'activities'].filter(name => panel.statusArea?.[name]?.container.mapped);
        note(twice.length ? `TROUBLE shown in both bars: ${twice}` : 'nothing shown in both bars');
    }
    note(`screen ${monitor.width}x${monitor.height} scale ${global.display.get_monitor_scale(0)}`);
    const wanted = new Gio.Settings({schema_id: 'org.gnome.shell'}).get_strv('enabled-extensions');
    for (const id of wanted) {
        const ext = Main.extensionManager.lookup(id);
        note(`EXT ${id} state=${ext?.state ?? 'missing'} ${ext?.error || ''}`);
    }
    await shot('00-login');
    Main.overview.hide();
    await wait(2000);
    await shot('01-desktop');
    clashes('desktop');
    const attempt = async (name, fn) => {
        try { await fn(); } catch (e) { note(`TROUBLE ${name}: ${e.message}`); }
    };
    if (GLib.getenv('LIVE')) {
        // Zorin Appearance changes the layout while everything is running
        const top = value => Gio.Subprocess.new(['gsettings', 'set', 'org.gnome.shell.extensions.zorin-taskbar',
            'stockgs-keep-top-panel', value], Gio.SubprocessFlags.NONE);
        for (const [name, value] of [['09-merged', 'false'], ['10-back', 'true'], ['11-merged', 'false'], ['12-back', 'true']]) {
            top(value);
            await wait(6000);
            await shot(name);
            clashes(name);
        }
    }
    for (const [name, id] of [['02-quick', 'quickSettings'], ['03-calendar', 'dateMenu']]) {
        await attempt(name, async () => {
            const item = Main.panel.statusArea[id];
            if (!item?.mapped)
                return note(`${id} is not on the bar`);
            item.menu.open(false);
            await wait(1400);
            await shot(name);
            item.menu.close(false);
        });
        await wait(600);
    }
    await attempt('apps', async () => {
        Main.overview.show();
        await wait(2000);
        await shot('04-overview');
        Main.overview.hide();
        await wait(1500);
    });
    await attempt('maximised', async () => {
        const app = Gio.Subprocess.new(['python3', '-I', '/stranger/window.py'], Gio.SubprocessFlags.NONE);
        try {
            let win;
            for (let i = 0; i < 20 && !win; i++) {
                await wait(500);
                win = global.get_window_actors().map(a => a.meta_window).find(w => w.get_title() === 'Maximised window');
            }
            if (!win)
                throw Error('window missing');
            if (win.set_maximize_flags)
                win.maximize();
            else
                win.maximize(Meta.MaximizeFlags.BOTH);
            await wait(1500);
            await shot('05-maximised');
            clashes('maximised');
        } finally {
            app.force_exit();
        }
    });
    await wait(1500);
    if (!Main.screenShield)
        return note('TROUBLE lock: no screen lock on this system');
    if (Main.screenShield._shortLightbox)
        Main.screenShield._shortLightbox.lightOn = () => {};
    Main.screenShield.lock(false);
    await wait(7000);
    note('locked ' + Main.screenShield.locked);
    await shot('06-lock');
    Main.screenShield.deactivate(false);
    await wait(8000);
    note('unlocked ' + !Main.screenShield.locked);
    await shot('07-unlocked');
    clashes('unlocked');
    for (const id of wanted) {
        const ext = Main.extensionManager.lookup(id);
        if (ext?.error)
            note(`EXTERROR ${id} ${ext.error}`);
    }
}

export default class Driver {
    enable() {
        if (globalThis.strangerStarted)
            return;
        globalThis.strangerStarted = true;
        run().then(() => note('DONE')).catch(e => note(`TROUBLE ${e} ${e.stack}`)).finally(() => global.context.terminate());
    }

    disable() {}
}
