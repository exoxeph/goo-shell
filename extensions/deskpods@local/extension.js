import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import St from 'gi://St';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {connect, look, switchTo} from './icons.js';
import {Rooms, toDesktop} from './rooms.js';
import {isLight, toned} from './tone.js';
import {Wears} from './wears.js';

const leaving = new Set();      // helpers GNOME has yet to see go

export default toned(class DeskPods extends Extension {
    enable() {
        if (this._on)           // GNOME can tell it twice to start, or to stop, when its rounds of restarts overlap
            return;
        this._on = true;
        this.failures = 0;
        this.signals = [];
        const on = (obj, name, fn) => this.signals.push([obj,
            obj === global.window_manager ? obj.connect_after(name, fn) : obj.connect(name, fn)]);
        on(global.window_manager, 'map', (_, actor) => {
            const w = actor.meta_window;
            if (!this.client?.owns_window(w) || !w.get_title()?.startsWith('Desk Pod')) return;
            const strip = w.get_title() === 'Desk Pods';
            if (strip && this.actor) return;
            toDesktop(this.client, w);
            if (!strip) {
                this.rooms?.mapped(actor);
                return;
            }
            this.actor = actor;
            // another look is another width
            const sized = w.connect('size-changed', () => this.lie());
            actor.connect('destroy', () => {        // before GNOME says that the program is gone
                w.disconnect(sized);
                if (this.actor === actor)
                    this.actor = null;
            });
            this.place();
        });
        on(Main.layoutManager, 'monitors-changed', () => this.place());
        on(global.display, 'workareas-changed', () => this.place());
        on(global.workspace_manager, 'active-workspace-changed', () => this.place());
        // Observe clicks without grabbing the pointer or covering other desktops.
        const stage = global.stage;
        this.signals.push([stage, stage.connect('captured-event', (_, event) => {
            // A drag can open a pod without transferring keyboard focus.
            if (this.actor && event.type() === Clutter.EventType.KEY_PRESS &&
                event.get_key_symbol() === Clutter.KEY_Escape &&
                global.display.focus_window !== this.actor.meta_window)
                this.send('close');
            if (this.actor && event.type() === Clutter.EventType.BUTTON_PRESS) {
                const target = stage.get_event_actor(event);
                const own = target?.meta_window && this.client.owns_window(target.meta_window) ? target.meta_window :
                    target && this.actor.contains(target) ? this.actor.meta_window : null;
                if (own)
                    own.focus(event.get_time());
                else
                    this.send('close');
            }
            return Clutter.EVENT_PROPAGATE;
        })]);
        // the program starts once the look is known, or it would change right after showing up
        this.wears = new Wears(now => {
            this.look = now;
            if (this.proc)
                this.dress();
            else if (!this.timer)
                this.start();
        });
    }

    area() {
        const i = Main.layoutManager.primaryIndex;
        return i >= 0 ? Main.layoutManager.getWorkAreaForMonitor(i) : null;
    }

    // The helper sizes itself in its own pixels; at scale 2 the Shell may count twice as many.
    size(area) {
        const s = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        return `${Math.floor(area.width / s)}x${Math.floor(area.height / s)}`;
    }

    place() {
        const a = this.area();
        if (!a || !this.actor) return;
        this.lie();
        this.send(this.size(a));
        // where the glass begins is another place now
        if (this.look?.glass)
            this.dress();
        this.rooms?.again();
    }

    // Original is drawn for the left edge
    get right() { return this.look.side === 'right' && this.look.skin !== 'original'; }

    // at its edge of the desktop; whether that is another place
    lie() {
        const a = this.area(), window = this.actor?.meta_window;
        if (!a || !window) return false;
        const {x, y, width} = window.get_frame_rect();
        const to = this.right ? a.x + a.width - width : a.x;
        if (x === to && y === a.y) return false;
        window.move_frame(true, to, a.y);
        return true;
    }

    /** The look, as the program wants it. */
    get worn() {
        const {glass, ...dress} = this.look, monitor = Main.layoutManager.primaryMonitor, a = this.area();
        const s = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        return JSON.stringify({dress: {...dress, glass: glass && a ? {file: glass, size: [monitor.width / s, monitor.height / s], at: [(a.x - monitor.x) / s, (a.y - monitor.y) / s]} : null}});
    }

    dress() {
        const {worn, actor} = this;
        if (worn === this.said) return;
        this.said = worn;
        this.send(worn);
        // at the other edge the old picture would show for a moment
        if (this.lie() && actor) {
            actor.opacity = 0;
            actor.ease({opacity: 255, delay: 150, duration: 160, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        }
    }

    send(line) {
        // Only short, occasional messages. Serialize async writes to the pipe.
        const proc = this.proc;
        if (!proc) return;
        this.pending = this.pending.then(() => new Promise(resolve => {
            if (this.proc !== proc) return resolve();
            proc.get_stdin_pipe().write_bytes_async(new GLib.Bytes(new TextEncoder().encode(line + '\n')),
                0, null, (pipe, result) => {
                    try { pipe.write_bytes_finish(result); } catch { /* child exited */ }
                    resolve();
                });
        }));
    }

    start() {
        const started = GLib.get_monotonic_time();
        // parasite's goo for pods that open, in Venom; without it they open in the strip
        const pane = Main.extensionManager.lookup('parasite@local')?.stateObj?.pods?.({
            area: () => this.area(),
            strip: () => this.actor,
            right: () => this.right,
            lost: () => this.again(),
        }) ?? null;
        const launcher = new Gio.SubprocessLauncher({flags: Gio.SubprocessFlags.STDIN_PIPE | (pane ? Gio.SubprocessFlags.STDOUT_PIPE : 0)});
        launcher.setenv('GDK_BACKEND', 'wayland', true);
        const area = this.area();
        const args = ['gjs', '-m', this.path + '/helper.js', area ? this.size(area) : '1280x720',
            isLight() ? 'light' : 'dark', pane ? 'venom' : 'lite', this.said = this.worn];
        this.pending = Promise.resolve();
        try {
            if (Meta.WaylandClient.new_subprocess) {
                this.client = Meta.WaylandClient.new_subprocess(global.context, launcher, args);
                this.proc = this.client.get_subprocess();
            } else {
                this.client = Meta.WaylandClient.new(global.context, launcher);
                this.proc = this.client.spawnv(global.display, args);
            }
            // Our copy of the helper's connection. Left open, the window outlives the helper until the garbage
            // collector closes it, where GNOME cannot clean up: a dead picture of the pods stays on the desktop.
            launcher.close();
            if (pane)
                this.rooms = new Rooms({output: this.proc.get_stdout_pipe(), area: () => this.area(), send: what => this.send(JSON.stringify(what))}, pane);
            // Held until GNOME has seen the helper go. Let go sooner, as when every add-on starts again at once, the
            // garbage collector would close its window, with the same dead picture.
            const {client} = this;
            leaving.add(client);
            this.proc.wait_async(null, (proc, result) => {
                proc.wait_finish(result);
                GLib.idle_add(GLib.PRIORITY_LOW, () => {
                    leaving.delete(client);
                    return GLib.SOURCE_REMOVE;
                });
                if (proc === this.proc) this.retry(started);
            });
        } catch (e) {
            console.error(e);
            pane?.stop();
            this.retry(started);
        }
    }

    retry(started) {
        this.leave();
        if (GLib.get_monotonic_time() - started >= 10e6) this.failures = 0;
        else this.failures++;
        if (this.failures >= 3) {
            console.error('Desk Pods stopped after three quick failures');
            this.giveUp().catch(e => console.error(e));
            return;
        }
        this.timer = GLib.timeout_add(0, 500 * 2 ** Math.max(0, this.failures - 1), () => {
            this.timer = 0;
            this.start();
            return GLib.SOURCE_REMOVE;
        });
    }

    // the program is gone, or about to be
    leave() {
        this.rooms?.stop();
        this.rooms = this.actor = this.client = this.proc = null;
    }

    /** For parasite: Venom's goo for the pods is there now, or no longer. They start afresh in the other style. */
    again() {
        if (!this._on || !this.proc || this.timer) return;
        const {proc} = this;
        this.leave();
        proc.force_exit();
        this.timer = GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
            this.timer = 0;
            this.start();
            return GLib.SOURCE_REMOVE;
        });
    }

    // Pods that cannot start must not leave an empty desktop, or claim to be on.
    async giveUp() {
        const gnome = connect(Gio, GLib);
        const now = look(await gnome.list(), gnome.off());
        if (!now.icons || !now.podsOn) return;
        await switchTo('icons', gnome);
        Main.notify('Desk Pods could not start',
            'Your desktop icons are on instead. Goo Shell settings can switch to pods again.');
    }

    disable() {
        if (!this._on)
            return;
        this._on = false;
        for (const [obj, id] of this.signals) obj.disconnect(id);
        this.signals = [];
        if (this.timer) GLib.Source.remove(this.timer);
        this.timer = 0;
        this.wears.destroy();
        const {proc} = this;
        this.leave();
        proc?.force_exit();
    }
});
