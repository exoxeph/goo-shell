// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {counters, latency, rates} from './metrics.js';

export class Sampler {
    _jobs = new Set();
    _cancel = new Gio.Cancellable();
    _file = Gio.File.new_for_path('/proc/net/dev');

    constructor(info, target, sample, traffic) {
        this._info = info;
        this._target = target;
        this._sample = sample;
        this._traffic = traffic;
        this._readCounters();
        this._probe();
        this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 2000, () => {
            this._readCounters();
            return GLib.SOURCE_CONTINUE;
        });
        this._pingTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 10000, () => {
            if (!this._jobs.size)
                this._probe();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _readCounters() {
        if (!this._reading) {
            this._reading = true;
            this._file.load_contents_async(this._cancel, (file, result) => {
                this._reading = false;
                try {
                    const [, data] = file.load_contents_finish(result);
                    if (this._cancel.is_cancelled())
                        return;
                    const bytes = counters(new TextDecoder().decode(data), this._info.iface);
                    const now = GLib.get_monotonic_time();
                    if (bytes && this._last && now > this._time)
                        this._traffic(rates(this._last, bytes, now - this._time));
                    this._time = now;
                    this._last = bytes;
                } catch {
                    this._last = null;
                }
            });
        }
    }

    async _probe() {
        const gateway = this._info.gateway;
        const router = gateway ? this._ping(gateway) : undefined;
        const internet = this._target === gateway ? router : this._ping(this._target);
        const pair = await Promise.all([router, internet]);
        if (!this._cancel.is_cancelled())
            this._sample(...pair);
    }

    _ping(host) {
        if (!/^[a-z0-9:][a-z0-9.:-]{0,252}$/i.test(host))
            return undefined;
        const launcher = new Gio.SubprocessLauncher({
            // without INHERIT_FDS GLib copies the whole desktop for each ping: 25 ms and more in which nothing moves
            flags: Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE | Gio.SubprocessFlags.INHERIT_FDS,
        });
        launcher.setenv('LC_ALL', 'C', true);
        let job;
        try {
            job = launcher.spawnv(['ping', '-n', '-c', '1', '-W', '2', host]);
        } catch {
            return undefined;
        }
        this._jobs.add(job);
        return new Promise(resolve => {
            job.communicate_utf8_async(null, this._cancel, (proc, result) => {
                this._jobs.delete(proc);
                try {
                    resolve(latency(proc.communicate_utf8_finish(result)[1]));
                } catch {
                    resolve(null);
                }
            });
        });
    }

    destroy() {
        GLib.Source.remove(this._timer);
        GLib.Source.remove(this._pingTimer);
        for (const proc of this._jobs)
            proc.force_exit();
        this._cancel.cancel();
    }
}
