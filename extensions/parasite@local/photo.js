// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import Mtk from 'gi://Mtk';

/** What is on the stage at a place, without the mouse; `dots` to each pixel. GNOME 50 also asks for its colours: as they are. */
export function photo(x, y, width, height, dots = 1) {
    const {stage} = global, colours = stage.paint_to_content.length > 3 ? [null] : [];
    return stage.paint_to_content(new Mtk.Rectangle({x, y, width, height}), dots, ...colours, Clutter.PaintFlag.NO_CURSORS);
}
