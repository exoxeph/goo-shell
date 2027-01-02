// SPDX-License-Identifier: GPL-3.0-or-later
// One opening of the previews in a look of the wallpaper: a panel in its colours is pulled out of the taskbar whole, under goo that dries
// off it. While they are there, that panel is all there is. pulled.js has the numbers, pulled-look.js the picture.
import St from 'gi://St';

import {Pane} from './pane.js';
import {pad} from './strand.js';
import {Pulled} from './pulled.js';
import {Haul, MOST} from './pulled-look.js';
import {FULL} from './web.js';

const AROUND = 34;          // logical pixels around the panel, which goes too far at first
const STEP = 32;            // its sheet's size is a multiple of this
const FAN = 40;             // half as wide as the strands stand apart in the bar

export class Whole extends Pane {
    constructor(part, page) {
        super(part, page, new Pulled());
        const {body, shut, edge} = part._colors;
        this.round = part._round;
        // goo that is lit is over the pictures, the panel under them
        this.tile = new St.Widget({name: 'gooVenomPanel', reactive: false, visible: false,
            style: `background-color: ${shut ?? body}; border-radius: ${this.round}px;${edge ? ` border: 1px solid ${edge};` : ''}`});
        part._group.insert_child_above(this.tile, page.above);
    }

    show(shown) {
        this.tile.visible = shown && !!this.pull.panel && this.pull.closed;
        if (this.sheet)
            this.sheet.frame.visible = shown && !this.pull.there;
    }

    // from the monitor's corner: [x, y] of a sheet that has all of it on the way
    _room() {
        const {part, page, pull: {panel: [x, y, w, h], root: {value: root}, top}} = this;
        const left = Math.min(x, root - FAN) - AROUND, right = Math.max(x + w, root + FAN) + AROUND, up = Math.min(y - AROUND, y + h - 1.1 * (y + h - top) - AROUND);
        const size = [right - left, Math.max(y + h, top) + 12 - up].map(v => Math.ceil(v / STEP) * STEP);
        if (!this.sheet || size.some((v, i) => v > this.sheet.room[i])) {
            const room = size.map((v, i) => Math.max(v, this.sheet?.room[i] ?? 0));
            this.sheet?.frame.destroy();
            this.sheet = {...part._sharp(Haul, ...room, 1), room};
            this.sheet.frame.name = 'gooVenomPreview';
            this.growth.canvas = this.sheet.frame;
            part._group.insert_child_above(this.sheet.frame, page.over);
        }
        return [Math.floor((left + right - this.sheet.room[0]) / 2), Math.floor(up)];
    }

    place() {
        const {part, page: {monitor}, pull, scale: s, tile, round} = this, [x, y, w, h] = pull.place;
        tile.set_position(monitor.x + Math.round(x * s), monitor.y + Math.round(y * s));
        tile.set_size(Math.round(w * s), Math.round(h * s));
        if (pull.there)
            return;
        const at = this._room(), {frame, canvas, effects: [, haul], size} = this.sheet, unit = size.place[2], middle = x + w / 2;
        const place = [(middle - at[0]) * unit, (y - at[1]) * unit, unit, size.place[3]], {list, ...goo} = pull.uniforms();
        frame.set_position(monitor.x + at[0] * s, monitor.y + at[1] * s);
        haul.setUniforms({frame: size.frame, place, ...goo, round, count: list.length, ends: pad(list.map(each => each[0]), MOST, 4), ways: pad(list.map(each => each[1]), MOST, 4)});
        // as late as it gets: no shadow, which would fall on the bar
        part._lit(this.sheet, place, {time: [FULL, pull.seed, 0, 0], room: [w / 2, h, round], screen: [middle, y, monitor.width / s, monitor.height / s]});
        canvas.queue_redraw();
    }

    restack() {
        const {part, page, tile, sheet} = this;
        part._group.set_child_above_sibling(tile, page.above);
        if (sheet)
            part._group.set_child_above_sibling(sheet.frame, page.over);
    }

    stop() {
        super.stop();
        this.tile?.destroy();
        this.tile = null;
    }
}
