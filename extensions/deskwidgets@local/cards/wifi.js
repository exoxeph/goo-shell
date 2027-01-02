// SPDX-License-Identifier: GPL-3.0-or-later
import GObject from 'gi://GObject';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Network, RadioReset, canReset} from '../wifi/network.js';
import {Sampler} from '../wifi/pinger.js';
import {SpeedTest} from '../wifi/speedtest.js';
import {appendSample, evaluate, verdict} from '../wifi/verdict.js';
import {FacedView} from './faced.js';
import {View} from './view.js';

let lastWarning = -Infinity;

export class Wifi {
    _router = [];
    _internet = [];
    _active = false;

    constructor(settings, dressed) {
        this._settings = settings;
        const does = [() => this._speed(), () => this._reset()];
        this.view = dressed ? new FacedView(dressed, ...does) : new View(...does);
        this.actor = this.view.actor;
        this._network = new Network(info => {
            if (!this._mock)
                this._change(info);
        });
        this._targetId = settings.connect('changed::ping-target', () => this._change(this._info, true));
        this._change(null, true);
    }

    _change(info, force = false) {
        const changed = force || ['iface', 'name', 'gateway'].some(k => this._info?.[k] !== info?.[k]);
        this._info = info;
        if (changed) {
            this._lastProbe = null;
            this._router = [];
            this._internet = [];
            this._restart();
        }
        this._diagnose(changed);
    }

    setActive(active) {
        if (this._active === active)
            return;
        this._active = active;
        // Time spent hidden (a window over the card, the screen locked) is not missing data: when checks resume,
        // carry on the line instead of leaving a hole for the minutes nobody was measuring.
        this._lastProbe = null;
        this._restart();
    }

    _restart() {
        this._sampler?.destroy();
        this._sampler = null;
        if (this._confirm) {
            GLib.Source.remove(this._confirm);
            this._confirm = 0;
        }
        if (this._mock)
            return;
        this.view.rates([0, 0]);
        if (!this._active)
            return;
        if (!this._info) {
            // A disconnect has no further probe rounds to confirm it.
            if (this.status?.state === 'Healthy') {
                this._confirm = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 10000, () => {
                    this._confirm = 0;
                    this._diagnose(true);
                    return GLib.SOURCE_REMOVE;
                });
            }
            return;
        }
        this._sampler = new Sampler(this._info, this._settings.get_string('ping-target'), (r, i) => {
            const now = GLib.get_monotonic_time();
            const elapsed = (now - (this._lastProbe ?? now)) / 1000000;
            this._lastProbe = now;
            this._router = appendSample(this._router, r, elapsed);
            this._internet = appendSample(this._internet, i, elapsed);
            this._diagnose(true);
        }, values => this.view.rates(values));
    }

    _diagnose(round) {
        const next = verdict(!!this._info, this._info?.signal, this._router, this._internet);
        const old = this.status;
        this.status = evaluate(old, next, round);
        const now = GLib.get_monotonic_time();
        if (!this._mock && !this._radio && old?.state === 'Healthy' && this.status.state !== 'Healthy' &&
            now - lastWarning >= 600000000 && this._settings.get_boolean('notify')) {
            lastWarning = now;
            Main.notify('Wi-Fi doctor · ' + this.status.state, this.status.message);
        }
        this._render();
    }

    _render() {
        this.view.update(this._info, this.status, this._router, this._internet, this._message);
    }

    injectSamples(router, internet, signal, bitrate) {
        this._mock = true;
        this._restart();
        this._info = signal == null ? null : {signal, bitrate, name: 'Goo-Lab 5G', subtitle: '5 GHz · channel 157'};
        this._router = router.slice(-60);
        this._internet = internet.slice(-60);
        // Fixtures represent a stable window, including the confirmation round.
        this._diagnose(true);
        this._diagnose(true);
        this.view.rates(this.status.blameCard ? [0.3, 0.1] : [12.4, 0.8]);
    }

    _flash(message, ms = 6000) {
        if (this._timer)
            GLib.Source.remove(this._timer);
        this._message = message;
        this._render();
        this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            this._timer = 0;
            this._message = null;
            this._render();
            return GLib.SOURCE_REMOVE;
        });
    }

    async _speed() {
        if (this._test) {
            this._test.destroy();
            return;
        }
        this.view.speed.label = 'Testing…';
        const test = this._test = new SpeedTest();
        try {
            const result = await test.run();
            if (this._test)
                this._flash(result, 30000);
        } catch (error) {
            if (this._test)
                this._flash('Speed test: ' + error.message);
        } finally {
            if (this._test) {
                this._test = null;
                this.view.speed.label = 'Speed test';
            }
        }
    }

    _reset() {
        if (this._radio)
            return;
        if (!this._network.client || this._mock)
            return this._flash('Wi-Fi reset unavailable.');
        if (!canReset(this._network.client))
            return this._flash('NetworkManager has not granted permission to reset Wi-Fi.');
        this.view.reset.label = 'Resetting…';
        this._radio = new RadioReset(this._network.client, error => {
            this._radio = null;
            this.view.reset.label = 'Reset Wi-Fi';
            if (error)
                this._flash(error);
        });
    }

    destroy() {
        GObject.signal_handler_disconnect(this._settings, this._targetId);
        this._radio?.destroy();
        this._network.destroy();
        if (this._confirm)
            GLib.Source.remove(this._confirm);
        this._sampler?.destroy();
        this._test?.destroy();
        this._test = null;
        if (this._timer)
            GLib.Source.remove(this._timer);
        this.actor.destroy();
    }
}
