// SPDX-License-Identifier: GPL-3.0-or-later
import GObject from 'gi://GObject';

// Signal handlers are removed with GObject.signal_handler_disconnect, never `source.disconnect(id)`:
// NetworkManager's NM.Device has its own disconnect() method that takes the Wi-Fi offline, so the
// generic name must never be called on the objects we watch.
export class Signals {
    _connections = [];

    on(source, name, handler) {
        // GNOME's own events stop at a listener that answers true, whatever it meant by it
        const callback = source instanceof GObject.Object ? handler : (...args) => {
            handler(...args);
        };
        if (!(source instanceof GObject.Object)) {
            // Shell's JavaScript EventEmitter (overview, extension manager).
            source.connectObject(name, callback, this);
            this._connections.push([source, null]);
            return;
        }
        this._connections.push([source, source.connect(name, callback)]);
    }

    /** `source` is being destroyed, and its handlers with it. */
    forget(source) {
        this._connections = this._connections.filter(([each]) => each !== source);
    }

    clear() {
        for (const [source, id] of this._connections.splice(0)) {
            try {
                if (id === null)
                    source.disconnectObject(this);
                else
                    GObject.signal_handler_disconnect(source, id);
            } catch {
                // the object is already gone, and its handlers with it
            }
        }
    }
}
