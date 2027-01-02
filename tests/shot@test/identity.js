// Card 10, "goo identity": the taskbar's drops, the island's reactions, the lock screen's recoil. Only what a headless
// shell can really do; what is simulated says so in its note.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const APPS = ['org.gnome.Calculator', 'org.gnome.TextEditor', 'org.gnome.clocks', 'org.gnome.baobab', 'org.gnome.Characters'];

export async function identity(which, {note, wait, shot}) {
    const check = (ok, name) => note(`${ok ? 'PASS' : 'FAIL'} ${name}`);
    const ext = uuid => Main.extensionManager.lookup(uuid)?.stateObj;
    const bar = () => [...ext('blobbar@local')?._bars?.values() ?? []][0];
    const life = () => bar()?.crew;
    const reactions = () => ext('parasite@local')?._parts?.find(p => p.name === 'reactions');
    const acts = () => [...reactions()?._acts ?? []].map(a => a.name).join(',');
    const pointer = globalThis._shotTestDevices[1];
    const move = (x, y) => pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
    const press = (on, button = Clutter.BUTTON_PRIMARY) => pointer.notify_button(GLib.get_monotonic_time(), button,
        on ? Clutter.ButtonState.PRESSED : Clutter.ButtonState.RELEASED);
    const click = async (x, y, button) => {
        move(x, y);
        await wait(60);
        press(true, button);
        await wait(50);
        press(false, button);
    };
    const app = id => Shell.AppSystem.get_default().lookup_app(`${id}.desktop`);
    const open = id => app(id)?.open_new_window(-1);
    const close = id => app(id)?.get_windows().forEach(w => w.delete(global.get_current_time()));
    const itemOf = id => life()?.box.get_children().find(i => i.child?._delegate?.app?.id === `${id}.desktop`);
    const until = async (fn, ms) => {
        for (let t = 0; t < ms; t += 16) {
            const got = fn();
            if (got)
                return got;
            await wait(16);
        }
        return null;
    };
    const named = name => {
        const found = [];
        const walk = actor => {
            if (actor.name === name && actor.visible)
                found.push(actor);
            actor.get_children().forEach(walk);
        };
        walk(global.stage);
        return found.length;
    };
    const paints = async ms => {
        let n = 0;
        const id = global.stage.connect('after-paint', () => n++);
        await wait(ms);
        global.stage.disconnect(id);
        return n;
    };
    const frames = () => {
        const seen = [];
        const id = global.stage.connect('after-paint', () => seen.push(GLib.get_monotonic_time() / 1000));
        return () => {
            global.stage.disconnect(id);
            const gaps = seen.slice(1).map((t, i) => t - seen[i]).filter(g => g < 200).sort((a, b) => a - b);
            const at = q => gaps[Math.floor(gaps.length * q)]?.toFixed(1);
            return `${gaps.length} frames, median ${at(0.5)} ms, 95% ${at(0.95)} ms, worst ${gaps.at(-1)?.toFixed(1)} ms`;
        };
    };
    const rested = what => {
        const c = life()?.count;
        check(c && c.drops === 0 && c.copies === 0 && !ext('blobbar@local')._clock.is_playing() && !acts(),
            `${what}: nothing left over (${JSON.stringify(c)} ${acts()})`);
    };
    const settings = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
    const parasite = ext('parasite@local')?._settings;

    note(`parts ${ext('parasite@local')?._parts?.map(p => p.name)}`);
    if (!life()) {
        check(false, 'the taskbar is dressed');
        return;
    }
    move(1900, 1500);
    Main.overview.hide();
    await wait(1500);

    // the drops alone, slowed down so that a screenshot can catch them
    const slow = by => {
        const crew = life();
        delete crew.step;
        const step = crew.step;
        if (by < 1)
            crew.step = (dt, ...rest) => step.call(crew, dt * by, ...rest);
    };

    const taskbar = async () => {
        const monitor = Main.layoutManager.primaryMonitor;
        // one app, watched closely
        open(APPS[0]);
        const wait0 = GLib.get_monotonic_time();
        const item = await until(() => itemOf(APPS[0]), 15000);
        const drop = await until(() => life().drops[0], 1000);
        check(!!item && !!drop, `an opening app buds (after ${((GLib.get_monotonic_time() - wait0) / 1000).toFixed(0)} ms)`);
        check(item?.scale_x === 1 && item.opacity === 255 && item.child.reactive !== false, 'its button is full size and live at once');
        slow(0.12);
        const flying = await until(() => life().drops[0]?.up > 60 && life().drops[0], 1500);
        await shot('bud-1');
        await wait(700);
        await shot('bud-2');
        await wait(700);
        await shot('bud-3');
        await wait(700);
        await shot('bud-4');
        slow(1);
        note(`up ${flying?.up?.toFixed(0)} neck ${flying?.neck?.toFixed(2)}`);
        await until(() => !life().drops.length, 3000);
        check(item.child._delegate.icon._iconBin.opacity === 255, 'its real icon is back');
        await wait(600);
        await shot('bud-done');
        rested('after opening');

        // it is minimised: drains into its icon
        const win = app(APPS[0]).get_windows()[0];
        win.minimize();
        await wait(110);
        note(`drains ${ext('blobbar@local')._drains.list.size}`);
        await shot('drain-1');
        await wait(100);
        await shot('drain-2');
        await wait(1500);
        check(ext('blobbar@local')._drains.list.size === 0 && !named('blobbarDrain'), 'the drain is gone');
        win.unminimize();
        await wait(1200);

        // moving buttons about is not opening
        const box = life().box;
        const before = life().count.drops;
        box.remove_child(item);
        box.insert_child_at_index(item, 1);
        await wait(60);
        check(life().count.drops === before, 'reordering does not bud');
        check(typeof item.animateOutAndDestroy === 'function', 'still able to leave');

        // needs attention
        const icon = item.child._delegate;
        const animator = life().taskbar.iconAnimator;
        animator.addAnimation(icon.icon._iconBin, 'dance');
        await wait(90);
        await shot('attention');
        await wait(1200);
        check(animator._animations.dance.length === 0 && life().count.dots === 1, 'one pulse, then a dot, no dancing');
        await shot('attention-dot');
        const dotted = await paints(1500);
        check(dotted <= 8, `still while the dot waits (${dotted} frames)`);
        animator.removeAnimation(icon.icon._iconBin, 'dance');
        await wait(100);
        check(life().count.dots === 0, 'the dot goes when looked at');

        // progress, told the way an app does
        const tell = props => Gio.DBus.session.emit_signal(null, '/com/canonical/unity/launcherentry/1',
            'com.canonical.Unity.LauncherEntry', 'Update',
            new GLib.Variant('(sa{sv})', [`application://${APPS[0]}.desktop`, props]));
        tell({progress: new GLib.Variant('d', 0.45), 'progress-visible': new GLib.Variant('b', true),
            count: new GLib.Variant('x', 7), 'count-visible': new GLib.Variant('b', true)});
        await wait(250);
        await shot('progress-rising');
        await wait(1300);
        await shot('progress-45');
        check(life().count.liquids === 1, 'progress fills the icon');
        const badge = icon._numberOverlayBin?.visible;
        check(badge === true, `the unread count is Zorin's own (${icon._numberOverlayLabel?.text})`);
        const filled = await paints(1500);
        check(filled <= 8, `still while progress waits (${filled} frames)`);
        // out of sight behind a fullscreen window, and back
        win.make_fullscreen();
        await wait(1200);
        tell({progress: new GLib.Variant('d', 0.8), 'progress-visible': new GLib.Variant('b', true)});
        await wait(2000);
        check(!ext('blobbar@local')._clock.is_playing(), `still behind a fullscreen window (icon mapped ${icon.icon._iconBin.mapped})`);
        win.unmake_fullscreen();
        await wait(2500);
        await shot('progress-80');
        check(life().count.liquids === 1 && [...life().liquids.values()][0].level.value === 0.8, 'and right again after it');
        tell({'progress-visible': new GLib.Variant('b', false), 'count-visible': new GLib.Variant('b', false)});
        await wait(1500);
        check(life().count.liquids === 0, 'full, then gone');

        // closing, watched closely
        close(APPS[0]);
        const sinking = await until(() => life().drops.find(d => d.kind === 'close'), 5000);
        check(!!sinking, 'closing the last window sinks it');
        slow(0.1);
        await wait(500);
        await shot('sink-1');
        await wait(500);
        await shot('sink-2');
        await wait(400);
        await shot('sink-3');
        slow(1);
        await until(() => !life().drops.length, 3000);
        await wait(900);
        rested('after closing');
        await shot('sink-done');

        // five quickly, then closed while the last still fly
        const stop = frames();
        APPS.forEach(open);
        let most = 0;
        for (let t = 0; t < 9000; t += 30) {
            most = Math.max(most, life().count.drops);
            await wait(30);
        }
        note(`five quickly: at most ${most} drops; ${stop()}`);
        check(APPS.every(itemOf), 'all five have buttons');
        await shot('five-open');
        const stop2 = frames();
        APPS.forEach(close);
        await wait(3500);
        note(`five closing: ${stop2()}`);
        check(!APPS.some(itemOf), 'all five are gone');
        rested('after five');
        await shot('five-closed');

        // closed while still flying in
        open(APPS[0]);
        const early = await until(() => life().drops[0]?.copy && life().drops[0], 15000);
        const it = early?.item;
        it?.animateOutAndDestroy();     // as Zorin does when the last window goes
        await wait(50);
        check(life().drops[0]?.kind === 'close', 'closed in flight: it turns back');
        await wait(1500);
        rested('closed in flight');
        close(APPS[0]);
        await wait(1500);

        // a real click on the button while its picture is still flying
        open(APPS[3]);
        const at = await until(() => life().drops[0]?.rect && life().drops[0], 15000);
        const win3 = app(APPS[3]).get_windows()[0];
        slow(0.05);
        await until(() => global.display.focus_window === win3, 2000);
        const had = global.display.focus_window === win3;
        note(`still flying ${!!life().drops.length}`);
        if (at) {
            const [x, y] = [(at.rect[0] + at.rect[2]) / 2, (at.rect[1] + at.rect[3]) / 2];
            move(x, y);
            await wait(20);
            const under = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, x, y);
            check(itemOf(APPS[3])?.contains(under), 'the pointer meets the button during the bud');
            press(true);
            await wait(40);
            press(false);
            await wait(900);
            const now3 = app(APPS[3]).get_windows()[0];
            note(`click: focused before ${had}, now ${global.display.focus_window === now3}, minimised ${now3?.minimized}, overview ${Main.overview.visible}, preview ${life().taskbar.previewMenu.opened}`);
            slow(1);
            check(win3?.minimized === true || app(APPS[3]).get_windows()[0]?.minimized, 'a click during the bud works (it minimised)');
        }
        move(1900, 1500);
        await wait(1500);
        close(APPS[3]);
        await wait(2000);

        // a music app's preview: a pretend player that says it is the calculator
        const asked = [];
        const iface = Gio.DBusNodeInfo.new_for_xml(`<node><interface name="org.mpris.MediaPlayer2">
            <property name="DesktopEntry" type="s" access="read"/></interface><interface name="org.mpris.MediaPlayer2.Player">
            <method name="PlayPause"/><method name="Next"/><method name="Previous"/>
            <property name="PlaybackStatus" type="s" access="read"/><property name="CanGoNext" type="b" access="read"/>
            <property name="CanGoPrevious" type="b" access="read"/><property name="CanControl" type="b" access="read"/>
            </interface></node>`);
        const player = {DesktopEntry: 'org.gnome.Calculator', PlaybackStatus: 'Playing', CanGoNext: true, CanGoPrevious: true,
            CanControl: true, PlayPause() { asked.push('PlayPause'); }, Next() { asked.push('Next'); }, Previous() { asked.push('Previous'); }};
        const objects = iface.interfaces.map(info => {
            const object = Gio.DBusExportedObject.wrapJSObject(info, player);
            object.export(Gio.DBus.session, '/org/mpris/MediaPlayer2');
            return object;
        });
        const owned = Gio.bus_own_name_on_connection(Gio.DBus.session, 'org.mpris.MediaPlayer2.pretend', 0, null, null);
        open(APPS[0]);
        const tune = await until(() => itemOf(APPS[0]), 15000);
        await wait(2500);
        app(APPS[0]).get_windows()[0].minimize();
        await wait(900);
        const menu = life().taskbar.previewMenu;
        const [tx, ty] = tune.get_transformed_position();
        move(tx + tune.width / 2, ty + tune.height / 2);
        const row = await until(() => life().music.row, 4000);
        check(!!row, 'the preview of a music app has buttons');
        if (row) {
            await wait(1200);
            const [bx, by] = row.get_child_at_index(1).get_transformed_position();
            const [bw, bh] = row.get_child_at_index(1).get_transformed_size();
            // up into the preview, then to the button, as a hand would
            for (let i = 1; i <= 10; i++) {
                move(tx + tune.width / 2 + (bx + bw / 2 - tx - tune.width / 2) * i / 10, ty + 20 + (by + bh / 2 - ty - 20) * i / 10);
                await wait(25);
            }
            await wait(300);
            note(`row still there ${life().music.row === row}`);
            await click(bx + bw / 2, by + bh / 2);
            await wait(400);
            check(asked.join() === 'PlayPause', `a real click plays or pauses (${asked})`);
            check(app(APPS[0]).get_windows()[0].minimized, 'and does not raise the window');
            // not before the click: a screenshot stalls the headless shell past Zorin's time to cross to the preview
            await shot('music');
            objects[1].emit_property_changed('PlaybackStatus', new GLib.Variant('s', 'Paused'));
            await wait(200);
            check(life().music.row?.get_child_at_index(1).child.icon_name === 'media-playback-start-symbolic', 'it follows the player');
        }
        move(1900, 1200);
        await wait(2500);
        check(!life().music.row && !menu.opened && !life().music.watch, 'gone with the preview');
        Gio.bus_unown_name(owned);
        objects.forEach(o => o.unexport());
        close(APPS[0]);
        await wait(2500);

        // a full bar: the same with room for only three buttons
        const view = life().taskbar._scrollView;
        note(`scroll view ${!!view} ${view?.width}`);
        if (view) {
            view.get_transformed_size = () => [330, view.height];
            open(APPS[2]);
            const out = await until(() => itemOf(APPS[2]), 15000);
            let any = 0;
            for (let i = 0; i < 40; i++) {
                any = Math.max(any, life().layer.get_n_children());
                await wait(16);
            }
            check(any === 0 && out.child._delegate.icon._iconBin.opacity === 255, 'a button out of sight (simulated full bar): no drop, icon there');
            delete view.get_transformed_size;
            close(APPS[2]);
            await wait(2500);
        }

        // a pinned app: its button stays, so nothing buds
        const favourite = life().box.get_children().map(i => i.child?._delegate?.app).find(a => a && !a.get_windows().length);
        note(`pinned: ${!!favourite}`);

        // a full bar
        const spacing = life().box.get_children().length;
        note(`buttons now ${spacing}, bar ${monitor.width}`);
        rested('taskbar done');
        move(1900, 1500);
        await wait(3000);
        note(`paints in 5 s at rest: ${await paints(5000)}`);
    };

    if (which === 'taskbar')
        await taskbar();
    // after an app closes everything goes still again, and says which clock does not
    if (which === 'rest') {
        const clocks = () => `bar ${ext('blobbar@local')._clock.is_playing()} drains ${ext('blobbar@local')._drains.list.size} ` +
            `parasite ${ext('parasite@local')._parts.filter(p => p._clock?.is_playing()).map(p => p.name)}`;
        note(`before ${await paints(4000)}, ${clocks()}`);
        Main.extensionManager.openExtensionPrefs('goo-shell@local', '', {});
        await wait(5000);
        note(`open ${await paints(4000)}, ${clocks()}`);
        global.get_window_actors().forEach(a => a.meta_window.delete(global.get_current_time()));
        for (let i = 0; i < 4; i++) {
            await wait(1500);
            note(`closed ${await paints(4000)}, ${clocks()} windows ${global.get_window_actors().length}`);
        }
    }
    if (which === 'island')
        await island({note, wait, shot, check, ext, reactions, acts, move, press, click, until, app, open, close, paints, named,
            settings, parasite});
    if (which === 'life')
        await lifecycle({note, wait, shot, check, ext, bar, life, reactions, acts, move, until, app, open, close, paints, named,
            settings, parasite, itemOf, rested});
    note(`PASS identity-${which} ran to the end`);
}

