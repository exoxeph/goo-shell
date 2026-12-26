// SPDX-License-Identifier: GPL-3.0-or-later
// What the cat makes of things: one pose for how the computer is, one move for what just happened, and a short memory.
// Numbers and words only, no GNOME in here.

// the first of these that is on decides the pose
const STATES = [['asleep', 'sleep'], ['offline', 'aerial'], ['hot', 'puddle'], ['warm', 'flat'], ['low', 'egg'], ['quiet', 'sleep'],
    ['away', 'sleep'], ['busy', 'knead'], ['late', 'nod']];
// in these it plays nothing, it only remembers
const SILENT = ['asleep', 'offline', 'hot', 'quiet', 'away'];
// event: move, how pressing, seconds before the same or a lesser kind plays again
const EVENTS = {
    failed: ['faceplant', 5, 6], fixed: ['bounce', 5, 6], due: ['due', 4, 8], needs: ['periscope', 3, 6], cleared: ['happy', 3, 6],
    finished: ['toss', 2, 60], started: ['knead', 1, 60], plugged: ['perk', 1, 6], back: ['emerge', 1, 4], rest: ['taffy', 1, 6],
};
const KEEP = 12;

export function ago(then, now) {
    const minutes = Math.floor((now - then) / 60000);
    if (minutes < 1)
        return 'just now';
    if (minutes < 60)
        return `${minutes} min ago`;
    return minutes < 48 * 60 ? `${Math.floor(minutes / 60)} h ago` : `${Math.floor(minutes / 1440)} days ago`;
}

function remembered(saved) {
    try {
        const list = JSON.parse(saved);
        return Array.isArray(list) ? list.filter(h => typeof h?.text === 'string' && Number.isFinite(h.at)).slice(0, KEEP) : [];
    } catch {
        return [];
    }
}

export class Mind {
    _on = new Map();
    _last = {level: 0, until: -Infinity};

    constructor(saved = '[]') {
        /** [{text, at, open?}], newest first. */
        this.history = remembered(saved);
    }

    /** A state begins (`why` says it in words) or ends (null). Says whether anything changed. */
    set(state, why) {
        if ((this._on.get(state) ?? null) === why)
            return false;
        why === null ? this._on.delete(state) : this._on.set(state, why);
        return true;
    }

    has(state) {
        return this._on.has(state);
    }

    get _state() {
        return STATES.find(([state]) => this._on.has(state));
    }

    get hold() {
        return this._state?.[1] ?? 'sit';
    }

    /** Why it holds that pose, in words; null when there is nothing to say. */
    get why() {
        return this._state ? this._on.get(this._state[0]) : null;
    }

    /** Something happened: returns the move to play, or null when it should only be remembered. */
    tell(event, {text = null, open = undefined} = {}, now = Date.now()) {
        if (text)
            this.history = [{text, at: now, ...(open && {open})}, ...this.history].slice(0, KEEP);
        const [move, level, rest] = EVENTS[event];
        if (SILENT.some(state => this._on.has(state)) || (now < this._last.until && level <= this._last.level))
            return null;
        this._last = {level, until: now + rest * 1000};
        return move;
    }
}
