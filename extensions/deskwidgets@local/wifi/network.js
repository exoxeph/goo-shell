// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import NM from 'gi://NM';
import {Signals} from '../signals.js';
import {band} from './metrics.js';

export class Network {
    _signals = new Signals();
    _cancel = new Gio.Cancellable();

    constructor(changed) {
        this._changed = changed;
        NM.Client.new_async(this._cancel, (_, result) => {
            try {
                const client = NM.Client.new_finish(result);
                if (!this._cancel.is_cancelled()) {
                    this.client = client;
                    this._refresh();
                }
            } catch (error) {
                if (!this._cancel.is_cancelled())
                    console.warn(error.message);
            }
        });
    }

    _refresh() {
        this._signals.clear();
        const watch = (obj, ...props) => {
            for (const prop of props)
                this._signals.on(obj, 'notify::' + prop, () => this._refresh());
        };
        watch(this.client, 'devices', 'nm-running');
        const devices = this.client.get_devices().filter(d => d instanceof NM.DeviceWifi);
        for (const device of devices)
            watch(device, 'state', 'active-access-point');
        const device = devices.find(d => d.state === NM.DeviceState.ACTIVATED && d.active_access_point);
        if (!device) {
            this._changed(null);
            return;
        }
        watch(device, 'ip4-config', 'bitrate', 'interface');
        const ap = device.get_active_access_point();
        watch(ap, 'ssid', 'strength', 'frequency');
        const config = device.get_ip4_config();
        if (config)
            watch(config, 'gateway');
        const freq = ap.get_frequency();
        const bytes = ap.get_ssid()?.get_data();
        this._changed({
            iface: device.get_iface(), gateway: config?.get_gateway(),
            name: bytes ? NM.utils_ssid_to_utf8(bytes) : 'Wi-Fi',
            subtitle: band(freq) + ' GHz · channel ' + NM.utils_wifi_freq_to_channel(freq),
            signal: ap.get_strength(), bitrate: device.get_bitrate() / 1000,
        });
    }

    destroy() {
        this._cancel.cancel();
        this._signals.clear();
        this.client = null;
    }
}

// Skip AUTH as well as NO. The card must never initiate a password prompt.
export function canReset(client) {
    return client.get_permission_result(NM.ClientPermission.ENABLE_DISABLE_WIFI) ===
        NM.ClientPermissionResult.YES;
}

// Never cancel an in-flight off request without compensating for it.
// At teardown enqueue the restore on the same client, even before off replies.
export class RadioReset {
    constructor(client, done) {
        this._client = client;
        this._done = done;
        this._set(false);
    }

    _set(enabled) {
        this._client.dbus_set_property(NM.DBUS_PATH, NM.DBUS_INTERFACE, 'WirelessEnabled',
            new GLib.Variant('b', enabled), 5000, null, (client, result) => {
                try {
                    client.dbus_set_property_finish(result);
                    if (!this._done)
                        return;
                    if (enabled)
                        this._done();
                    else {
                        this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 2000, () => {
                            this._timer = 0;
                            this._restoring = true;
                            this._set(true);
                            return GLib.SOURCE_REMOVE;
                        });
                    }
                } catch (error) {
                    this._done?.(error.message);
                }
            });
    }

    destroy() {
        this._done = null;
        if (this._timer)
            GLib.Source.remove(this._timer);
        if (!this._restoring)
            this._set(true);
    }
}