async function island(t) {
    const pointer = globalThis._shotTestDevices[1];
    const {note, wait, shot, check, ext, reactions, acts, move, press, click, until, app, open, paints} = t;
    try {
        Gio.Subprocess.new([`${GLib.getenv('REAL_HOME')}/.local/bin/isled`], Gio.SubprocessFlags.STDOUT_SILENCE | Gio.SubprocessFlags.STDERR_SILENCE);
    } catch (e) {
        note(`isled ${e.message}`);
    }
    await wait(3000);
    const isle = () => ext('isle@zickrian.github.io')?._controller;
    check(!!reactions(), 'reactions are on');
    check(Object.hasOwn(isle(), '_dismissAlert'), "Isle's dismissal is listened to");
    const r = reactions();
    const play = async (name, act, times) => {
        check(!!act, `${name} plays`);
        let at = 0;
        for (const [i, ms] of times.entries()) {
            await wait(ms - at);
            at = ms;
            await shot(`${name}-${i + 1}`);
        }
        await until(() => !acts(), 8000);
        check(!acts() && !t.named('parasiteReaction') && !r._clock.is_playing(), `${name} is over, nothing left`);
        await wait(300);
    };
    await play('breath', r._breathe(), [1900]);
    await play('spike', r._spike(), [90]);
    // simulated: the numbers, not the battery
    r._battery(12);
    await play('droop', acts() === 'droop', [2500]);
    r._battery(null);
    check(r._tired === false, 'plugged in: awake again');
    const engine = ext('codepulse@local')?._engine;
    check(!!engine, 'codepulse is there');
    if (engine) {
        engine._emit('arrived', [{runId: 1, tone: 'positive'}]);
        check(!acts(), 'a passing build does nothing');
        engine._emit('arrived', [{runId: 2, tone: 'negative'}]);
        check(await until(() => acts() === 'spike', 1500), 'a failing build (simulated) spikes');
        await until(() => !acts(), 3000);
    }

    // reactions slowed down so that a screenshot can catch them
    const slow = by => {
        delete r._play;
        const play = r._play;
        if (by < 1) {
            r._play = act => {
                const step = act.step;
                act.step = (dt, s) => step.call(act, dt * by, s);
                return play.call(r, act);
            };
        }
    };

    // notifications, as an app sends them
    const send = async (title, timeout = -1) => {
        await new Promise(done => Gio.DBus.session.call('org.freedesktop.Notifications', '/org/freedesktop/Notifications',
            'org.freedesktop.Notifications', 'Notify', new GLib.Variant('(susssasa{sv}i)', ['Test', 0, 'mail-unread-symbolic', title,
                'Shall we eat at one? The place on the corner.', [], {}, timeout]), null, 0, 5000, null, (b, res) => {
                try {
                    b.call_finish(res);
                } catch (e) {
                    note(`notify ${e.message}`);
                }
                done();
            }));
        await until(() => isle()._presentation === 'peek', 4000);
        await wait(700);
    };
    const pop = async how => {
        await send(`Lunch ${how}`);
        check(isle()._presentation === 'peek' && isle()._alert?.kind === 'notification', `${how}: the notification is on the island (${isle()._alert?.kind})`);
    };
    const boxOf = a => {
        const [x, y] = a.get_transformed_position(), [w, h] = a.get_transformed_size();
        return [x + w / 2, y + h / 2];
    };
    // a two-finger flick, and a right click, before resting there opens the island
    for (const how of ['scroll', 'right click']) {
        await pop(how);
        move(...boxOf(isle()._island));
        await wait(30);
        if (how === 'scroll') {
            for (let i = 0; i < 4; i++) {
                pointer.notify_scroll_continuous(GLib.get_monotonic_time(), 0, 30, Clutter.ScrollSource.FINGER, 0);
                await wait(16);
            }
        } else {
            press(true, Clutter.BUTTON_SECONDARY);
            await wait(20);
            press(false, Clutter.BUTTON_SECONDARY);
        }
        const got = await until(() => acts() === 'swallow', 500);
        note(`${how}: ${got ? 'swallowed' : `not (${isle()._presentation}, alert ${!!isle()._alert})`}`);
        move(1900, 1500);
        await wait(2500);
    }
    // the cross shows only when hovering does not open the island (a setting of Isle's; only this throwaway shell's)
    isle()._settings.set_string('open-on', 'click');
    await pop('cross');
    await shot('swallow-0');
    const [ix, iy] = boxOf(isle()._island);
    move(ix, iy);
    await wait(350);
    const cross = isle()._peek._close;
    note(`cross shown ${cross.opacity}`);
    if (isle()._presentation === 'peek') {
        const stop = [];
        const id = global.stage.connect('after-paint', () => stop.push(GLib.get_monotonic_time() / 1000));
        slow(0.07);
        await click(...boxOf(cross));
        const got = await until(() => acts() === 'swallow', 600);
        check(!!got, 'the cross: swallowed');
        for (let i = 1; i <= 5; i++) {
            await shot(`swallow-${i}`);
            await wait(700);
        }
        slow(1);
        await until(() => !acts(), 12000);
        global.stage.disconnect(id);
        const gaps = stop.slice(1).map((v, i) => v - stop[i]).sort((a, b) => a - b);
        note(`swallow frames median ${gaps[gaps.length >> 1]?.toFixed(1)} ms (while taking screenshots)`);
    }
    move(1900, 1500);
    await wait(1200);
    await shot('swallow-done');
    check(!acts() && !t.named('parasiteReaction'), 'swallow leaves nothing');

    await pop('timeout');
    let seen = false;
    for (let i = 0; i < 700 && isle()._alert; i++) {
        seen ||= acts().includes('swallow');
        await wait(16);
    }
    await wait(200);
    check(!isle()._alert && !seen && !acts().includes('swallow'), 'timed out: not swallowed');
    await wait(1000);

    await pop('drag');
    move(...boxOf(isle()._island));
    await wait(100);
    {
        const [x, y] = boxOf(isle()._island);
        press(true);
        for (let i = 1; i <= 25; i++) {
            move(x + i * 16, y);
            await wait(12);
            seen ||= acts().includes('swallow');
        }
        press(false);
        for (let i = 0; i < 60; i++) {
            await wait(16);
            seen ||= acts().includes('swallow');
        }
        check(!seen, `dragged aside: Isle's own slide (alert left: ${!!isle()._alert})`);
    }
    move(1900, 1500);
    await wait(1500);
    isle()._alert && isle()._dismissAlert(true);
    await wait(800);

    // a real window dragged with the pointer
    open('org.gnome.Calculator');
    const win = await until(() => app('org.gnome.Calculator').get_windows()[0], 15000);
    await wait(2500);
    if (win) {
        const work = win.get_work_area_current_monitor();
        const f = win.get_frame_rect();
        win.move_frame(true, Math.round(work.x + work.width / 2 - f.width / 2), work.y + 600);
        await wait(400);
        const g = win.get_frame_rect();
        const from = [g.x + g.width / 2, g.y + 14];
        const travel = async to => {
            move(...from);
            await wait(100);
            press(true);
            await wait(80);
            for (let i = 1; i <= 24; i++) {
                move(from[0] + 2, from[1] + (to - g.y) * i / 24);
                await wait(16);
            }
        };
        let ops = [];
        const id = global.display.connect('grab-op-begin', (_, w, op) => ops.push(op));
        await travel(work.y + 150);
        await wait(200);
        await shot('reach-far');
        move(from[0] + 2, from[1] + work.y + 60 - g.y);
        await wait(300);
        note(`grab ops ${ops} known ${Meta.GrabOp.MOVING},${Meta.GrabOp.KEYBOARD_MOVING},${Meta.GrabOp.WINDOW_FLAG_UNCONSTRAINED}`);
        global.display.disconnect(id);
        check(acts() === 'reach', `a real drag: it reaches (${acts()}, window at ${win.get_frame_rect().y}, top ${work.y})`);
        await shot('reach');
        // Zorin's layout panel is open now, right where the strands go: they must reach it, and it must not cover them
        const strip = Main.layoutManager.uiGroup.get_children().map(a => a.get_first_child())
            .find(a => a?.has_style_class_name?.('snap-assistant'));
        if (strip) {
            const top = strip.get_transformed_position()[1], out = [...reactions()._acts][0], canvas = out.limbs.canvas;
            const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
            const tips = out.tips.map(t => Math.round(t.y.value)), order = Main.layoutManager.uiGroup.get_children();
            check(strip.showing && canvas.visible && out.out.value > 0.7 && tips.every(y => y + 9 * scale > top + 6 * scale) &&
                order.indexOf(canvas) > order.indexOf(strip.get_parent()), `the strands show over Zorin's panel (${tips}, top ${Math.round(top)})`);
            check(tips.every(y => y + 9 * scale <= top + strip.get_first_child().y), 'and cover none of its layouts');
            // out of the panel's reach and back: the lip draws in over some frames instead of vanishing
            const lips = [];
            move(from[0] + 2, from[1] + work.y + 500 - g.y);
            for (let i = 0; i < 60; i++) {
                await wait(16);
                lips.push(out.lip.value);
            }
            check(lips.filter(v => v > 0.05 && v < 0.95).length > 3 && lips.at(-1) < 0.05 && !canvas.visible,
                `and lets go smoothly (${lips.filter((_, i) => i % 6 === 0).map(v => v.toFixed(2))})`);
            move(from[0] + 2, from[1] + work.y + 60 - g.y);
            await wait(400);
        }
        press(false);
        await wait(330);
        await shot('snap');
        await wait(900);
        check(win.get_frame_rect().y === work.y, `let go near the top: snapped (${win.get_frame_rect().y} / ${work.y})`);
        check(!acts() && win.get_compositor_private().translation_y === 0, 'nothing left of it');
        await shot('snap-done');
        win.move_frame(true, g.x, g.y);
        await wait(400);
        await travel(g.y - 100);
        press(false);
        await wait(800);
        check(Math.abs(win.get_frame_rect().y - (g.y - 100)) < 30, 'let go lower down: left where it was put');
        check(!acts(), 'no strands left');

        // dropped on a tile of Zorin's strip: exactly what Zorin does alone
        const tiles = [];
        for (const strength of ['off', 'subtle']) {
            t.parasite.set_string('strength', strength);
            // a fresh window each time: one that has been on a tile is not dragged the same way twice
            const seen = app('org.gnome.Calculator').get_windows();
            open('org.gnome.Calculator');
            const win = await until(() => app('org.gnome.Calculator').get_windows().find(w => !seen.includes(w)), 15000);
            await wait(2000);
            win.activate(global.get_current_time());
            win.move_resize_frame(true, g.x, g.y, g.width, g.height);
            await wait(700);
            await travel(work.y + 60);
            await wait(500);
            const [px] = global.get_pointer();
            for (let i = 1; i <= 10; i++) {
                move(px + 6 * i, work.y + 110);
                await wait(25);
            }
            await wait(500);
            press(false);
            await wait(1800);
            const q = win.get_frame_rect();
            tiles.push([q.x, q.y, q.width, q.height].join());
            note(`strip drop, ${strength}: ${tiles.at(-1)} tiled ${!!win.assignedTile} (was ${g.width}x${g.height})`);
        }
        check(tiles[0] === tiles[1], "a tile of Zorin's is left alone");
    }
    move(1900, 1500);

    // GNOME's screenshot screen, its own button pressed
    const ui = Main.screenshotUI;
    ui.screenshot_taken = 0;
    const taken = ui.connect('screenshot-taken', () => ui.screenshot_taken++);
    ui.open();
    await until(() => ui.visible && ui._stageScreenshot.get_content(), 5000);
    await wait(900);
    ui._selectionButton.checked = true;
    await wait(200);
    slow(0.07);
    ui._onCaptureButtonClicked();
    const got = await until(() => acts() === 'carry', 1000);
    check(!!got, 'a screenshot is carried up');
    for (let i = 1; i <= 5; i++) {
        await shot(`carry-${i}`);
        await wait(900);
    }
    slow(1);
    await until(() => !acts(), 12000);
    await wait(500);
    check(ui.screenshot_taken === 1, 'and saved as ever');
    ui.disconnect(taken);
    check(!acts() && !t.named('parasiteReaction'), 'carry leaves nothing');
    // The dragged window stays open: this headless shell dies when one closes, with or without our add-ons.
    move(1900, 1500);
    await wait(6000);
    note(`paints in 5 s at rest: ${await paints(5000)}`);
}

