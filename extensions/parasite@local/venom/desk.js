// Venom's desktop pods: opening one, the goo runs out from where it was clicked or let go and dries into the pod, and runs back
// when it goes; thin threads hold what is pulled off the edge or out of a pod. The pods themselves are windows of deskpods, which
// asks for this and tells what happens (rooms.js there). pods.js has the numbers, pods-look.js the pictures.
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {ink} from '../tone.js';
import {Look} from './look.js';
import {Bare, Flow, MOST, ROUND, Threads} from './pods-look.js';
import {OUT, Run, Ties, holdOn} from './pods.js';
import {PACE, Wet} from './sheet.js';
import {clamp, ease, held, mix, pad} from './strand.js';
import {FULL} from './web.js';

const AROUND = 30;              // logical pixels around the goo
const AREA = [620, 480];        // what the threads are drawn on
const [REACH, EDGE] = [230, 210];       // how near a file, or the strip, has to be to reach for it
const DRY = Array(8).fill(0);
const ALL = [9999, 9999, 0];    // dry goo is not there at all, wherever
const LOBE = [72, 68];          // a pod in the hand

const VERTICAL = 'orientation' in St.BoxLayout.prototype ? {orientation: Clutter.Orientation.VERTICAL} : {vertical: true};

const inside = ([x, y], [bx, by, w, h]) => [clamp(x, bx, bx + w), clamp(y, by, by + h)];

/** One pod's goo, there only while it runs. */
class Goo {
    constructor(pane, id, box, from) {
        Object.assign(this, {pane, id, part: pane.part, box, growth: {shown: true, canvas: null}, actor: null, done: null});
        this.run = new Run(box, inside(from, box));
        this.layer = new St.Widget({reactive: false, name: 'gooVenomPod'});
        this.view = new St.Widget({reactive: false, clip_to_allocation: true});
        this.view.add_effect(this.bare = new Bare());
        this.layer.add_child(this.view);
        this.growth.canvas = this.layer;
        pane.lay(this.layer);
        this._sheet();
    }

    // as large as the pod, which may still get its size
    _sheet() {
        const [, , w, h] = this.box, {part, layer} = this;
        this.sheet?.frame.destroy();
        this.sheet = part._sharp(Flow, w + 2 * AROUND, h + 2 * AROUND, 1);
        layer.add_child(this.sheet.frame);
        this.moved = true;
    }

    fit(box) {
        const [, , w, h] = this.box;
        this.box = box;
        this.run.lay(box, inside(this.run.from, box));
        if (box[2] !== w || box[3] !== h)
            this._sheet();
        this.moved = true;
        this.part._wake();
    }

    /** The pod's own window, out of sight as long as the goo is at it. */
    wear(actor) {
        this.shed();
        this.actor = actor;
        actor.opacity = 0;
        this.view.destroy_all_children();
        this.view.add_child(new Clutter.Clone({source: actor}));
        actor.connectObject('destroy', () => {
            this.actor = null;
            this.view.destroy_all_children();
        }, this.layer);
        this.pane.lay(this.layer, actor);
    }

    shed() {
        if (!this.actor)
            return;
        this.actor.disconnectObject(this.layer);
        this.actor.opacity = 255;
        this.actor = null;
    }

    step(dt) {
        const moving = this.run.step(dt);
        this.place();
        // its window is not there yet when the computer is busy: then the goo waits for it
        if (moving || this.part._frozen !== null || this.run.up && !this.actor && (this.waits = (this.waits ?? 0) + dt) < 2)
            return true;
        this.pane.end(this);
        return false;
    }

    place() {
        const {pane, part, run, view, box: [x, y, w, h], sheet: {frame, canvas, effects: [look, flow], size}} = this, s = part._scale, area = pane.page.area(), z = size.place[2];
        if (!area)
            return;
        pane.lay(this.layer, this.actor ?? undefined);       // a window may have been raised
        if (this.actor?.opacity)
            this.actor.opacity = 0;         // GNOME shows it once it is there
        const [left, top] = [area.x + x * s, area.y + y * s], [fx, fy] = run.from, calm = ease(1.05, OUT, run.front);
        const shape = {pane: [w, h, ROUND, run.seed], run: [run.front, fx - x - w / 2, fy - y, run.far]};
        view.set_position(left, top);
        view.set_size(w * s, h * s);
        this.bare.setUniforms({frame: view.get_size(), place: [w / 2 * s, 0, s, s * part._dots], ...shape});
        view.queue_redraw();
        frame.set_position(left - AROUND * s, top - AROUND * s);
        const place = [(w / 2 + AROUND) * z, AROUND * z, z, size.place[3]];
        flow.setUniforms({frame: size.frame, place, ...shape});
        look.setUniforms({frame: size.frame, place, ...part._light(), time: [1.2 + (FULL - 1.2) * calm, run.seed, 0, 0], room: [w / 2, h, ROUND],
            screen: [x + w / 2, y, area.width / s, area.height / s]});
        canvas.queue_redraw();
    }

