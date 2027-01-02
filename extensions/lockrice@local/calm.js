// Whether the desktop keeps time: one that is still loading holds up everything that should move, for a tenth of a second or more.
// Free of GNOME.
export class Calm {
    /** Calm is: `quiet` seconds in which no beat came more than `late` seconds after the one before. */
    constructor(quiet, late) {
        this.quiet = quiet;
        this.late = late;
        this.longest = 0;
    }

    /** At every beat, `now` in seconds; it does not count while not `ready`. Gives whether it is calm. */
    beat(now, ready) {
        const gap = now - (this._last ?? now);
        this._last = now;
        this.longest = Math.max(this.longest, gap);
        if (!ready || gap > this.late || this._since === undefined)
            this._since = now;
        return now - this._since >= this.quiet;
    }
}
