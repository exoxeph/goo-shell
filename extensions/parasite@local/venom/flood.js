// Venom's dashboard: the island shoots a web over the whole screen, goo fans out along it, and what it leaves when it has dried
// are the board's columns and the notes. The dashboard (deskwidgets) asks for it, tells where its things are, and still does all of
// its work itself; without this it opens as before. fan.js has the numbers, fan-look.js the pictures. At rest nothing is drawn.
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {geometry} from '../island.js';
import {Show, Torn, Web} from './fan-look.js';
import {Fan, SOLID, Tear, uniforms} from './fan.js';
import {Look} from './look.js';
import {Paned, within} from './sheet.js';
import {ease} from './strand.js';
import {BAND, FULL} from './web.js';

const ROUND = 28;
const EDGE = 124;           // from the bottom of the screen to that of the panels, where the lines stick
const FINER = 2;            // logical pixels to one of the height picture: the web has thin lines
const PLAIN = 3;            // and where a whole page is swapped without them

/** One monitor's. `page` is the dashboard's side of it: {actor, wall, content, monitor, colour: [r, g, b], shape(): {strips, bodies,
 * nav} it leaves, key(): what is in the notes' place, show(wall, coach): their opacities, lost(): it has to do without}. */
class Pool {
    constructor(part, page) {
        const {monitor, actor, content} = page, s = part._scale;
        Object.assign(this, {part, page, scale: s, size: [monitor.width / s, monitor.height / s], growth: {shown: true}, cuts: new Map(), panels: new Map(), opening: false, stirred: true});
        this.shape = {strips: [], bodies: [], nav: null};
        this.back = new St.Widget({name: 'gooVenomPanels', width: monitor.width, height: monitor.height, reactive: false});
        actor.insert_child_below(this.back, content);
        // once everything has its place, and before it is drawn
        this.painting = global.stage.connect('before-paint', () => part._guard(() => this.look()));
        this.stirring = actor.connect('queue-relayout', () => (this.stirred = true));
    }

    // where the web of the whole page is shot from, and how far it goes
    _whole() {
        const {monitor, content} = this.page, s = this.scale, [w, h] = this.size;
        const island = monitor === Main.layoutManager.primaryMonitor || monitor.index === Main.layoutManager.primaryIndex
            ? Main.layoutManager.uiGroup.get_children().find(each => each.name === 'isleIsland' && each.visible) : null;
        const now = island && geometry(island), top = content.y / s;
        return {origin: [w / 2, 0], half: w / 2 - 28, height: h - EDGE, neck: top + 60, pill: now ? now.width / s : 180, bar: now ? now.height / s : 8};
    }

    _fan(reach, plain = false) {
        return new Fan({width: reach.half * 2, height: reach.height, pill: reach.pill, bar: reach.bar, plain});
    }

    open() {
        const {page, part} = this, first = !this.fan;
        this.done = null;
        this._drop('photo');
        this.opening = true;
        if (first) {
            this.reach = this._whole();
            this.fan = this._fan(this.reach);
        }
        this.fan.open();
        if (!first) {
            this._move();
            return;
        }
        // the first layout and all of its text are drawn before the clock starts, not on it
        this.first = global.stage.connect('after-paint', () => {
            this.begun();
            this._move();
        });
        this.place();
        page.actor.queue_redraw();
        part._guard(() => this.look());
    }

    begun() {
        if (this.first)
            global.stage.disconnect(this.first);
        this.first = 0;
    }

    close(done) {
        this.begun();
        this._drop('pending');
        this._swapped();
        this._tidy('tear');
        this.done = done;
        this.opening = false;
        this.fan.close();
        this._move();
    }

    _move() {
        this.growth.shown = true;
        this.part._wake();
    }

    // where everything is now, if it moved
    look() {
        const {page, pending, fan} = this;
        if (!this.opening)
            return;
        if (pending) {
            this.pending = null;
            if (page.key() === pending.key)
                pending.photo.destroy();
            else
                this._swap(pending);
        }
        // measuring all of the page is a good part of a frame: while the web moves, only once something was laid out anew
        if (!this.stirred && !fan.rests)
            return;
        const shape = page.shape(), text = JSON.stringify(shape);
        this.stirred = !shape;          // nothing has its place yet: ask again
        if (shape && text !== this.text) {
            this.text = text;
            this.shape = shape;
            this._lay(!fan.rests || !!this.swap);
        }
    }

