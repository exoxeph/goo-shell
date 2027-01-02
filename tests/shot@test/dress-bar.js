// SPDX-License-Identifier: GPL-3.0-or-later
// The taskbar in the looks of the wallpaper (SHOT_FACES=smoke,terminal: only those): apps called by name, quiet icons, few apps and many,
// one coming, asking and going; and Zorin's own bar again afterwards.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const APP = 'org.gnome.Calculator';

export async function dressBar({note, wait, shot}) {
    const check = (ok, name) => note((ok ? 'PASS ' : 'FAIL ') + name), ext = uuid => Main.extensionManager.lookup(uuid)?.stateObj;
    const {looks} = globalThis.__deskwidgetsTest, pointer = globalThis._shotTestDevices[1];
    const bar = () => [...ext('blobbar@local')?._bars?.values() ?? []][0], crew = () => bar()?.crew, icons = () => [...crew().items.values()];
    const move = (x, y) => pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
    const app = id => Shell.AppSystem.get_default().lookup_app(`${id}.desktop`), iconOf = id => icons().find(i => i.app.id === `${id}.desktop`);
    const until = async (fn, ms) => {
        for (let t = 0; t < ms; t += 16, await wait(16)) {
            if (fn()) return fn();
        }
        return null;
    };
    const names = () => icons().map(i => crew().icons.signs.get(i)).filter(s => s?.on).map(s => s.text);
    const plain = () => icons().every(i => i.icon._iconBin.opacity === 255 && !i.icon._iconBin.get_effect('blobbar-quiet')) && !crew().icons.signs.size;
    // what of the buttons could stay behind
    const built = () => JSON.stringify((global.zorinTaskbar?.panels?.[0]?.taskbar?._getAppIcons() ?? [])
        .map(i => [i._dtpIconContainer.get_n_children(), i._iconContainer.x_align, i.icon._iconBin.opacity, i.icon._iconBin.get_effects().length, i.width, i.height]));
    const pinned = global.settings.get_strv('favorite-apps');
    const ids = [...new Set([...pinned, ...Gio.AppInfo.get_all().filter(a => a.should_show()).map(a => a.get_id())])].filter(id => Shell.AppSystem.get_default().lookup_app(id));
    const pin = async n => {
        global.settings.set_strv('favorite-apps', ids.slice(0, n));
        await until(() => icons().length >= n, 3000);
        await wait(700);
    };
    // the names end before the readings begin
    const clear = () => {
        const last = icons().at(-1), row = crew().taskbar._scrollView, end = row.get_transformed_position()[0] + row.get_transformed_size()[0];
        return Math.min(end, last.get_transformed_position()[0] + last.get_transformed_size()[0]) <= bar().end;
    };
    const {scale_factor: scale} = St.ThemeContext.get_for_stage(global.stage);
    move(950 * scale, 750 * scale);
    Main.overview.hide();
    looks.setLook({skin: 'original', quiet: false});
    await pin(3);
    await wait(800);
    const first = built();
    check(!!crew() && plain(), 'Original: icons as they are');
    await shot('bar-original-3');
    for (const skin of (GLib.getenv('SHOT_FACES') || 'stealth,smoke,terminal').split(',')) {
        const terminal = skin === 'terminal';
        looks.setLook({skin, quiet: false});
        await wait(1800);
        check(terminal ? names().length === icons().length : plain(), `${skin}: ${terminal ? names() : 'icons in their colours'}`);
        check((bar().effect._values.glass[0] > 0) === (skin === 'smoke'), `${skin}: ${skin === 'smoke' ? 'of glass' : 'no glass'}`);
        await shot(`bar-${skin}-3`);

        app(APP).open_new_window(-1);
        const drop = await until(() => crew().drops.find(d => d.copy), 15000);
        await wait(130);
        check(bar().goal.pills[0][3] - bar().goal.pills[0][1] > 40 * scale, `${skin}: the bar stays as high as it is`);
        await shot(`bar-${skin}-bud`);
        await until(() => !crew().drops.length, 4000);
        const icon = iconOf(APP), sign = () => crew().icons.signs.get(icon);
        check(!!drop && (terminal ? sign().label.opacity === 255 && icon.icon._iconBin.opacity === 0 : icon.icon._iconBin.opacity === 255), `${skin}: an app comes`);
        app(APP).open_new_window(-1);
        await until(() => icon._nWindows > 1, 8000);
        await wait(700);
        if (terminal)
            check(/ 2$/.test(sign().text), `two windows: ${sign().text}`);
        const animator = crew().taskbar.iconAnimator;
        animator.addAnimation(icon.icon._iconBin, 'dance');
        const monitor = crew().liquids.monitor, state = monitor.getState;
        monitor.getState = a => a === icon.app ? {'progress-visible': true, progress: 0.42} : state.call(monitor, a);
        crew().liquids.tell(icon);
        await wait(900);
        check(crew().count.dots === 1 && (terminal ? /42%$/.test(sign().text) && !crew().count.liquids : crew().count.liquids === 1), `${skin}: it asks, and is at 42%`);
        await shot(`bar-${skin}-asks`);
        delete monitor.getState;
        crew().liquids.tell(icon);
        animator.removeAnimation(icon.icon._iconBin, 'dance');

        looks.setLook({quiet: true});
        await wait(900);
        const bins = icons().map(i => i.icon._iconBin);
        check(bins.every(b => b.get_effect('blobbar-quiet') && b.opacity === 205) && (!terminal || names().length === icons().length), `${skin}: quiet`);
        const [x, y] = bins[1].get_transformed_position();
        move(x + 20, y + 20);
        await wait(500);
        check(bins[1].opacity === 255 && bins[1].get_effect('blobbar-quiet').factor === 0 && bins[0].opacity === 205, `${skin}: its colour comes back under the mouse`);
        await shot(`bar-${skin}-quiet`);
        move(950 * scale, 750 * scale);
        await wait(700);
        // the names become shorter: the row wants to be narrower than its buttons still are, and an app may leave just then
        let lost = 0, wants = 0;
        const eye = global.stage.connect('before-update', () => {
            const row = crew().taskbar._scrollView, last = icons().at(-1).icon._iconBin, x = last.get_transformed_position()[0] + last.get_transformed_size()[0] / 2;
            wants += !row.has_allocation();
            lost += !crew()._inView([x, 0, x, 0]);
        });
        looks.setLook({quiet: false});
        await wait(400);
        global.stage.disconnect(eye);
        check(!lost, `${skin}: always in sight while the row is laid out (${lost} times not, ${wants} frames on its way)`);
        app(APP).get_windows().forEach(w => w.delete(global.get_current_time()));
        const going = await until(() => crew().drops.find(d => d.kind === 'close'), 4000);
        await wait(80);
        check(bar().goal.pills[0][3] - bar().goal.pills[0][1] > 40 * scale, `${skin}: the bar stays as high`);
        await shot(`bar-${skin}-goes`);
        await until(() => !crew().drops.length, 3000);
        await wait(500);
        // that app put its old copy of these throwaway settings over ours when it went
        looks.setLook({quiet: false});
        await wait(700);
        check(!!going && !iconOf(APP) && crew().count.copies === 0, `${skin}: and goes (${going ? 'seen' : 'not seen'}, ${iconOf(APP) ? `still there with ${app(APP).get_windows().length} windows` : 'gone'}, ${crew().count.copies} copies)`);

        for (const n of [12, 25]) {
            await pin(n);
            await wait(500);
            check(clear() && (terminal ? names().length > 0 || n > 20 : plain()), `${skin}: ${n} apps, ${names().length} by name`);
            await shot(`bar-${skin}-${n}`);
        }
        await pin(3);
        // it rests: no frames of ours
        await wait(1500);
        check(!ext('blobbar@local')._clock.is_playing(), `${skin}: still`);
    }
    looks.setLook({skin: 'original'});
    await wait(1500);
    check(plain() && built() === first, `Original again (${built()} / ${first})`);
    await shot('bar-original-again');
    looks.setLook({skin: 'terminal', quiet: true});
    await wait(1200);
    // only us: told to GNOME, that would start Zorin's afresh too, and hide what we leave behind
    const ours = ext('blobbar@local');
    ours.disable();
    await wait(1200);
    const bare = built();
    await shot('bar-off');
    check(bare === first, `Zorin's own bar without us (${bare} / ${first})`);
    ours.enable();
    looks.setLook({skin: 'original', quiet: false});
    global.settings.set_strv('favorite-apps', pinned);
    await wait(1500);
    check(!!crew() && plain(), 'and dressed again');
}
