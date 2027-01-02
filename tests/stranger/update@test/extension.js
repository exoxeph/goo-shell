// SPDX-License-Identifier: GPL-3.0-or-later
// Someone on the public release updates while their desktop is running, then carries on using it.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const OUT = GLib.getenv('STRANGER_OUT'), ROUND = GLib.getenv('ROUND');
const wait = ms => new Promise(done => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => (done(), GLib.SOURCE_REMOVE)));
function note(line) {
    const stream = Gio.File.new_for_path(`${OUT}/log.txt`).append_to(Gio.FileCreateFlags.NONE, null);
    stream.write_all(new TextEncoder().encode(line + '\n'), null);
    stream.close(null);
}
const check = (ok, name) => note(`${ok ? 'PASS' : 'FAIL'} ${ROUND}: ${name}`);
async function shot(name) {
    const stream = Gio.File.new_for_path(`${OUT}/${ROUND}-${name}.png`).replace(null, false, Gio.FileCreateFlags.NONE, null);
    await new Promise((done, fail) => new Shell.Screenshot().screenshot(false, stream, (shooter, result) => {
        try { done(shooter.screenshot_finish(result)); } catch (e) { fail(e); }
    }));
    stream.close(null);
}
const run = argv => new Promise((done, fail) => Gio.Subprocess.new(argv, Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_MERGE)
    .communicate_utf8_async(null, null, (proc, result) => {
        try { done([proc.communicate_utf8_finish(result)[1], proc.get_successful()]); } catch (e) { fail(e); }
    }));
const broken = () => new Gio.Settings({schema_id: 'org.gnome.shell'}).get_strv('enabled-extensions')
    .map(id => Main.extensionManager.lookup(id)).filter(e => e?.error || e?.state === 3).map(e => `${e.uuid}: ${e.error}`);
const errors = when => {
    const list = broken();
    check(!list.length, `no add-on is broken ${when}${list.length ? ' - ' + list.join('; ') : ''}`);
};

// Coming from 0.0.2, which never wrote down a number: the news once, at the first login after the update, and no question.
async function news() {
    const tools = Main.extensionManager.lookup('goo-shell@local')?.stateObj?.tools, first = ROUND === 'again';
    check(!!tools?.news?._actor === first, first ? 'what is new comes by itself' : 'and not a second time');
    check(!tools?.welcome?._actor && !tools?.tour?._actor, 'no question and no tour');
    const cat = () => Main.extensionManager.lookup('goocat@local')?.state === 1;
    if (first) {
        for (let i = 0; i < 30 && !cat(); i++)
            await wait(300);
        check(cat(), 'the update brought the cat');
        await shot('0-news');
        tools.news._actor && tools.news.destroy();
        await wait(1500);
        errors('after bringing the cat');
    } else {
        check(cat(), 'the cat is still there');
    }
}

async function story() {
    await wait(14000);
    if (GLib.getenv('FROM') === '0.0.2' && ROUND !== 'update')
        await news();
    errors('after logging in');
    // looks came after 0.0.3: whoever updates keeps the desktop as it was
    const dress = Main.extensionManager.lookup('deskwidgets@local')?.stateObj?.looks?.dress;
    if (ROUND !== 'update')
        check(dress?.now.skin === 'original', `the look is still Original (${dress?.now.skin})`);
    await shot('1-desktop');
    if (ROUND === 'update') {
        const [text, ok] = await run(['sh', '-c', 'cat /dist/get.sh | GOO_URL=file:///dist GOO_YES=1 sh']);
        check(ok && /Updating goo-shell/.test(text), 'the update finishes');
        if (!ok)
            note(text);
        await wait(5000);
        errors('right after updating');
    }
    // the settings window comes from the new files, while the desktop still runs the old ones
    run(['gnome-extensions', 'prefs', 'goo-shell@local']).catch(e => note('prefs ' + e));
    let win = null;
    for (let i = 0; i < 24 && !win; i++) {
        await wait(500);
        win = global.get_window_actors().map(a => a.meta_window).find(w => /goo/i.test(w.get_title() ?? ''));
    }
    await wait(2500);
    await shot('2-settings');
    check(!!win && global.get_window_actors().some(a => a.meta_window === win), 'the settings window opens and stays open');
    win?.delete(global.get_current_time());
    // things that read settings and load files
    const background = new Gio.Settings({schema_id: 'org.gnome.desktop.background'});
    for (const name of ['picture-uri', 'picture-uri-dark'])
        background.set_string(name, 'file://' + GLib.build_filenamev([GLib.get_home_dir(), 'Pictures/lockscreen-cat.png']));
    await wait(3000);
    Main.overview.show();
    await wait(1500);
    Main.overview.hide();
    await wait(1500);
    if (Main.screenShield._shortLightbox)
        Main.screenShield._shortLightbox.lightOn = () => {};
    Main.screenShield.lock(false);
    await wait(6000);
    await shot('3-lock');
    check(Main.screenShield.locked, 'it locks');
    Main.screenShield.deactivate(false);
    for (let i = 0; i < 40 && Main.screenShield.locked; i++)
        await wait(500);
    await wait(4000);
    check(!Main.screenShield.locked, 'it unlocks');
    await shot('4-unlocked');
    errors('after unlocking');
    if (GLib.getenv('FROM') === '0.0.2' && ROUND !== 'update')
        check(!Main.extensionManager.lookup('goo-shell@local')?.stateObj?.tools?.news?._actor, 'no news after unlocking');
    note(`version ${Main.extensionManager.lookup('goo-shell@local')?.metadata['version-name']}`);
}

export default class Update {
    enable() {
        if (globalThis.updateStarted)
            return;
        globalThis.updateStarted = true;
        story().catch(e => check(false, `${e} ${e.stack}`)).finally(() => (note(`DONE ${ROUND}`), global.context.terminate()));
    }

    disable() {}
}
