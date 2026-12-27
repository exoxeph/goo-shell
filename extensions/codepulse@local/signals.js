// SPDX-License-Identifier: MIT
// Signal bookkeeping: lets go of everything it was connected to, also what has been destroyed meanwhile.
import Clutter from 'gi://Clutter';

const gone = new WeakSet();

// Shell can still have the old item in quickSettingsItems during teardown.
export function current(source) {
    return gone.has(source) ? null : source;
}

export class Signals {
    _sources = new Map();

    constructor(onGone = null) {
        this._onGone = onGone;
    }

    watch(source) {
        if (!current(source))
            return;
        let ids = this._sources.get(source);
        if (!ids) {
            ids = [];
            this._sources.set(source, ids);
            // Settings, D-Bus proxies and Shell's JS emitters have no destroy.
            if (source instanceof Clutter.Actor) {
                ids.push(source.connect('destroy', () => {
                    gone.add(source);
                    this._sources.delete(source);
                    this._onGone?.(source);
                }));
            }
        }
        return ids;
    }

    connect(source, signal, callback) {
        this.watch(source)?.push(source.connect(signal, callback));
    }

    clear() {
        for (const [source, ids] of this._sources) {
            this._sources.delete(source);
            if (current(source)) {
                for (const id of ids)
                    source.disconnect(id);
            }
        }
    }
}
