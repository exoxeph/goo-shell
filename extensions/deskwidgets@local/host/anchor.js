// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import St from 'gi://St';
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

// The way to the island and back, for a whole set changing with the wallpaper. No goo: only movement and fading.
function towardsIsland(actor) {
    const rect = islandRect(St.ThemeContext.get_for_stage(global.stage).scale_factor);
    // its own x and y: a new card has been given its place, but is not laid out there yet
    return {translation_x: ((rect[0] + rect[2]) / 2 - actor.x - actor.width / 2) * 0.3,
        translation_y: (rect[3] - actor.y - actor.height / 2) * 0.3, scale_x: 0.7, scale_y: 0.7, opacity: 0};
}

const home = {translation_x: 0, translation_y: 0, scale_x: 1, scale_y: 1, opacity: 255};

/** A card of the new set grows out from the island's side. Returns a function that finishes it at once. */
export function arrive(actor) {
    if (!actor.mapped)
        return null;
    actor.set_pivot_point(0.5, 0.5);
    actor.set(towardsIsland(actor));
    actor.ease({...home, duration: 300, mode: Clutter.AnimationMode.EASE_OUT_CUBIC});
    return () => {
        actor.remove_all_transitions();
        actor.set(home);
    };
}

/** A card of the old set is drawn back towards the island; `done` runs when it has gone, or was destroyed. */
export function depart(actor, done) {
    actor.set_pivot_point(0.5, 0.5);
    actor.ease({...towardsIsland(actor), duration: 200, mode: Clutter.AnimationMode.EASE_IN_QUAD, onStopped: done});
}
