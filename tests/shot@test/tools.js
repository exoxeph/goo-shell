// The island tools end to end, in a throwaway home: cheat sheet, launcher commands, search, what Goo adds
// to Isle's clipboard, pasting pictures, the gear, and that switching it off puts Isle back.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {pictures} from './pictures.js';

export async function tools({wait, note, shot}) {
    let failed = 0;
    const check = (ok, name) => {
        failed += ok ? 0 : 1;
        note(`${ok ? 'OK' : 'FAIL'} ${name}`);
        return ok;
    };
    const until = async (test, ms = 8000) => {
        for (let t = 0; t < ms; t += 200) {
            if (test())
                return true;
            await wait(200);
        }
        return false;
    };
    const read = path => {
        try {
            return new TextDecoder().decode(GLib.file_get_contents(path)[1]);
        } catch {
            return '';
        }
    };
    const list = path => {
        const names = [];
        try {
            const files = Gio.File.new_for_path(path).enumerate_children('standard::name', 0, null);
            for (let info; (info = files.next_file(null));)
                names.push(info.get_name());
        } catch { /* not there yet */ }
        return names;
    };
    const walk = (actor, test, found = []) => {
        if (test(actor))
            found.push(actor);
        for (const child of actor.get_children())
            walk(child, test, found);
        return found;
    };
    const press = async symbol => {
        const seat = (Clutter.get_default_backend?.() ?? global.stage.get_context().get_backend()).get_default_seat();
        const device = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
        const now = GLib.get_monotonic_time();
        device.notify_keyval(now, symbol, Clutter.KeyState.PRESSED);
        device.notify_keyval(now + 1000, symbol, Clutter.KeyState.RELEASED);
        await wait(500);
    };

    try {
        await wait(9000);
        Main.overview.hide();
        await wait(1500);
        const lookup = uuid => Main.extensionManager.lookup(uuid);
        const goo = () => lookup('goo-shell@local').stateObj;
        const isle = () => lookup('isle@zickrian.github.io').stateObj?._controller;
        check(!!goo()?.tools, `goo tools started ${lookup('goo-shell@local')?.error ?? ''}`);
        const kit = goo().tools;
        const home = GLib.get_home_dir();
        const notes = `${GLib.getenv('SHOT_OUT')}/dashboard-notes`;

        // launcher commands
        const scripts = `${home}/.local/share/vicinae/scripts/goo-shell`;
        check(list(scripts).includes('cheatsheet.sh') && read(`${scripts}/lock.sh`).includes('.Run lock'),
            'launcher commands written');

        // cheat sheet, with one key used twice
        const wm = new Gio.Settings({schema_id: 'org.gnome.desktop.wm.keybindings'});
        wm.set_strv('minimize', ['<Super>slash']);
        check(kit.run('cheatsheet'), 'cheat sheet command');
        await wait(900);
        const sheet = kit.sheet._actor;
        check(!!sheet && kit.sheet._rows.length > 8, `cheat sheet rows ${kit.sheet._rows?.length}`);
        check(walk(sheet, a => a instanceof St.Button && a.has_style_class_name('goo-clash')).length === 2, 'duplicate key marked twice');
        await shot('cheatsheet');
        kit.sheet._search.text = 'wallpaper';
        await wait(300);
        check(kit.sheet._rows.filter(r => r.actor.visible).length === 1, 'search narrows to one row');
        await press(Clutter.KEY_Escape);
        check(!kit.sheet._actor, 'Escape closes the sheet');
        wm.reset('minimize');

        // the same door the launcher uses
        const call = (method, args) => new Promise(done => Gio.DBus.session.call('org.gnome.Shell',
            '/org/gnome/Shell/Extensions/GooShell', 'org.gnome.Shell.Extensions.GooShell', method, args, null,
            Gio.DBusCallFlags.NONE, 5000, null, (bus, result) => done(bus.call_finish(result).deepUnpack()[0])));
        check(await call('Run', new GLib.Variant('(s)', ['cheatsheet'])), 'Run over D-Bus');
        check(await until(() => !!kit.sheet._actor), 'sheet opened from outside');
        kit.sheet.close();
        await wait(500);
        check(!await call('Run', new GLib.Variant('(s)', ['rm -rf'])) || !kit.sheet._actor, 'unknown command does nothing');
        check(!await call('Open', new GLib.Variant('(sss)', ['note', '../../etc/passwd', ''])), 'outside path is refused');
        check(!await call('Open', new GLib.Variant('(sss)', ['card', '../../x', ''])), 'outside board is refused');

        // Isle's clipboard
        check(await until(() => !!kit.clips._hooked, 15000), 'clipboard additions attached');
        const clipboard = St.Clipboard.get_default();
        const copy = async text => {
            clipboard.set_text(St.ClipboardType.CLIPBOARD, text);
            await wait(900);
        };
        const kept = text => (isle()._daemon.state.clipboard ?? []).some(i => i.preview.includes(text));
        await copy('#8b5cf6');
        await copy('https://example.org/goo');
        await copy('First line of a copied thought\nand a second one');
        check(await until(() => kept('copied thought')), 'Isle still keeps copies');

        kit.run('clip-pause');
        await copy('while paused nothing is kept');
        check(!kept('while paused'), 'paused: nothing kept');
        kit.run('clip-resume');
        await copy('after resume it is kept');
        check(await until(() => kept('after resume')), 'resumed: kept again');

        isle().expand('shelf');
        isle()._holdOpen?.();
        isle()._shelf.showTab('clipboard');
        await wait(1800);
        const clips = isle()._shelf._clips;
        const named = name => walk(clips, a => a instanceof St.Button && a.accessible_name === name);
        check(named('Save to notes').length >= 3, `save buttons ${named('Save to notes').length}`);
        check(walk(clips, a => a instanceof St.Widget && a.has_style_class_name?.('goo-swatch')).length === 1, 'colour swatch');
        for (const actions of walk(clips, a => a.has_style_class_name?.('isle-clip-actions')).slice(1, 2))
            actions.opacity = 255;
        await wait(200);
        await shot('clipboard');
        named('Save to notes')[0].emit('clicked', 1);
        check(await until(() => list(`${notes}/notes`).some(n => n.endsWith('.md'))), 'a note was written');
        named('Make a board card')[0].emit('clicked', 1);
        check(await until(() => read(`${notes}/boards/personal.md`).includes('after resume')), 'a card was made');

        // a picture: saved beside the notes and shown on its card
        const [, png] = GLib.file_get_contents(`${GLib.getenv('SHOT_OUT')}/clipboard.png`);
        clipboard.set_content(St.ClipboardType.CLIPBOARD, 'image/png', GLib.Bytes.new(png));
        check(await until(() => (isle()._daemon.state.clipboard ?? []).some(i => i.kind === 'image')), 'a picture was copied');
        await wait(1500);
        named('Make a board card')[0].emit('clicked', 1);
        check(await until(() => list(`${notes}/notes/attachments`).length === 1), 'picture copied into the notes folder');
        check(await until(() => read(`${notes}/boards/personal.md`).includes('](../notes/attachments/clip-')), 'card links the picture');
        isle()._island && isle().collapse?.();
        await wait(800);

        check(await call('Open', new GLib.Variant('(sss)', ['card', 'personal', 'Picture from the clipboard'])), 'open a card from outside');
        await wait(2500);
        const board = lookup('deskwidgets@local').stateObj.dashboard.active?.board;
        check(!!board?.drawer, 'the card opened');
        check(walk(Main.layoutManager.uiGroup, a => a.has_style_class_name?.('md-picture') && a.width > a.height).length >= 1, 'the card shows the picture in its shape');
        await shot('card-picture');
        lookup('deskwidgets@local').stateObj.dashboard.close?.();
        await wait(1200);

        // search: the stand-in launcher picks the first card
        if (GLib.find_program_in_path('vicinae')) {
            kit.run('search');
            check(await until(() => read(`${GLib.getenv('SHOT_OUT')}/menu.txt`).includes('Card · ')), 'search lists cards');
            check(read(`${GLib.getenv('SHOT_OUT')}/menu.txt`).includes('Note · '), 'search lists notes');
            check(await until(() => !!lookup('deskwidgets@local').stateObj.dashboard.active?.board?.drawer), 'choosing opens the card');
            lookup('deskwidgets@local').stateObj.dashboard.close?.();
            await wait(1200);
        }

        // Isle Home
        isle().expand('home');
        isle()._holdOpen?.();
        await wait(1800);
        kit.run('clipboard');
        await wait(1500);
        check(isle()._expanded.page === isle()._shelf, 'the clipboard key opens the history');
        isle().collapse?.();
        await wait(800);

        const [, sample] = GLib.file_get_contents(`${GLib.getenv('SHOT_OUT')}/cheatsheet.png`);
        await pictures({wait, note, shot, check, until, lookup, walk, notes, read, list, png: sample, isle});

        await settingsWindow({wait, note, shot, check, until, kit, lookup, walk, goo, home, notes, read, list});

        // switched off: Isle is as it was
        const history = isle()._clipboard;
        Main.extensionManager.disableExtension('goo-shell@local');
        await wait(2000);
        check(!Object.hasOwn(history, '_onCopied'), 'Isle watches the clipboard itself again');
        check(!Object.hasOwn(clips, '_actions') && !Object.hasOwn(clips, '_body'), 'Isle cards are its own again');
        check(walk(clips, a => a.has_style_class_name?.('goo-swatch')).length === 0, 'no swatch left');
        check(!list(scripts).length, 'launcher commands removed');
        await copy('copied with goo off');
        check(await until(() => kept('copied with goo off')), 'Isle still works');
        Main.extensionManager.enableExtension('goo-shell@local');
        await wait(3000);
        check(!!goo()?.tools?.clips._hooked, 'attaches again');
    } catch (error) {
        note(`FAIL ${error.message}\n${error.stack}`);
        failed++;
    }
    note(failed ? `FAILED ${failed}` : 'PASS tools');
}