    // The boxes that hang there: plain ones, as sharp as the screen. They follow what is in them.
    _lay(now) {
        const {strips, bodies} = this.shape, s = this.scale, seen = new Set(), [r, g, b] = this.page.colour.map(v => Math.round(v * 255));
        this.solid = strips.slice();
        // only as large as what is in it: while it is cut, all of it is drawn
        const all = [...strips, ...bodies.map(({side, x0, x1, foot}) => [x0, strips[side ? 1 : 0][1], x1 - x0, foot - strips[side ? 1 : 0][1]])];
        const [left, top] = [0, 1].map(i => Math.floor(Math.min(...all.map(each => each[i]), this.size[i]) * s));
        const [right, bottom] = [0, 1].map(i => Math.ceil(Math.max(...all.map(each => each[i] + each[i + 2]), 0) * s));
        this.back.set_position(left, top);
        this.back.set_size(Math.max(1, right - left), Math.max(1, bottom - top));
        const put = (id, [x, y, w, h]) => {
            seen.add(id);
            const fresh = !this.panels.has(id), panel = this.panels.get(id) ?? new St.Widget({reactive: false, style: `background-color: rgb(${r},${g},${b}); border-radius: ${ROUND}px;`});
            if (fresh) {
                this.panels.set(id, panel);
                this.back.add_child(panel);
            }
            panel.remove_all_transitions();
            panel.set_position(Math.round(x * s) - this.back.x, Math.round(y * s) - this.back.y);
            panel.width = Math.round((x + w) * s) - Math.round(x * s);
            if (now || fresh)
                panel.height = Math.round(h * s);
            else
                panel.ease({height: Math.round(h * s), duration: 220, mode: Clutter.AnimationMode.EASE_OUT_CUBIC});
        };
        strips.forEach((strip, i) => put(`strip${i}`, strip));
        for (const {id, side, x0, x1, foot} of bodies) {
            const y = strips[side ? 1 : 0][1], box = [x0, y, x1 - x0, foot - y];
            this.solid.push(box);
            put(id, box);
        }
        for (const [id, panel] of this.panels) {
            if (!seen.has(id)) {
                panel.destroy();
                this.panels.delete(id);
            }
        }
        this.solid = this.solid.slice(0, SOLID - 1);
    }

    // a picture of what is at `box` now, over it
    _keep([x, y, width, height]) {
        const {monitor, actor, content} = this.page, s = this.scale;
        const photo = this.part._photo({x: Math.round(monitor.x + x * s), y: Math.round(monitor.y + y * s), width: Math.round(width * s), height: Math.round(height * s)},
            Math.ceil(actor.get_resource_scale() || 1));
        photo.set_position(Math.round(x * s), Math.round(y * s));
        actor.insert_child_above(photo, content);
        return photo;
    }

    /** What is at `box` may be about to make way for something else (`all`: and with it the whole page). */
    pane(box, all = false) {
        if (this.pending || !this.opening || !this.fan.rests)
            return;
        this._swapped();
        this.pending = {key: this.page.key(), box, all, photo: this._keep(box)};
        this.page.actor.queue_redraw();
    }

    // goo without a web over what changed, which takes the picture of the old along and leaves the new
    _swap({photo, box: [x, y, w, h], all}) {
        const reach = all ? this.reach : {origin: [x + w / 2, y], half: w / 2, height: h, neck: 0, pill: w * 0.5, bar: 10};
        this.photo = photo;
        this.swap = {reach, fan: this._fan(reach, true), panels: [[x, y, w, h]], room: all ? undefined : [x - 12, y - 12, w + 24, h + 24].map(Math.round)};
        this.swap.fan.open();
        this._move();
    }

    _swapped() {
        if (!this.swap)
            return;
        this.swap = null;
        this._drop('photo');
    }

    /** The dashboard is about to close, and to put away what is at `box`. */
    keep(box) {
        if (this.opening && this.fan.rests && !this.photo)
            this.photo = this._keep(box);
    }

    _drop(name) {
        const photo = name === 'pending' ? this.pending?.photo : this[name];
        this[name] = null;
        if (photo) {
            this.cuts.delete(photo);
            photo.destroy();
        }
    }

    /** Where the card in the hand is: {home, now, slot} (Tear), or null when it is let go. */
    carry(where) {
        if (where)
            this.tear ??= new Tear();
        this.tear?.set(where);
        this._move();
    }

    step(dt) {
        const {fan, swap} = this;
        let moving = fan.step(dt);
        if (!this.opening && fan.front === 0) {
            const {done} = this;
            this.stop();
            done?.();
            return false;
        }
        if (swap) {
            if (swap.fan.step(dt))
                moving = true;
            else
                this._swapped();
        }
        if (this.tear) {
            const more = this.tear.step(dt);
            if (this.tear.let)
                this._tidy('tear');
            else
                moving = more || moving;
        }
        this.place(moving);
        // nothing is left on the screen that has to be drawn
        if (!moving && this.part._frozen === null) {
            this.growth.shown = false;
            this._tidy('web', 'torn');
            this._uncut();
        }
        return moving;
    }

    _tidy(...names) {
        for (const name of names) {
            if (name === 'tear')
                this.torn?.frame.destroy();
            this[name]?.frame?.destroy();
            this[name] = null;
            if (name === 'tear')
                this.torn = null;
        }
    }

    _uncut() {
        for (const [actor, cut] of this.cuts)
            actor.remove_effect(cut);
        this.cuts.clear();
    }

