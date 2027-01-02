// Venom's taskbar previews: pointing at an app pulls a handful of the bar up into them. The taskbar's look (blobbar) asks for
// it at each opening and tells where things are; Zorin still opens, moves and closes the previews. stretch.js has the
// numbers, stretch-look.js the picture. Once it is there it is one still picture. In the looks of the wallpaper they are pulled out whole
// instead, and nothing of the goo stays (whole.js).
import {dressed} from './dressed.js';
import {Look} from './look.js';
import {Pane} from './pane.js';
import {Haul} from './pulled-look.js';
import {PACE, Paned} from './sheet.js';
import {Cords} from './stretch-look.js';
import {Whole} from './whole.js';

export class Stretch extends dressed(Paned) {
    get _kinds() {
        return this._colors ? [Haul] : [Look, Cords];
    }

    _end(pane) {
        pane.stop();
        pane.page.done();
    }

    /** For the taskbar's look: the goo of previews about to open, or null where they had better open as before. */
    pane(page) {
        return this._able ? this._keep(() => new (this._colors ? Whole : Pane)(this, page), ['restack']) : null;
    }

    _step(pane, dt) {
        return pane.step(dt / PACE);
    }

    // tests only: hold it `t` seconds after it turned to where it is going
    freeze(t) {
        this._frozen = t;
        this._clock?.stop();
        for (const pane of this._items()) {
            const {pull} = pane;
            pull.t = Math.min(t, pull.long);
            pull.was = null;
            pane.moved = true;
            pane.sheet?.canvas.queue_redraw();
        }
    }
}
