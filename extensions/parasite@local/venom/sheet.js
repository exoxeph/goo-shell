// What Venom's parts share: the sheet their goo is drawn on, what it mirrors, and pictures of what is on the stage.
import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {mood} from '../mood.js';
import {Part} from '../part.js';
import {photo} from '../photo.js';
import {isLight} from '../tone.js';
import {finishOf} from './finish.js';
import {Look} from './look.js';
import {sky} from './sky.js';

export const HALF = 2;      // the sheet is this much smaller than what it covers, and scaled up

export const PACE = 1.4;       // what was made as an HTML sample is this much slower than 'normal', which hurries everything

const FINE = 1.5;           // logical pixels to one that is lit, on a screen of 200%

export const COARSE = 3;   // logical pixels to one of the height picture that covers a monitor

// Clutter shows each dot of a picture as a square at 200%: this melts them into each other, so that fewer will do
const Smooth = GObject.registerClass({GTypeName: 'GooVenomSmooth'}, class extends Clutter.OffscreenEffect {
    vfunc_paint_target(...args) {
        this.get_pipeline()?.set_layer_filters(0, Cogl.PipelineFilter.LINEAR, Cogl.PipelineFilter.LINEAR);
        super.vfunc_paint_target(...args);
    }
});

/** A part that draws wet goo. `_kinds`: the effects it uses. */
export class Wet extends Part {
    /** What its large sheets are lit with (finish.js); another in the parts that follow the look of the wallpaper (dressed.js). */
    _finish = finishOf();

    enable() {
        super.enable();
        this._interface = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        this._sky = sky();
        this._heat();
    }

    // the graphics card gets an effect ready the first time it is drawn, which takes a moment: now, on a sheet nobody
    // can see, and not on the first opening
    _heat() {
        this._cool();
        const sheet = this._warm = new St.Widget({width: 8, height: 8, reactive: false, style: 'background-color: black;'});
        const {make, Over} = this._finish;
        for (const effect of [...this._kinds.map(Kind => new Kind()), ...make ? [make()] : [], ...Over ? [new Over()] : []])
            sheet.add_effect(effect);
        this._group.add_child(sheet);
        this._drawn = global.stage.connect('after-paint', () => sheet.mapped && this._cool());
    }

    _cool() {
        if (this._drawn)
            global.stage.disconnect(this._drawn);
        this._warm?.destroy();
        this._drawn = this._warm = null;
    }

    disable() {
        super.disable();
        this._cool();
        this._sky?.release();
        this._sky = null;
    }

    get _dots() {
        return Math.ceil(global.stage.get_resource_scale?.() || Main.layoutManager.uiGroup.get_resource_scale() || 1);
    }

    get _able() {
        return !mood.light && this._interface.get_boolean('enable-animations');
    }

    /** A sheet, its light, and its height picture of the class `Height`. */
    _sheet(Height) {
        const canvas = new St.Widget({reactive: false, style: 'background-color: black;', scale_x: HALF, scale_y: HALF});
        const [look, height] = [new Look(), new Height()];
        canvas.add_effect(look);        // the first one is the outer one
        canvas.add_effect(height);
        return [canvas, look, height];
    }

    /** The same for something as large as the monitor, which is `wide` and `high` logical pixels: lit at one pixel to each of
     * those (fewer where the screen has more dots than that), the height picture `coarse` times smaller. `frame` goes on the stage, `size` is what the effects need for it. */
    _wide(Height, wide, high, coarse = COARSE) {
        return this._stretched([this._finish.make(), new Height()], wide, high, coarse, this._finish.fine ?? Math.max(1, wide / 1920) * (this._scale * this._dots > 1 ? FINE : 1));
    }

    /** The same as sharp as the screen, for what stays: only for something small. */
    _sharp(Height, wide, high, coarse = 1) {
        return this._stretched([this._finish.make(), new Height()], wide, high, coarse, this._finish.fine ?? 1 / (this._scale * this._dots));
    }

    // a sheet in a frame: what the last effect draws is as fine as the frame, not as the screen
    _stretched(effects, wide, high, coarse, fine) {
        const dots = this._dots, finish = this._finish, over = new (finish.Over ?? Smooth)();
        const size = [Math.ceil(wide / coarse / dots), Math.ceil(high / coarse / dots)], s = this._scale;
        const canvas = new St.Widget({reactive: false, style: 'background-color: black;', width: size[0], height: size[1],
            scale_x: coarse / fine, scale_y: coarse / fine});
        effects.forEach(effect => canvas.add_effect(effect));
        const frame = new St.Widget({reactive: false, width: Math.ceil(wide / fine / dots), height: Math.ceil(high / fine / dots),
            scale_x: fine * dots * s, scale_y: fine * dots * s, clip_to_allocation: true});
        frame.add_effect(over);
        const pane = new St.Widget({reactive: false, width: frame.width, height: frame.height});
        pane.add_child(canvas);
        frame.add_child(pane);
        return {frame, canvas, effects, over, fine, finish, size: {frame: size, place: [0, 0, 1 / coarse / dots, 1 / coarse]}};
    }

    /** `pane`, another add-on's to call: whatever goes wrong in those `calls`, it is this part that steps aside, not that add-on. */
    _answers(pane, calls) {
        for (const name of calls) {
            const real = pane[name];
            pane[name] = (...args) => this._guard(() => real.apply(pane, args));
        }
        return pane;
    }

    // tests only
    unfreeze() {
        this._frozen = null;
        this._wake();
    }

    _light() {
        return {sky: this._sky.colours, light: isLight() ? 1 : 0};
    }

    /** What is on the stage at `box`, as a widget there; only the stage can be photographed. */
    _photo({x, y, width, height}, dots) {
        return new St.Widget({x, y, width, height, reactive: false, content: photo(x, y, width, height, dots)});
    }
}

/** Only that box of a sheet, in its own logical pixels, is worth lighting: there is nothing beside it. */
export function within({canvas, size: {place, frame}}, boxes, room) {
    const unit = place[2], ends = [0, 1].map(i => [Math.min(...boxes.map(each => each[i])) - room, Math.max(...boxes.map(each => each[i + 2])) + room]
        .map(v => Math.round(Math.min(frame[i], Math.max(0, v * unit)) * canvas.scale_x)));
    canvas.get_parent().set_clip(ends[0][0], ends[1][0], ends[0][1] - ends[0][0], ends[1][1] - ends[1][0]);
}

/** A part whose goo belongs to a page of another add-on: a pane for each, with `stop()` and that `page`, whose `lost()` puts
 * back what was there before. */
export class Paned extends Wet {
    enable() {
        super.enable();
        this._states = new Set();
    }

    disable() {
        super.disable();
        for (const pane of [...this._states ?? []])
            this._lose(pane);
        this._states = null;
    }

    _lose(pane) {
        pane.stop();
        pane.page.lost();
    }

    /** What `make` gives, kept; null where that went wrong. `calls`: what the other add-on may ask of it. */
    _keep(make, calls) {
        return this._guard(() => {
            const pane = this._answers(make(), calls);
            this._states.add(pane);
            return pane;
        }) ?? null;
    }
}
