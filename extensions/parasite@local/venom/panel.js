// Venom's top bar: every icon sits in a pill of goo, and a change of style is that goo at work. The bar styles (barstyles) ask
// for it, lay out the icons as ever and tell what the style is; what is drawn here lies under the bar, so the icons and all that
// they do stay GNOME's own. bar.js has the numbers, bar-look.js the picture.
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {MOST, Strip} from './bar.js';
import {Rind} from './bar-look.js';
import {Look} from './look.js';
import {PACE, Paned} from './sheet.js';
import {mix} from './strand.js';
import {FULL} from './web.js';

const [DEEP, SIDE] = [112, 16];     // how far down the top sheet goes, for its drips; how wide those along the sides are
const UNDER = 28;                   // and how far below the bar while nothing hangs there: for the pills' shadow
const YOUNG = 5e6;                  // microseconds in which a bar just there is still being laid out, after a login or an unlock
const HOT = ['active', 'checked', 'focus'];

/** What is in the bar: its containers, each with the button in it. What is in the middle is behind the island, if there is one. */
function buttons(isle) {
    const {_leftBox, _centerBox, _rightBox} = Main.panel;
    return [_leftBox, ...isle ? [] : [_centerBox], _rightBox].flatMap(box => box.get_children()).filter(each => each.visible && each.mapped)
        .map(container => [container, container.get_first_child()]).filter(([, button]) => button?.visible && button.has_style_class_name?.('panel-button'));
}

/** `page` is the bar styles' side: {lost(): it has to do without, joined(on): whether the rind is there to meet the island}. */
class Pane {
    constructor(part, page) {
        const monitor = Main.layoutManager.primaryMonitor, s = part._scale;
        Object.assign(this, {part, page, monitor, scale: s, growth: {shown: false}, held: new Map(), sides: []});
        this.born = GLib.get_monotonic_time();
        this.size = [monitor.width / s, monitor.height / s];
        this.strip = new Strip({width: this.size[0], height: this.size[1], tall: Main.layoutManager.panelBox.height / s});
        this._reach();
        this.seen = Main.layoutManager.panelBox.connect('notify::visible', () => this.show());
    }

    // the top sheet, no deeper than it has to be: all of it is drawn anew each time an icon is pointed at
    _reach() {
        const deep = this.strip.hangs ? DEEP : Math.min(DEEP, Math.ceil(this.strip.tall) + UNDER);
        if (deep === this.deep)
            return;
        this.deep = deep;
        this.top?.frame.destroy();
        this.top = this._sheet(0, 0, this.size[0], deep);
    }

    _sheet(x, y, wide, high) {
        const {part, monitor, scale: s} = this;
        const sheet = part._sharp(Rind, wide, high), unit = sheet.size.place[2];
        sheet.size.place = [-x * unit, -y * unit, ...sheet.size.place.slice(2)];
        sheet.frame.name = 'gooVenomBar';
        sheet.frame.set_position(monitor.x + Math.round(x * s), monitor.y + Math.round(y * s));
        sheet.frame.visible = !!this.shown && Main.layoutManager.panelBox.visible;
        part._group.insert_child_below(sheet.frame, Main.layoutManager.panelBox);
        return sheet;
    }

    /** How the bar is now. `isle`: where the island is, `half`: half of the slab, both in pixels of the stage. */
    lay({mode, isle, half, shown}) {
        const {part, monitor, scale: s, strip} = this, now = Main.layoutManager.primaryMonitor;
        if (!part._able || buttons(isle).length >= MOST || !now || part._scale !== s || ['x', 'y', 'width', 'height'].some(key => now[key] !== monitor[key])) {
            part._lose(this);
            return;
        }
        this.isle = isle;
        this.now = {mode, isle: isle ? isle.map(x => (x - monitor.x) / s) : [this.size[0] / 2, this.size[0] / 2], half: half / s};
        strip.tall = Main.layoutManager.panelBox.height / s;
        this.shown = shown;
        this.show();
        this.look();
    }

    // the bar goes at once for a window in full screen, and asks for its look a moment later
    show() {
        for (const {frame} of [this.top, ...this.sides])
            frame.visible = this.shown && Main.layoutManager.panelBox.visible;
    }

