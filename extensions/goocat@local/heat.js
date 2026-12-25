// SPDX-License-Identifier: GPL-3.0-or-later
// Cool, warm or hot, without jumping at every burst of work or flickering about a line.
const WARM = [85, 78, 30], HOT = [95, 88, 20];     // over this, under that again, for so many seconds
const CALM = 10;                                    // seconds under the line before it steps down

/** '75°C' to 75; null when there is no number. */
export function degrees(text) {
    const n = parseFloat(text);
    return Number.isFinite(n) ? n : null;
}

export class Heat {
    is = 'cool';
    _since = {};

    // how long `true` has been so, in seconds
    _for(name, yes, now) {
        if (!yes) {
            delete this._since[name];
            return -1;
        }
        return (now - (this._since[name] ??= now)) / 1000;
    }

    read(celsius, now = Date.now()) {
        if (celsius === null) {
            this._since = {};
            return (this.is = 'cool');
        }
        const hot = this._for('hot', celsius >= HOT[0], now) >= HOT[2], warm = this._for('warm', celsius >= WARM[0], now) >= WARM[2];
        const notHot = this._for('notHot', celsius < HOT[1], now) >= CALM, notWarm = this._for('notWarm', celsius < WARM[1], now) >= CALM;
        if (hot)
            this.is = 'hot';
        else if (warm && this.is === 'cool')
            this.is = 'warm';
        else if (notWarm)
            this.is = 'cool';
        else if (notHot && this.is === 'hot')
            this.is = 'warm';
        return this.is;
    }
}