    destroy() {
        this.shed();
        this.layer.destroy();
    }
}

/** What the mouse has hold of, and the threads that hold on to it. `from`: where they are rooted, or a box they stay inside. */
class Hand {
    constructor(pane, kind, more) {
        Object.assign(this, {pane, kind, part: pane.part, growth: {shown: true, canvas: null}, let: null, ...more});
        this.layer = new St.Widget({reactive: false, name: 'gooVenomHand'});
        this.growth.canvas = this.layer;
        this.sheet = this.part._sharp(Threads, ...AREA, 1);
        this.layer.add_child(this.sheet.frame);
        this.seed = 1 + Math.random() * 59;
        if (kind === 'carry') {
            this.ties = new Ties(5, [120, 210]);
            this.lobe = this._lobe();
            Main.layoutManager.uiGroup.insert_child_above(this.lobe, global.window_group);
        } else if (kind === 'pull') {
            this.ties = new Ties(6, [900, 999], [1.1, 2.6]);
            this.slot = pane.pointer();
        }
        this._stack();
    }

    // out of the edge they come from behind the strip, not across the names on it
    _stack() {
        const {pane, layer, kind, id} = this, strip = pane.page.strip(), group = global.window_group;
        if (kind === 'pull' || strip?.get_parent() !== group) {
            pane.lay(layer, pane.actors.get(id));
            return;
        }
        if (layer.get_parent() !== group)
            group.add_child(layer);
        if (layer.get_next_sibling() !== strip)
            group.set_child_below_sibling(layer, strip);
    }

    _lobe() {
        const {name, count} = this, box = new St.BoxLayout({name: 'gooVenomHand', reactive: false, ...VERTICAL, width: LOBE[0] * this.part._scale, height: LOBE[1] * this.part._scale,
            style: ink('background-color: #000; border-radius: 30px; padding: 14px 6px 0 6px;')});
        for (const [text, style] of [[count, 'color: #fff; font-weight: bold; font-size: 17px;'], [name, 'color: #b4b4b9; font-size: 9px;']])
            box.add_child(new St.Label({text, style: ink(style), x_align: Clutter.ActorAlign.CENTER}));
        box.set_pivot_point(0.5, 0.5);
        return box;
    }

    /** Let go of; `away`: it goes back to where it was. */
    drop() {
        this.let ??= 0;
        this.ties?.tear();
        this.part._wake();
    }

    step(dt) {
        const at = this.let === null ? this.pane.pointer() : this.at;
        this.at = at;
        if (this.let !== null)
            this.let += dt;
        this._stack();          // a window may have been raised
        const lines = this[`_${this.kind}`](at, dt).slice(0, MOST);
        this._draw(lines, at);
        if (this.let === null || this.part._frozen !== null || this.let < 0.4)
            return true;
        this.pane.end(this);
        return false;
    }

    _carry(at, dt) {
        const s = this.part._scale, area = this.pane.page.area(), gone = this.let === null ? 0 : ease(0, 0.18, this.let);
        this.lobe.set_position(area.x + (at[0] - LOBE[0] / 2) * s, area.y + (at[1] - LOBE[1] / 2) * s);
        this.lobe.set_scale(1 - gone, 1 - gone);
        this.lobe.visible = gone < 1;
        this.ties.step(dt, this.from, [at[0] - LOBE[0] / 2 + 6, at[1]], 40);
        this.room = [0, -100, 9999, 9999];
        return this.ties.lines();
    }

