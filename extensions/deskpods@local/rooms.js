// The desktop's side of Venom's pods (fences.js is the program's): it puts their windows where they belong, moves the one the mouse
// holds, and has parasite draw the goo (venom/desk.js there). In logical pixels from the upper left corner of the desktop.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import St from 'gi://St';

export class Rooms {
    /** `page`: {output: what the program says, area(), send(what)}; `pane`: parasite's goo. */
    constructor(page, pane) {
        Object.assign(this, {page, pane, _pods: new Map(), _held: null, _follow: 0});
        this._stop = new Gio.Cancellable();
        this._read(new Gio.DataInputStream({base_stream: page.output})).catch(e => {
            if (!this._stop.is_cancelled())
                console.warn(`deskpods: ${e.message}`);
        });
    }

    async _read(input) {
        for (;;) {
            const line = await new Promise((resolve, reject) => input.read_line_async(GLib.PRIORITY_DEFAULT, this._stop, (_, result) => {
                try {
                    resolve(input.read_line_finish_utf8(result)[0]);
                } catch (e) {
                    reject(e);
                }
            }));
            if (line === null || this._stop.is_cancelled())
                return;
            if (line.startsWith('{'))
                this._hear(JSON.parse(line));
        }
    }

    get _scale() {
        return St.ThemeContext.get_for_stage(global.stage).scale_factor;
    }

    _hear({do: what, id, ...more}) {
        const pod = this._pods.get(id);
        switch (what) {
        case 'open':
            this._pods.set(id, {...pod, box: more.box});
            this._put(id);
            this.pane.open(id, more);
            break;
        case 'place':
            if (pod) {
                pod.box = more.box;
                this._put(id);
                this.pane.place(id, more.box);
            }
            break;
        case 'shut':
            this.pane.shut(id, more.to, () => {
                this._pods.delete(id);
                this.page.send({gone: id});
            });
            break;
        case 'grab':
            this._grab(id, more.by);
            break;
        case 'carry':
            this.pane.carry(more);
            break;
        case 'pull':
            this.pane.pull(id, more);
            break;
        case 'let':
            this._let(more.away);
            break;
        }
    }

    _put(id) {
        const {window, box} = this._pods.get(id) ?? {}, area = this.page.area(), s = this._scale;
        if (window && area && this._held?.id !== id)
            window.move_frame(true, area.x + box[0] * s, area.y + box[1] * s);
    }

    /** A window of the program is there; whether it is one of these. */
    mapped(actor) {
        const window = actor.meta_window, name = window.get_title() ?? '';
        if (name === 'Desk Pods floor') {
            const area = this.page.area();
            window.move_frame(true, area.x, area.y);
            window.lower();
            return true;
        }
        const id = name.match(/^Desk Pod (.+)$/)?.[1], pod = this._pods.get(id);
        if (!pod)
            return false;
        // GNOME takes it for an app's window at first, and is about to have it grow
        const grows = actor.connect('notify::opacity', () => {
            if (!actor.get_transition('opacity'))
                return;
            actor.disconnect(grows);
            actor.remove_all_transitions();
        });
        pod.window = window;
        actor.connect('destroy', () => {
            if (pod.window === window)
                pod.window = null;
        });
        this._put(id);
        this.pane.mapped(id, actor);
        return true;
    }

    /** The desktop has another place or size. */
    again() {
        for (const id of this._pods.keys())
            this._put(id);
    }

    // by: where in the window the mouse took hold of it
    _grab(id, by) {
        const window = this._pods.get(id)?.window;
        this._drop();
        if (!window)
            return;
        this._held = {id, window, by};
        window.raise();
        this._follow = global.stage.connect('before-paint', () => this._move());
        this._move();
        this.pane.tug(id);
    }

    _at() {
        const [x, y] = global.get_pointer(), area = this.page.area(), s = this._scale, {by} = this._held;
        return [(x - area.x) / s - by[0], (y - area.y) / s - by[1]].map(Math.round);
    }

    _move() {
        const {window} = this._held, area = this.page.area(), s = this._scale, [x, y] = this._at(), {x: wasX, y: wasY} = window.get_frame_rect();
        const [toX, toY] = [area.x + x * s, area.y + Math.max(0, y) * s];
        if (toX !== wasX || toY !== wasY)
            window.move_frame(true, toX, toY);
    }

    _drop() {
        if (this._follow)
            global.stage.disconnect(this._follow);
        this._follow = 0;
        const held = this._held;
        this._held = null;
        return held;
    }

    _let(away) {
        if (this._held) {
            const [x, y] = this._at(), {id} = this._drop();
            this.page.send({at: [id, x, Math.max(0, y)]});
        }
        this.pane.let(away);
    }

    stop() {
        this._stop.cancel();
        this._drop();
        this.pane.stop();
    }
}

/** Below everything but the wallpaper, on every workspace, in no list of windows. */
export function toDesktop(client, window) {
    if (Meta.WaylandClient.new_subprocess) {
        window.set_type(Meta.WindowType.DESKTOP);
        window.hide_from_window_list();
    } else {
        client.make_desktop(window);
        client.hide_from_window_list(window);
    }
}
