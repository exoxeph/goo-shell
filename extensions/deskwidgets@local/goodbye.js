// SPDX-License-Identifier: GPL-3.0-or-later
// GNOME 50 and 51 crash while closing if the last thing they drew came from Clutter's own store of pipelines: the
// store is freed first, and the graphics context, which still holds that pipeline, then reports back to it. One dot
// drawn off screen, with a pipeline of our own, once GNOME has stopped drawing, leaves it holding that one instead.
import Cogl from 'gi://Cogl';
import {PACKAGE_VERSION} from 'resource:///org/gnome/shell/misc/config.js';

/** Watches for the end of the session; returns what stops watching. */
export function goodbye() {
    // GNOME 46 to 49 close fine, and some of them have no stage.context
    if (parseInt(PACKAGE_VERSION) < 50)
        return () => {};
    const id = global.connect('shutdown', () => {
        try {
            const context = global.stage.context.get_backend().get_cogl_context();
            const dot = Cogl.Offscreen.new_with_texture(Cogl.Texture2D.new_with_size(context, 1, 1));
            dot.draw_rectangle(Cogl.Pipeline.new(context), -1, -1, 1, 1);
            dot.finish();
        } catch (e) {
            console.warn(`goo-shell: ${e.message}`);
        }
    });
    return () => global.disconnect(id);
}