    // out of a pod, and towards a file that lies there
    _pull(at, dt) {
        const lines = [], box = this.pane.boxes.get(this.id);
        this.spots = null;
        this.room = [0, -100, 9999, 9999];
        const near = this.let === null && [...this.pane.loose].filter(id => id !== this.id).map(id => this.pane.boxes.get(id)).filter(Boolean)
            .map(([x, y, w]) => [x + w / 2, y + 28]).map(to => [to, Math.hypot(to[0] - at[0], to[1] - at[1])]).sort((a, b) => a[1] - b[1])[0];
        if (near && near[1] < REACH && near[1] > 8) {
            const [[x, y], far] = near, u = clamp((REACH - far) / 90);
            for (const [d, thick] of [[-7, 1.3], [3, 1.9]])
                lines.push(held([x, y + d], [mix(x, at[0], u), mix(y, at[1], u) + d], thick * clamp(far / 130, 0.5, 1), 90, d * 0.7, 1.6));
        }
        if (box && !this.pane.loose.has(this.id)) {
            const {from, end, out} = holdOn(this.slot, at, box);
            if (out) {
                this.exit ??= end;
                this.ties.tear();
            }
            this.ties.step(dt, from, this.exit ?? end, 60, 60);
            if (!this.ties.gone && !lines.length)
                this.room = [box[0] + 4, box[1] + 4, box[2] - 8, box[3] - 8];
            lines.push(...this.ties.lines());
            this.gone = this.exit ? (this.gone ?? 0) + dt : 0;
            if (!this.ties.gone && lines.length)
                this.spots = [...from, 50, 0.8 * (1 - ease(0, 0.28, this.gone)), ...(this.exit ?? end), 40, 0.8 * (1 - ease(0, 0.28, this.gone))];
        }
        return lines;
    }

    // a pod that is held near the strip is reached for
    _tug() {
        const box = this.pane.live(this.id);
        this.room = [0, -100, 9999, 9999];
        if (!box || this.let !== null)
            return [];
        const [x, y] = box, u = clamp((EDGE - x) / 90), foot = clamp(y + 20, 30, 9999);
        this.at = [x, y + 20];
        return u < 0.02 || x < 8 ? [] : [[-12, 1.6], [0, 2.8], [13, 1.4]].map(([d, thick]) =>
            held([3, foot + d], [mix(3, x + 2, u), mix(foot + d, y + 20 + d * 0.7, u)], thick, 90, d * 0.5, 2));
    }

    _draw(lines, at) {
        const {part, sheet: {frame, canvas, effects: [look, threads], size}} = this, s = part._scale, area = this.pane.page.area(), z = size.place[2];
        frame.visible = lines.length > 0;
        if (!lines.length || !area)
            return;
        const xs = lines.flatMap(([[a, , b]]) => [a, b]), ys = lines.flatMap(([[, a, , b]]) => [a, b]);
        const [x, y] = [(Math.min(...xs) + Math.max(...xs) - AREA[0]) / 2, (Math.min(...ys) + Math.max(...ys) - AREA[1]) / 2].map(Math.round);
        frame.set_position(area.x + x * s, area.y + y * s);
        const place = [-x * z, -y * z, z, size.place[3]];
        threads.setUniforms({frame: size.frame, place, count: lines.length, seed: this.seed, room: this.room, spots: this.spots ?? DRY, ends: pad(lines.map(each => each[0]), MOST, 4), ways: pad(lines.map(each => each[1]), MOST, 4)});
        look.setUniforms({frame: size.frame, place, ...part._light(), time: [FULL, this.seed, 0, 0], room: this.spots ? ALL : [0, 0, 0], screen: [0, 0, area.width / s, area.height / s]});
        canvas.queue_redraw();
        this.at = at;
    }

    destroy() {
        this.lobe?.destroy();
        this.layer.destroy();
    }
}

/** `page` is deskpods' side: {area(): the desktop in pixels of the stage, strip(): the window at the edge, lost(): it has to do
 *  without}. Everything it says is in logical pixels from the area's corner. */
class Pane {
    constructor(part, page) {
        Object.assign(this, {part, page, boxes: new Map(), loose: new Set(), actors: new Map()});
    }

    pointer() {
        const [x, y] = global.get_pointer(), area = this.page.area(), s = this.part._scale;
        return [(x - area.x) / s, (y - area.y) / s];
    }

    /** Where a pod is right now, the mouse having hold of it. */
    live(id) {
        const frame = this.actors.get(id)?.meta_window?.get_frame_rect(), area = this.page.area(), s = this.part._scale;
        return frame && area && [(frame.x - area.x) / s, (frame.y - area.y) / s, frame.width / s, frame.height / s];
    }

