// SPDX-License-Identifier: GPL-3.0-or-later
import GObject from 'gi://GObject';

// Signal handlers are removed with GObject.signal_handler_disconnect, never `source.disconnect(id)`:
// NetworkManager's NM.Device has its own disconnect() method that takes the Wi-Fi offline, so the
// generic name must never be called on the objects we watch.
export class Signals {
    _connections = [];

    on(source, name, callback) {
        if (!(source instanceof GObject.Object)) {
            // Shell's JavaScript EventEmitter (overview, extension manager).
            source.connectObject(name, callback, this);
            this._connections.push([source, null]);
            return;
        }
        this._connections.push([source, source.connect(name, callback)]);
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
