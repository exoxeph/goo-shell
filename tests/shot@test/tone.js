// The light theme: chosen live, across a lock, back to dark, and undone by GNOME's own Dark Style.
import Gio from 'gi://Gio';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export async function tone({note, wait, shot}) {
    const check = (ok, name) => note((ok ? 'PASS ' : 'FAIL ') + name);
    const ours = () => Main.extensionManager._extensionOrder.filter(id => id.endsWith('@local')).map(id => Main.extensionManager.lookup(id));
    const settings = Main.extensionManager.lookup('goo-shell@local').stateObj.getSettings();
    const look = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
    const id = 'org.gnome.shell.extensions.user-theme', theme = Gio.SettingsSchemaSource.get_default().lookup(id, true) ? new Gio.Settings({schema_id: id}) : null;
    const style = () => [look.get_string('color-scheme'), look.get_string('gtk-theme'), theme?.get_string('name') ?? 'no theme'].join(' ');
    const started = ours().filter(ext => ext.state === 1).map(ext => ext.uuid).sort().join(' ');
    const sheets = () => ours().filter(ext => ext.state === 1 && ext.stylesheet?.get_path().includes('/.cache/goo-shell/')).length;
    const turned = () => {
        const island = Main.layoutManager.uiGroup.get_children().find(a => a.name === 'isleIsland');
        return [island, Main.layoutManager.panelBox].filter(a => a?.get_effects().some(e => e.constructor.name.includes('GLSL') || `${e}`.includes('Turned'))).length;
    };
    const cat = () => Main.extensionManager.lookup('goocat@local').stateObj.cat?.look.label;
    // the taskbar's goo between two icons, from 0 (black) to 1: what the graphics card really made of it
    const goo = () => new Promise(done => new Shell.Screenshot().pick_color(210, global.stage.height - 52, (shooter, result) => {
        const [colour] = [shooter.pick_color_finish(result)].flat(2).filter(c => c?.red !== undefined);
        done(colour.red / 255);
    }));
    // the hidden desktop may be slow: wait for what should come, then for the goo to settle
    const is = async (light, when) => {
        const there = () => sheets() > 5 === light && turned() === (light ? 2 : 0) && cat() === (light ? 'Snow' : 'Ink');
        for (let i = 0; i < 30 && !there(); i++)
            await wait(500);
        await wait(3000);
        note(`${when}: ${style()} · light sheets ${sheets()} · turned ${turned()} · cat ${cat()}`);
        if (global.zorinTaskbar) {
            const drawn = await goo();
            check(light ? drawn > 0.9 : drawn < 0.1, `${when}: the taskbar's goo is ${drawn.toFixed(2)}`);
        }
        check(there() && light === (/prefer-light/.test(style()) && !/-Dark/.test(style())), when);
        check(ours().filter(ext => ext.state === 1).map(ext => ext.uuid).sort().join(' ') === started, `${when}: every add-on runs`);
    };
    const before = style();
    await is(false, 'dark to begin with');
    settings.set_string('tone', 'light');
    await is(true, 'light');
    await shot('2-light');
    Main.extensionManager.lookup('goo-shell@local').stateObj.tools.openSettings('home');
    const settingsWindow = () => global.get_window_actors().map(actor => actor.meta_window).find(win => win.get_title() === 'Goo Shell');
    for (let i = 0; i < 40 && !settingsWindow(); i++)
        await wait(250);
    await wait(2500);
    await shot('2b-settings');
    settingsWindow()?.delete(global.get_current_time());
    Main.screenShield.lock(false);
    await wait(5000);
    await shot('3-locked');
    Main.screenShield.deactivate(false);
    await is(true, 'light after a lock');
    await shot('4-unlocked');
    settings.set_string('tone', 'dark');
    await is(false, 'dark again');
    check(style() === before, `the desktop's style is back: ${style()}`);
    await shot('5-dark');
    settings.set_string('tone', 'light');
    await is(true, 'light once more');
    look.set_string('color-scheme', 'prefer-dark');
    await is(false, 'Dark Style takes the goo back');
    check(settings.get_string('tone') === 'dark' && look.get_string('color-scheme') === 'prefer-dark' && !/-Light/.test(style()), 'and the desktop stays dark');
    for (let i = 0; i < 6; i++)
        settings.set_string('tone', i % 2 ? 'dark' : 'light');
    await wait(1000);
    await is(false, 'six quick changes');
}
