// SPDX-License-Identifier: GPL-3.0-or-later
// What the taskbar's goo looks like in each look of the wallpaper, and which apps have room for their name. Free of GNOME.
import {paint} from './paint.js';

// corners of the bar and of the previews, in CSS px; the bar's are never rounder than half its height
const CORNERS = {original: [999, 20], stealth: [22, 22], smoke: [15, 16], terminal: [7, 7]};
/** The shader's numbers for {skin, colors}: how it is painted (paint.js) and `round`, its corners. */
export function shaped(dress, scale, light) {
    const round = CORNERS[dress?.colors ? dress.skin : 'original'] ?? CORNERS.stealth;
    return {...paint(dress, light), round: round.map(v => v * scale)};
}

const LONGEST = 16;

/** An app's name as the taskbar writes it, with how many windows it has when that is more than one. */
export function called(name, windows = 0) {
    const letters = [...name.trim().toLowerCase()];
    const short = letters.length > LONGEST ? letters.slice(0, LONGEST - 1).join('').trimEnd() + '…' : letters.join('');
    return windows > 1 ? `${short} ${windows}` : short;
}

/** Which of `apps` ([{open, bare: width without its name, full: with it}]) keep their name in a row `room` wide: those that are not
 * open lose it first, from the end. */
export function named(apps, room) {
    const keep = apps.map(() => true);
    let wide = apps.reduce((sum, {full}) => sum + full, 0);
    for (const open of [false, true]) {
        for (let i = apps.length - 1; i >= 0 && wide > room; i--) {
            if (apps[i].open === open) {
                keep[i] = false;
                wide -= apps[i].full - apps[i].bare;
            }
        }
    }
    return keep;
}