// The settings window (its own process), app colours, Everyday / Developer and the first-run choice.
async function settingsWindow({wait, note, shot, check, until, kit, lookup, goo, home, read}) {
    const windows = () => global.get_window_actors().map(a => a.meta_window).filter(w => w.title === 'Goo Shell');
    const out = GLib.getenv('SHOT_OUT');
    for (const page of ['home', 'shortcuts', 'widgets', 'github', 'island', 'share']) {
        kit.openSettings(page);
        check(await until(() => windows().length === 1, 20000), `settings window for ${page}`);
        await wait(page === 'home' ? 4000 : 1500);
        await shot(`settings-${page}`);
    }
    windows()[0]?.delete(global.get_current_time());
    await wait(1500);

    // app colours: on, then off puts back exactly what was there
    const settings = lookup('goo-shell@local').stateObj._settings;
    const code = `${home}/.config/Code/User`;
    GLib.mkdir_with_parents(code, 0o700);
    const mine = '{\n    // my own\n    "editor.fontSize": 15\n}\n';
    GLib.file_set_contents(`${code}/settings.json`, mine);
    GLib.file_set_contents(`${home}/.config/goo-accent`, '#8b5cf6\n');
    const look = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
    look.set_string('gtk-theme', 'ZorinBlue-Dark');
    const profile = Gio.SettingsSchemaSource.get_default().lookup('org.gnome.Terminal.ProfilesList', true);
    for (const app of ['gtk', 'vscode', ...profile ? ['terminal'] : []])
        settings.set_boolean(`accent-${app}`, true);
    check(await until(() => look.get_string('gtk-theme') === 'ZorinPurple-Dark'), 'apps take the nearest colour');
    check(await until(() => read(`${code}/settings.json`).includes('colorCustomizations')), 'VS Code lines added');
    check(read(`${code}/settings.json`).includes('// my own'), 'VS Code keeps your lines');
    for (const app of ['gtk', 'vscode', 'terminal'])
        settings.set_boolean(`accent-${app}`, false);
    check(await until(() => look.get_string('gtk-theme') === 'ZorinBlue-Dark'), 'app theme put back');
    check(await until(() => read(`${code}/settings.json`) === mine), 'VS Code file back byte for byte');
    check(settings.get_string('accent-saved') === '{}', 'nothing left saved');

    // Everyday hides developer parts and keeps what they saved
    const desk = lookup('deskwidgets@local').stateObj;
    const host = desk.widgets;
    const entry = host.catalog.get('system');
    const id = host.add(entry, 'small', {});
    await wait(1500);
    check(host.live.has(id), 'a system widget is up');
    const {applyMode} = await import(`${lookup('goo-shell@local').dir.get_uri()}/tools/welcome.js`);
    applyMode('everyday', settings);
    await wait(2500);
    const now = lookup('deskwidgets@local').stateObj.widgets;
    check(!now.live.has(id) && now.items.has(id), 'Everyday hides it and keeps it');
    applyMode('developer', settings);
    await wait(2500);
    check(lookup('deskwidgets@local').stateObj.widgets.live.has(id), 'Developer brings it back');
    check(!!goo()?.tools, 'goo tools still running');

    // loading a file for real, through GNOME's own on and off switches
    const stateNow = () => lookup('deskwidgets@local').stateObj?.widgets;
    const stored = () => new Gio.Settings({settings_schema: stateNow().preferences.settings_schema});
    const before = stored().get_string('widget-state');
    const load = what => new Promise(done => {
        const test = `${lookup('shot@test').dir.get_path()}/load.js`;
        const process = Gio.Subprocess.new(['gjs', '-m', test, what], Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_MERGE);
        process.communicate_utf8_async(null, null, (p, result) => {
            const [, text] = p.communicate_utf8_finish(result);
            note(`load ${what}: ${text.trim()}`);
            done(p.get_successful());
        });
    });
    check(await load('load'), 'a file loads');
    await wait(5000);
    const live = stateNow()?.live.get('far');
    check(!!live && stored().get_string('widget-state').includes('"far"'), 'its widget is up and stays saved');
    const actor = stateNow()?.grid._items.get('far')?.actor;
    check(!!actor && actor.x + actor.width <= global.stage.width && actor.x >= 0, `moved back on screen (x ${actor?.x})`);
    check(await load('undo'), 'the load is undone');
    await wait(5000);
    check(!stateNow()?.live.has('far') && stored().get_string('widget-state') === before, 'widgets as before');

    // the first-run choice
    goo().tools.welcome.open();
    await wait(1200);
    await shot('welcome');
    check(!!goo().tools.welcome._actor, 'first-run choice shows');
    goo().tools.welcome.destroy();
    note(`settings files in ${out}`);
}