    // where everything is
    look() {
        const {strip, monitor, scale: s, held, part} = this, pills = [];
        for (const [container, button] of buttons(this.isle)) {
            const [x, y] = button.get_transformed_position(), [w, h] = button.get_transformed_size();
            if (![x, y, w, h].every(Number.isFinite))
                return;
            if (!held.has(container))
                this._hold(container, button);
            pills.push({id: container, x: (x - container.translation_x - monitor.x) / s, y: (y - monitor.y) / s, w: w / s, h: h / s});
        }
        for (const container of held.keys()) {
            if (!pills.some(({id}) => id === container))
                this._release(container);
        }
        const text = JSON.stringify([this.now, strip.tall, pills.map(({x, y, w, h}) => [x, y, w, h].map(Math.round))]);
        const same = text === this.text && pills.every(({id}, i) => id === this.last[i]);
        if (same)
            return;
        this.text = text;
        this.last = pills.map(({id}) => id);
        const {mode} = strip, young = GLib.get_monotonic_time() - this.born < YOUNG;
        strip.set({...this.now, pills}, mode === null || young && mode === this.now.mode && !strip.travel);
        this.place();
        this.growth.shown = true;
        part._wake();
    }

    _hold(container, button) {
        const {strip, part} = this, wake = () => {
            this.growth.shown = true;
            part._wake();
        };
        let pressed = false;
        const feel = () => part._guard(() => {
            strip.hover(container, button.hover || HOT.some(name => button.has_style_pseudo_class(name)));
            const down = button.has_style_pseudo_class('active');
            if (down && !pressed)
                strip.press(container);
            pressed = down;
            wake();
        });
        this.held.set(container, [
            [button, button.connect('notify::hover', feel)],
            [button, button.connect('notify::pseudo-class', feel)],
            // it is laid out before it is drawn, and drawn with its pill
            [container, container.connect('notify::allocation', () => this._soon())],
            [container, container.connect('destroy', () => this.held.delete(container))],
            [button, button.connect('destroy', () => this._release(container))],
        ]);
    }

    _release(container) {
        for (const [actor, id] of this.held.get(container) ?? [])
            actor.disconnect(id);
        if (this.held.delete(container)) {
            container.translation_x = 0;
            container.opacity = 255;
        }
    }

    _soon() {
        this.painting ||= global.stage.connect('before-paint', () => {
            this._calm();
            this.part._guard(() => this.now && this.look());
        });
    }

    _calm() {
        if (this.painting)
            global.stage.disconnect(this.painting);
        this.painting = 0;
    }

    step(dt) {
        if (!this.part._able) {
            this.part._lose(this);
            return false;
        }
        const moving = this.strip.step(dt);
        this.place();
        this.growth.shown = moving || this.part._frozen !== null;
        return moving;
    }

    place() {
        const {strip, held, scale: s, size, part, sides} = this, {mass, veins} = strip.rind, along = mass > 0 || veins > 0;
        for (const {id, by, seen} of strip.icons) {
            if (held.has(id)) {
                id.translation_x = Math.round(by * s);
                id.opacity = Math.round(seen * 255);
            }
        }
        if (along && !sides.length)
            sides.push(this._sheet(0, DEEP, SIDE, size[1] - DEEP), this._sheet(size[0] - SIDE, DEEP, SIDE, size[1] - DEEP));
        else if (!along)
            sides.splice(0).forEach(({frame}) => frame.destroy());
        this._reach();
        const goo = {size, ...strip.uniforms()}, look = {...part._light(), time: [mix(FULL, 1.2, strip.wet), strip.seed, 0, 0], room: [0, 0, 0], screen: [0, 0, ...size]};
        for (const sheet of [this.top, ...sides]) {
            sheet.effects[1].setUniforms({...sheet.size, ...goo});
            sheet.effects[0].setUniforms({...sheet.size, ...look});
            sheet.canvas.queue_redraw();
        }
        this.page.joined(strip.joined);
    }

    /** All of it gone, and the icons as they were. */
    stop() {
        this._calm();
        Main.layoutManager.panelBox.disconnect(this.seen);
        for (const container of [...this.held.keys()])
            this._release(container);
        for (const {frame} of [this.top, ...this.sides])
            frame.destroy();
        this.sides = [];
        this.now = null;
        this.growth.shown = false;
        this.part._states?.delete(this);
    }
}

export class Bar extends Paned {
    _kinds = [Look, Rind];

    /** For the bar styles: the goo under their bar, or null where it had better look as before. */
    pane(page) {
        if (!this._able || !Main.layoutManager.primaryMonitor || buttons().length >= MOST)
            return null;
        return this._keep(() => new Pane(this, page), ['lay']);
    }

    _step(pane, dt) {
        return pane.step(dt / PACE);
    }

    // tests only: hold it `t` seconds after the change
    freeze(t) {
        this._frozen = t;
        this._clock?.stop();
        for (const pane of this._items()) {
            const {strip} = pane, at = () => Math.max(strip.travel?.t ?? -1, ...[strip.slab, strip.rind].map(each => each.t < 1.5 ? each.t : -1));
            for (let i = 0; i < 2000 && at() >= 0 && at() < t; i++)
                strip.step(0.002);
            this._guard(() => pane.place());
        }
    }
}
