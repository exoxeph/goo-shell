// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import St from 'gi://St';

const VERTICAL = 'orientation' in St.BoxLayout.prototype
    ? {orientation: Clutter.Orientation.VERTICAL} : {vertical: true};

export const center = Clutter.ActorAlign.CENTER;

export function box(style = '', vertical = false) {
    const actor = new St.BoxLayout({style_class: style, ...(vertical && VERTICAL), x_expand: true, y_expand: true});
    // A long SSID mustn't push the other tiles aside.
    if (['ih-row', 'ih-levels', 'ih-ahead'].includes(style))
        actor.layout_manager.homogeneous = true;
    return actor;
}

export function label(text, style = 'isle-home-row-title') {
    const line = new St.Label({text, style_class: style, y_align: center});
    line.clutter_text.ellipsize = Pango.EllipsizeMode.END;
    return line;
}

export function icon(name, size = 16) {
    return new St.Icon({icon_name: name, icon_size: size, y_align: center});
}

// The row allocates the whole card. Only the buttons inside it take clicks.
export function card(name, child, parts) {
    const actor = new St.Bin({
        style_class: `isle-home-card isle-home-card-${name}`,
        child, clip_to_allocation: true,
    });
    let live = false;
    function stop() {
        if (!live)
            return;
        live = false;
        for (const part of parts)
            part.stop();
    }
    actor.connect('destroy', stop);
    return {
        name, actor, stop,
        start() {
            if (live)
                return;
            live = true;
            for (const part of parts)
                part.start();
        },
        // Isle also warms pages off stage. Leave the cached labels alone then.
        update() {
            if (live) {
                for (const part of parts)
                    part.refresh?.();
            }
        },
    };
}