    // right over its window, or over the strip while it has none
    lay(layer, actor = this.page.strip()) {
        const group = global.window_group;
        if (layer.get_parent() !== group)
            group.add_child(layer);
        if (actor?.get_parent() === group && actor.get_next_sibling() !== layer)
            group.set_child_above_sibling(layer, actor);
    }

    _goo(id) {
        return [...this.part._states].find(each => each.pane === this && each.id === id && each.run);
    }

    open(id, {box, from, loose}) {
        this.boxes.set(id, box);
        this.loose[loose ? 'add' : 'delete'](id);
        const goo = this._goo(id);
        if (goo) {
            goo.done = null;
            goo.run.open();
            goo.fit(box);
        } else if (from && this.part._able) {
            this.part._guard(() => {
                const made = new Goo(this, id, box, from), actor = this.actors.get(id);
                this.part._states.add(made);
                if (actor)
                    made.wear(actor);
                made.place();
            });
        }
        this.part._wake();
    }

    place(id, box) {
        this.boxes.set(id, box);
        this._goo(id)?.fit(box);
    }

    mapped(id, actor) {
        this.actors.set(id, actor);
        actor.connectObject('destroy', () => this.actors.delete(id), this);
        this.part._guard(() => this._goo(id)?.wear(actor));
    }

    /** `done()` once it is gone. */
    shut(id, to, done) {
        const actor = this.actors.get(id), box = this._goo(id)?.box ?? this.live(id);        // where it was let go
        const over = () => {
            this.boxes.delete(id);
            this.loose.delete(id);
            done();
        };
        if (!to || !box || !actor || !this.part._able || this.loose.has(id)) {
            this._goo(id)?.destroy();
            this.part._states.delete(this._goo(id));
            over();
            return;
        }
        this.part._guard(() => {
            let goo = this._goo(id);
            if (!goo) {
                goo = new Goo(this, id, box, to);
                goo.run.t = 1;
                goo.wear(actor);
                this.part._states.add(goo);
            }
            goo.run.shut();
            goo.done = over;
            goo.place();
        });
        this.part._wake();
    }

    _take(kind, more) {
        this.let();
        if (!this.part._able)
            return;
        this.part._guard(() => this.part._states.add(new Hand(this, kind, more)));
        this.part._wake();
    }

    carry(more) {
        this._take('carry', more);
    }

    pull(id) {
        this._take('pull', {id});
    }

    tug(id) {
        this._take('tug', {id});
    }

    let() {
        for (const each of this.part._states) {
            if (each.pane === this && each.kind)
                each.drop();
        }
    }

    end(item) {
        this.part._states.delete(item);
        const {done, run, actor} = item;
        // on its way out, the window stays out of sight until the program has taken it away
        if (run && !run.up && actor) {
            actor.disconnectObject(item.layer);
            item.actor = null;
        }
        item.destroy();
        done?.();
    }

    stop() {
        for (const each of [...this.part._states ?? []].filter(item => item.pane === this)) {
            this.part._states.delete(each);
            each.destroy();
        }
        for (const actor of this.actors.values())
            actor.disconnectObject(this);
        this.actors.clear();
        this.part._panes?.delete(this);
    }
}

export class Pods extends Wet {
    _kinds = [Look, Flow, Bare, Threads];

    enable() {
        super.enable();
        this._states = new Set();
        this._panes = new Set();
        // they are there already, drawn the other way: they start afresh
        Main.extensionManager.lookup('deskpods@local')?.stateObj?.again?.();
    }

    disable() {
        super.disable();
        const panes = [...this._panes ?? []];
        for (const pane of panes) {
            pane.stop();
            pane.page.lost();
        }
        this._states = this._panes = null;
    }

    pane(page) {
        const pane = this._answers(new Pane(this, page), ['open', 'place', 'mapped', 'shut', 'carry', 'pull', 'tug', 'let']);
        this._panes.add(pane);
        return pane;
    }

    _step(item, dt) {
        return item.step(dt / PACE);
    }

    // tests only: hold the goo `t` seconds after it turned to where it is going
    freeze(t) {
        this._frozen = t;
        this._clock?.stop();
        for (const item of this._states) {
            if (!item.run)
                continue;
            item.run.t = t;
            this._guard(() => item.place());
        }
    }
}
