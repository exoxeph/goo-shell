// SPDX-License-Identifier: GPL-3.0-or-later
// Twenty-five minutes, as the setting `focus-timer` keeps them: {end} while they run (the time they are over, in ms), {left}
// when stopped before that, nothing before the start. So they go on over a lock, a restart and a change of wallpaper. Free of GNOME.
export const LENGTH = 25 * 60;

/** {left (seconds), running, over} at the time `now` (ms). */
export function read(stored, now) {
    let kept = {};
    try {
        kept = JSON.parse(stored) ?? {};
    } catch { /* never started */ }
    const within = seconds => Math.min(LENGTH, Math.max(0, seconds));
    if (Number.isFinite(kept.end)) {
        const left = within((kept.end - now) / 1000);
        return {left, running: left > 0, over: left <= 0};
    }
    return {left: Number.isFinite(kept.left) ? within(kept.left) : LENGTH, running: false, over: false};
}

/** What to keep once started, or stopped, at `now`. */
export function toggled(stored, now) {
    const {left, running} = read(stored, now);
    return JSON.stringify(running ? {left} : {end: now + (left || LENGTH) * 1000});
}

export const written = left => [Math.floor(Math.ceil(left) / 60), Math.ceil(left) % 60].map(n => String(n).padStart(2, '0')).join(':');
