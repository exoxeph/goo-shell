// SPDX-License-Identifier: GPL-3.0-or-later
// What a wallpaper can have of its own besides its colour and bar: how the widgets, pods and taskbar look, whether the pods
// show and on which side, and quiet icons. Free of GNOME.
export const ORIGINAL = 'original';
export const SKINS = [[ORIGINAL, 'Original'], ['stealth', 'Stealth'], ['smoke', 'Smoke'], ['terminal', 'Terminal']];

const CHOICES = {
    skin: [ORIGINAL, v => SKINS.some(([id]) => id === v)],
    pods: [true, v => typeof v === 'boolean'],
    side: ['left', v => v === 'left' || v === 'right'],
    quiet: [false, v => typeof v === 'boolean'],
};

/** All of it, from what is stored for a wallpaper. */
export const chosen = own => Object.fromEntries(Object.entries(CHOICES).map(([key, [usual, ok]]) => [key, ok(own[key]) ? own[key] : usual]));

/** What of `patch` may be stored. */
export const accepted = patch => Object.fromEntries(Object.entries(CHOICES).filter(([key, [, ok]]) => ok(patch[key])).map(([key]) => [key, patch[key]]));
