// The bar's pills: Open Bar's where it runs, ours where GNOME cannot load it, never both, and gone when switched off.
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const UUID = 'openbar@neuromorph';

export async function pills({note, wait, shot}) {
    const check = (ok, name) => note((ok ? 'PASS ' : 'FAIL ') + name);
    const panel = Main.panel, ours = () => panel.has_style_class_name('barstyles-pills');
    const theirs = Main.extensionManager.lookup(UUID)?.state === 1;
    const button = panel.statusArea.quickSettings;
    const hex = c => [c.red, c.green, c.blue, c.alpha].join();
    const look = () => {
        const node = button.get_theme_node(), box = button.get_transformed_size(), bar = panel.get_transformed_size();
        const unit = bar[1] / 34;
        return {bar: hex(panel.get_theme_node().get_background_color()), box: hex(Main.layoutManager.panelBox.get_theme_node().get_background_color()),
            pill: hex(node.get_background_color()), round: node.get_border_radius(0) > 0, tall: Math.round(box[1] / unit)};
    };
    note(`Open Bar runs ${theirs}, ours ${ours()}`);
    check(ours() === !theirs, theirs ? "Open Bar runs, so ours stays off" : 'Open Bar cannot run, so ours is on');
    const now = look();
    check(now.bar.endsWith(',0') && now.box.endsWith(',0'), `the bar is see-through (${now.bar} / ${now.box})`);
    check(now.pill === '31,31,31,255' && now.round && now.tall === 28, `an icon is a dark pill (${JSON.stringify(now)})`);
    check(Math.round(panel.height / Main.layoutManager.primaryMonitor.width * 1920) === 34, `the bar is 34 high (${panel.height})`);
    for (const id of ['spread', 'grouped', 'capsule', 'bezel']) {
        globalThis.__barstylesTest.setMode(id);
        await wait(1800);
        note(`mode ${globalThis.__barstylesTest.mode()}`);
        await shot(`pills-${id}`);
    }
    globalThis.__barstylesTest.setMode('grouped');
    await wait(1200);
    button.add_style_pseudo_class('hover');
    await wait(500);
    const lit = hex(button.get_theme_node().get_background_color());
    check(lit === '91,91,91,255', `a pointed-at pill lights up (${lit})`);
    button.remove_style_pseudo_class('hover');
    button.menu.open(0);
    await wait(900);
    const joined = hex(button.get_theme_node().get_background_color());
    check(joined === '0,0,0,255', `an open menu's pill turns black and joins its goo (${joined})`);
    await shot('pills-menu');
    button.menu.close(0);
    await wait(700);
    Main.overview.show();
    await wait(1500);
    check(hex(button.get_theme_node().get_background_color()).endsWith(',0'), 'in the overview the pills step back');
    await shot('pills-overview');
    Main.overview.hide();
    await wait(1500);
    if (Main.screenShield._shortLightbox) Main.screenShield._shortLightbox.lightOn = () => {};
    Main.screenShield.lock(false);
    await wait(4500);
    check(!ours(), 'nothing of ours on the lock screen');
    await shot('pills-lock');
    Main.screenShield.deactivate(false);
    await wait(6000);
    check(ours() === !theirs, 'and back after unlocking');
    if (!theirs) {
        const on = global.settings.get_strv('enabled-extensions');
        global.settings.set_strv('enabled-extensions', on.filter(id => id !== UUID));
        await wait(1200);
        check(!ours() && look().pill !== '31,31,31,255', 'switched off in the settings: the bar is GNOME’s own');
        await shot('pills-off');
        global.settings.set_strv('enabled-extensions', on);
        await wait(800);
        check(ours(), 'and on again');
        // Zorin's taskbar with no top bar of its own (simulated)
        const taskbar = global.zorinTaskbar;
        global.zorinTaskbar = {panels: [{panel}]};
        await wait(1500);
        check(!ours(), 'a taskbar is left alone');
        global.zorinTaskbar = taskbar;
        await wait(1500);
        check(ours(), 'and the top bar gets its pills back');
        // the day Open Bar does load
        const bar = Main.extensionManager.lookup(UUID);
        if (bar) {
            const was = bar.state;
            bar.state = 1;
            Main.extensionManager.emit('extension-state-changed', bar);
            check(!ours(), 'ours steps aside once Open Bar runs (simulated)');
            bar.state = was;
            Main.extensionManager.emit('extension-state-changed', bar);
        }
    }
}