    // a sheet of goo over that box of the screen
    _sheet(name, Kind, coarse, [x, y, w, h] = [0, 0, ...this.size]) {
        if (this[name] && this[name].at !== `${[x, y, w, h]}`)
            this._tidy(name);
        if (!this[name]) {
            this[name] = this.part._wide(Kind, w, h, coarse);
            this[name].at = `${[x, y, w, h]}`;
            this[name].frame.set_position(Math.round(x * this.scale), Math.round(y * this.scale));
            this.page.actor.add_child(this[name].frame);
        }
        return this[name];
    }

    // `actor` only shows where that fan's goo has dried, or (`away`) not yet has
    _cut(actor, fan, reach, away = 0) {
        if (!this.cuts.has(actor)) {
            this.cuts.set(actor, new Show());
            actor.add_effect(this.cuts.get(actor));
        }
        const s = this.scale, {origin: [x, y], half, height} = reach, {body, time, angles} = uniforms(fan, {origin: [x, y], half, height, neck: 0}, [], []);
        this.cuts.get(actor).setUniforms({frame: [actor.width, actor.height], place: [x * s - actor.x, y * s - actor.y, s, s * Math.ceil(actor.get_resource_scale() || 1)], body, time, angles, away});
    }

    place(moving = true) {
        const {page, part, fan, swap, size, shape, tear} = this, light = part._light();
        page.show(ease(0.35, 1.35, fan.front), Math.round(255 * ease(1.1, FULL, fan.front)));
        // nothing of them shows yet, or any more, while the web is all there is
        const gone = !this.first && fan.front <= BAND;
        this.back.opacity = gone ? 0 : 255;
        if (gone)
            page.content.opacity = 0;
        const now = swap ?? (moving && !fan.rests || !this.opening || part._frozen !== null ? {fan, reach: this.reach} : null);
        if (now) {
            const {strips, nav} = shape, web = this._sheet('web', Web, now === swap && !now.room ? PLAIN : FINER, now.room), [look, goo] = web.effects, unit = web.size.place[2];
            // the whole of both panels first, and of the page where there are none
            const panels = now.panels ?? [...strips.map(([x, y, w]) => [x, y, w, (nav ? nav[1] : size[1]) - y - 14]), ...nav ? [nav] : []];
            const solid = [...this.solid ?? [], ...nav ? [nav] : []], [x, y] = now.reach.origin, [left, top] = now.room ?? [0, 0];
            const sheet = {frame: web.size.frame, place: [(x - left) * unit, (y - top) * unit, unit, web.size.place[3]]}, all = uniforms(now.fan, now.reach, panels, solid);
            goo.setUniforms({...sheet, ...all});
            look.setUniforms({...sheet, ...light, time: all.time, room: [1e5, 1e5, 0], screen: [x, y, ...size]});
            web.canvas.queue_redraw();
        } else {
            this._tidy('web');
        }
        if (!swap && now) {
            for (const actor of [page.content, this.back, this.photo])
                actor && this._cut(actor, fan, this.reach);
        } else if (swap) {
            this._cut(this.photo, swap.fan, swap.reach, 1);
        }
        if (tear?.list?.length) {
            const {effects: [look, goo], size: at, canvas} = this._sheet('torn', Torn, 3);
            goo.setUniforms({...at, ...tear.uniforms});
            look.setUniforms({...at, ...light, time: [1.2, 5, 0, 0], room: [1e5, 1e5, 0], screen: [0, 0, ...size]});
            within(this.torn, tear.list.map(([[a, b, c, d]]) => [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)]), 60);
            canvas.queue_redraw();
        } else {
            this._tidy('torn');
        }
    }

    /** All of it gone at once. */
    stop() {
        this.begun();
        global.stage.disconnect(this.painting);
        this.page.actor.disconnect(this.stirring);
        this.part._states?.delete(this);
        this._drop('pending');
        this._drop('photo');
        this._uncut();
        this._tidy('web', 'tear');
        this.back.destroy();
        this.swap = this.done = null;
        this.growth.shown = false;
    }
}

export class Flood extends Paned {
    _kinds = [Look, Web, Show, Torn];

    _lose(pool) {
        const {done, opening, page} = pool;
        pool.stop();
        page.lost(opening, done);
    }

    /** For the dashboard: this part for one of its pages, or null where it had better open as before. */
    pool(page) {
        return this._able ? this._keep(() => new Pool(this, page), ['open', 'close', 'pane', 'keep', 'carry']) : null;
    }

    _step(pool, dt) {
        return pool.step(dt);
    }

    // tests only: hold it at `t` of the way
    freeze(t) {
        this._frozen = t;
        this._clock?.stop();
        for (const pool of this._items()) {
            pool.begun();
            const fan = pool.swap?.fan ?? pool.fan;
            for (let i = 0; i < 2000 && fan.opening && fan.front < t * FULL; i++)
                fan.step(0.002);
            if (!fan.opening)
                fan.front = (1 - t) * FULL;
            this._guard(() => pool.place());
        }
    }

    unfreeze() {
        this._frozen = null;
        for (const pool of this._items())
            pool.growth.shown = true;
        this._wake();
    }
}
