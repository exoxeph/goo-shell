// SPDX-License-Identifier: GPL-3.0-or-later
// What keeps the cat from its day (day.js): bedtime because you said so, heat, nobody there. Numbers and words only.

// the first of these that is on decides the pose
const STATES = [['asleep', 'sleep'], ['hot', 'puddle'], ['quiet', 'sleep'], ['away', 'sleep']];

export class Mind {
    _on = new Map();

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

    /** The pose for it; null: whatever its day says. */
    get hold() {
        return this._state?.[1] ?? null;
    }

    /** Why, in words. */
    get why() {
        return this._state ? this._on.get(this._state[0]) : null;
    }
}
