// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {islandRect} from '../dashboard/growth.js';

// The island actor includes transparent padding below the painted edge.
export function widgetAnchor(scale) {
    const rect = islandRect(scale);
    const island = Main.layoutManager.uiGroup.get_children().find(a => a.name === 'isleIsland');
    const height = island?._height?.value;
    if (island?.mapped && Number.isFinite(height) && height > 0 && height < rect[3] - rect[1])
        rect[3] = rect[1] + height;
    return rect;
}

/** A widget fades in where it sits. Returns a function that finishes it at once. */
export function appear(actor) {
    if (!actor.mapped)
        return null;
    actor.opacity = 0;
    actor.ease({opacity: 255, duration: 180, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
    return () => {
        actor.remove_transition('opacity');
        actor.opacity = 255;
    };
}