async function lifecycle(t) {
    const {note, wait, shot, check, ext, life, reactions, until, open, close, itemOf, rested, parasite, settings, paints} = t;
    const awake = () => !!life() && !!reactions() && ['blobbar@local', 'parasite@local', 'lockrice@local']
        .every(u => Main.extensionManager.lookup(u)?.state === 1);
    const alive = async () => check(await until(awake, 8000), 'all awake');
    for (let round = 1; round <= 2; round++) {
        open('org.gnome.Calculator');
        await until(() => life()?.drops.length, 15000);   // locked mid-bud
        // no idle hardware here: locking would leave the screen dark
        if (Main.screenShield._shortLightbox)
            Main.screenShield._shortLightbox.lightOn = () => {};
        Main.screenShield.lock(false);
        await wait(5000);
        check(Main.sessionMode.isLocked, `locked ${round}`);
        const dialog = Main.screenShield._dialog;
        Main.screenShield.showDialog();
        dialog?._showPrompt?.();
        await wait(2500);
        const prompt = dialog?._authPrompt;
        const scene = ext('lockrice@local')._scene;
        check(!!prompt && !!scene, 'the password box is up');
        if (prompt?._userVerifier) {
            // simulated: the signal only; no password is ever typed here
            await shot(`lock-${round}-before`);
            const focus = global.stage.get_key_focus();
            const calm = scene._body.map(s => s.target);
            const lock = ext('lockrice@local');
            note(`watcher ${!!lock._watcher} heard on ${lock._verifier === prompt._userVerifier} power ${lock._power} scene ${lock._scene === scene} asking ${lock._asking}`);
            prompt._userVerifier.emit('verification-failed', 'gdm-password', true);
            let off = 0;
            for (let i = 0; i < 12; i++) {
                off = Math.max(off, ...scene._body.map((s, j) => Math.abs(s.value - calm[j])));
                if (i === 5)
                    await shot(`lock-${round}-recoil`);
                await wait(16);
            }
            check(off > 4, `recoils (simulated failure) by ${off.toFixed(0)} px`);
            check(global.stage.get_key_focus() === focus, 'the keys still go to the same place');
            check(prompt._entry.reactive && prompt._entry.mapped, 'typing is not blocked');
            await wait(1500);
            const left = Math.max(...scene._body.map(s => Math.abs(s.value - s.target)));
            check(left < 1, 'and settles');
        }
        Main.screenShield.deactivate(false);
        const heights = [];
        for (let i = 0; i < 540; i++) {
            const high = ext('lockrice@local')?._greeting?.scene?._notch[1].target;
            if (high !== undefined && heights.at(-1) !== high) {
                heights.push(high);
            }
            await wait(15);
        }
        check(heights.length === 4 && heights[2] > heights[1] && heights[3] < heights[0], `greets, stretches, settles (${heights.map(Math.round)})`);
        check(!Main.sessionMode.isLocked, `unlocked ${round}`);
        await alive();
        close('org.gnome.Calculator');
        await wait(2500);
        rested(`after lock ${round}`);
        await until(() => Object.hasOwn(ext('isle@zickrian.github.io')?._controller ?? {}, '_dismissAlert'), 4000);
        check(Object.hasOwn(ext('isle@zickrian.github.io')?._controller ?? {}, '_dismissAlert'), 'listening to the new Isle');
    }
    await shot('after-unlock');

    // strengths, and still motion
    for (const strength of ['full', 'subtle', 'off']) {
        parasite.set_string('strength', strength);
        await wait(200);
        open('org.gnome.Calculator');
        const item = await until(() => itemOf('org.gnome.Calculator'), 15000);
        await wait(30);
        const n = life().drops.length;
        check(strength === 'off' ? n === 0 && !reactions() : n === 1 && !!reactions(), `strength ${strength}: ${n} drops, reactions ${!!reactions()}`);
        const peak = await (async () => {
            let up = 0;
            for (let i = 0; i < 60; i++) {
                up = Math.max(up, life().drops[0]?.up ?? 0);
                await wait(10);
            }
            return up;
        })();
        note(`${strength} throws it ${peak.toFixed(0)} px up`);
        await wait(900);
        const icon = item?.child._delegate.icon._iconBin;
        check(icon?.opacity === 255 && item.scale_x === 1, `strength ${strength}: the icon is there (opacity ${icon?.opacity}, scale ${item?.scale_x}, on stage ${item?.mapped})`);
        if (strength === 'off') {
            const animator = life().taskbar.iconAnimator, bin = item.child._delegate.icon._iconBin;
            animator.addAnimation(bin, 'dance');
            check(animator._animations.dance.length === 1, `off: Zorin's own dance (${animator._animations.dance.length})`);
            animator.removeAnimation(bin, 'dance');
        }
        close('org.gnome.Calculator');
        await wait(2500);
        // or the next round finds this one, still leaving
        check(await until(() => !itemOf('org.gnome.Calculator'), 10000), `strength ${strength}: its icon has left`);
    }
    parasite.set_string('strength', 'subtle');
    settings.set_boolean('enable-animations', false);
    await wait(300);
    open('org.gnome.Calculator');
    const item = await until(() => itemOf('org.gnome.Calculator'), 15000);
    await wait(40);
    check(life().drops.length === 0 && item.child._delegate.icon._iconBin.opacity === 255, 'reduced motion: it is simply there');
    check(!reactions()?._breathe() && !reactions()?._spike(), 'reduced motion: no reactions');
    close('org.gnome.Calculator');
    await wait(1500);
    settings.set_boolean('enable-animations', true);

    // switched off, everything of Zorin's, Isle's and GNOME's is as it was
    const box = life().box, animator = life().taskbar.iconAnimator, monitor = life().monitor;
    const controller = ext('isle@zickrian.github.io')._controller;
    Main.extensionManager.disableExtension('blobbar@local');
    Main.extensionManager.disableExtension('parasite@local');
    await wait(1500);
    check(!Object.hasOwn(animator, 'addAnimation') && !Object.hasOwn(monitor ?? {}, 'emit') &&
        !box.get_children().some(i => Object.hasOwn(i, 'animateOutAndDestroy') || Object.hasOwn(i, 'show')), "off: Zorin's methods are its own");
    check(!Object.hasOwn(controller, '_dismissAlert') && !Object.hasOwn(Main.screenshotUI, '_saveScreenshot'), "off: Isle's and GNOME's too");
    check(!t.named('blobbarLife') && !t.named('parasiteReaction'), 'off: no canvases');
    Main.extensionManager.enableExtension('blobbar@local');
    Main.extensionManager.enableExtension('parasite@local');
    await wait(2000);
    await alive();
    for (const uuid of ['parasite@local', 'goo-shell@local']) {
        Main.extensionManager.openExtensionPrefs(uuid, '', {});
        await wait(4000);
        await shot(`prefs-${uuid.split('@')[0]}`);
        check(global.get_window_actors().length > 0, `${uuid} settings open`);
        global.get_window_actors().forEach(a => a.meta_window.delete(global.get_current_time()));
        await wait(1500);
    }
    note(`paints in 4 s at rest: ${await paints(4000)}`);
}
