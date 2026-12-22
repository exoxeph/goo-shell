// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';

export class SpeedTest {
    _session = new Soup.Session({timeout: 30});
    _cancel = new Gio.Cancellable();

    async run() {
        const down = await this._measure('GET', '__down?bytes=25000000', 25000000);
        const up = await this._measure('POST', '__up', 10000000);
        return '↓ ' + down + ' Mb/s ↑ ' + up + ' Mb/s';
    }

    _measure(method, path, size) {
        const msg = Soup.Message.new(method, 'https://speed.cloudflare.com/' + path);
        msg.add_flags(Soup.MessageFlags.NO_REDIRECT);
        if (method === 'POST')
            msg.set_request_body_from_bytes('application/octet-stream', new GLib.Bytes(new Uint8Array(size)));
        return new Promise((resolve, reject) => {
            const start = GLib.get_monotonic_time();
            this._session.send_and_read_async(msg, GLib.PRIORITY_DEFAULT, this._cancel, (session, result) => {
                try {
                    const body = session.send_and_read_finish(result);
                    if (msg.status_code !== 200 || (method === 'GET' && body.get_size() !== size))
                        throw new Error('Unexpected speed test response');
                    resolve(Math.round(8 * size / (GLib.get_monotonic_time() - start)));
                } catch (error) {
                    reject(error);
                }
            });
        });
    }

    destroy() {
        this._cancel.cancel();
        this._session.abort();
    }
}
