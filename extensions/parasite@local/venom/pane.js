// One opening of Venom's previews (preview.js): the goo of them, and what it asks of the taskbar.
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {Pull} from './stretch.js';
import {Cords} from './stretch-look.js';
import {FULL} from './web.js';

const AROUND = 24;          // logical pixels around the goo
const FINE = 0.5;           // logical pixels to one of the height picture: the cords are thin, and stay to be looked at
const STEP = 32;            // its sheet's size is a multiple of this

/** `page` is the taskbar's side: {monitor, above: what the goo lies on, boxes(): {shown: whether the taskbar is, open: whether
 * the previews are, root, panel: [x, y, width, height] or null, top}, all in pixels of the stage, contents(opacity) or, without
 * one, what it is now, over: what the previews are on, lost(): it has to do without, done(): the previews are gone}. */
export class Pane {
    constructor(part, page, pull = new Pull()) {
        Object.assign(this, {part, page, scale: part._scale, pull, growth: {shown: true, canvas: null}, sheet: null});
        this.painting = global.stage.connect('before-paint', () => part._guard(() => this.look()));
    }

    // where everything is, once it has its place and before it is drawn
    look() {
        const {part, page, pull, scale: s} = this, {monitor} = page;
        let news = false;
        const {shown, open, root, panel, top} = page.boxes();
        if (!part._able || part._scale !== s || !Main.layoutManager.monitors.includes(monitor)) {
            part._lose(this);
            return;
        }
        if (open && panel) {
            const at = {root: (root - monitor.x) / s, top: (top - monitor.y) / s,
                panel: [panel[0] - monitor.x, panel[1] - monitor.y, panel[2], panel[3]].map(v => v / s)};
            const text = JSON.stringify(at);
            if (text !== this.text) {
                this.text = text;
                news = true;
                pull.lay(at);
            }
        }
        if (pull.panel && open !== pull.up) {
            if (open)
                pull.open();
            else
                pull.close();
            news = true;
        } else if (!pull.panel && !open) {
            part._end(this);
            return;
        }
        if (news) {
            this.growth.shown = true;
            part._wake();
        }
        if (news || this.moved) {
            this.moved = false;
            this.place();
        }
        this.show(shown);
        if (open)
            page.contents(pull.contents);
    }

    /** Whether the taskbar can be seen at all. */
    show(shown) {
        if (this.sheet)
            this.sheet.frame.visible = shown;
    }

    step(dt) {
        const {pull, part} = this;
        if (!pull.panel)
            return true;
        const moving = pull.step(dt, this.page.contents());
        if (pull.gone && part._frozen === null) {
            part._end(this);
            return false;
        }
        this.moved = true;
        this.sheet?.canvas.queue_redraw();
        this.growth.shown = moving;
        return moving;
    }

    // large enough for the panel once it is there and the cords; if that is not enough later, for one as wide as the monitor,
    // as making a sheet takes a moment
    _cover([foot, , , half], top) {
        const {part, page, scale: s, pull: {panel: [x, y, w, h]}} = this, wide = page.monitor.width / s;
        const left = Math.min(x, foot - half) - AROUND, right = Math.max(x + w, foot + half) + AROUND, high = Math.max(top + 12, y + h) - y + AROUND;
        const {sheet} = this;
        if (!sheet || right - left > sheet.wide || high > sheet.high) {
            const size = [sheet ? Math.max(wide + 2 * AROUND, right - left) : right - left, Math.max(sheet?.high ?? 0, high)].map(v => Math.ceil(v / STEP) * STEP);
            const made = {...part._sharp(Cords, ...size, FINE), wide: size[0], high: size[1]};
            made.frame.name = 'gooVenomPreview';
            part._group.insert_child_above(made.frame, page.above);
            sheet?.frame.destroy();
            this.sheet = made;
            this.growth.canvas = made.frame;
        }
        // whole logical pixels, and its lower edge right under where the cords end
        return [Math.floor((left + right - this.sheet.wide) / 2), Math.ceil(top + 12) - this.sheet.high];
    }

    place() {
        const {part, page: {monitor}, pull, scale: s} = this, goo = pull.uniforms();
        const [x, y] = this._cover(goo.neck, pull.top), {frame, canvas, effects: [look, cords], size} = this.sheet, unit = size.place[2];
        const place = [-x * unit, -y * unit, unit, size.place[3]];
        frame.set_position(monitor.x + x * s, monitor.y + y * s);
        cords.setUniforms({frame: size.frame, place, ...goo});
        // as late as it gets: no shadow, which would fall on the bar
        look.setUniforms({frame: size.frame, place, ...part._light(), time: [FULL, pull.seed, 0, 0], room: [0, 0, 0],
            screen: [0, 0, monitor.width / s, monitor.height / s]});
        canvas.queue_redraw();
    }

    /** The bar was put elsewhere among what is on the stage. */
    restack() {
        if (this.sheet)
            this.part._group.set_child_above_sibling(this.sheet.frame, this.page.above);
    }

    stop() {
        if (this.painting)
            global.stage.disconnect(this.painting);
        this.painting = 0;
        this.sheet?.frame.destroy();
        this.sheet = null;
        this.growth.shown = false;
        this.part._states?.delete(this);
    }
}
