// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as SystemActions from 'resource:///org/gnome/shell/misc/systemActions.js';
import {current} from './signals.js';

const item = indicator => current(current(indicator)?.quickSettingsItems?.[0]);
const properties = (source, ...names) => names.map(name => [source, 'notify::' + name]);

function toggle(source, change, subtitle = false) {
    const names = ['visible', 'reactive', 'checked'];
    if (subtitle)
        names.push('subtitle');
    return {
        signals: properties(source, ...names),
        read: () => ({
            enabled: Boolean(source?.visible && source.reactive),
            value: source?.checked ?? null,
            detail: subtitle && source?.checked ? source.subtitle : null,
        }),
        change,
    };
}

function power(source) {
    const proxy = source?._proxy;
    const order = ['power-saver', 'balanced', 'performance'];
    const profiles = () => order.filter(name =>
        proxy?.Profiles?.some(entry => entry.Profile.unpack() === name));
    return {
        signals: [...properties(source, 'visible', 'subtitle'), [proxy, 'g-properties-changed']],
        read: () => ({
            enabled: Boolean(source?.visible && profiles().length > 1),
            value: proxy?.ActiveProfile ?? null,
            detail: source?.subtitle,
        }),
        change() {
            const list = profiles();
            if (list.length > 1)
                proxy.ActiveProfile = list[(list.indexOf(proxy.ActiveProfile) + 1) % list.length];
        },
    };
}

function level(source, volume) {
    const slider = current(source?.slider);
    const signals = [...properties(source, 'visible'), ...properties(slider, 'value', 'maximum-value')];
    if (volume)
        signals.push([source, 'stream-updated']);
    return {
        signals,
        read() {
            const brightness = source?._proxy?.Brightness;
            const available = volume ? source?.stream :
                source?._manager?.globalScale ?? (Number.isInteger(brightness) && brightness >= 0);
            return {
                enabled: Boolean(slider && source.visible && available),
                value: slider?.value ?? 0,
                maximum: slider?.maximum_value ?? 1,
            };
        },
        drag: volume && slider ? event => slider.emit(event) : null,
        change: value => (slider.value = value),
    };
}

// Keep the real Quick Settings actors where Shell expects them. The same
// slider handlers do the volume conversion, unmuting and brightness writes.
export function models() {
    const qs = Main.sessionMode.isLocked ? null : current(Main.panel.statusArea.quickSettings);
    const wifi = current(current(qs?._network)?._wirelessToggle);
    const bluetooth = item(qs?._bluetooth);
    const airplane = item(qs?._rfkill);
    const input = item(qs?._volumeInput);
    const night = item(qs?._nightLight);
    const banners = new Gio.Settings({schema_id: 'org.gnome.desktop.notifications'});
    const key = 'show-banners';
    return {
        wifi: toggle(wifi, () => wifi.activate(), true),
        bluetooth: toggle(bluetooth, () => bluetooth.emit('clicked', 1), true),
        power: power(item(qs?._powerProfiles)),
        dnd: {
            signals: [[banners, 'changed::show-banners'], [banners, 'writable-changed::show-banners']],
            read: () => ({enabled: banners.is_writable(key), value: !banners.get_boolean(key)}),
            change: () => banners.set_boolean(key, !banners.get_boolean(key)),
        },
        microphone: {
            signals: [[input, 'stream-updated']],
            read: () => ({
                enabled: Boolean(input?.stream),
                value: input?.stream ? !input.stream.is_muted : null,
                detail: input?.stream?.is_muted ? 'Muted' : 'Live',
            }),
            change: () => input.emit('icon-clicked'),
        },
        airplane: toggle(airplane, () => airplane.emit('clicked', 1)),
        nightLight: toggle(night, () => (night.checked = !night.checked)),
        volume: level(item(qs?._volumeOutput), true),
        brightness: level(item(qs?._brightness), false),
    };
}

export function sessionActions(close) {
    const system = SystemActions.getDefault();
    function action(property, run) {
        return {
            signals: properties(system, property),
            read: () => ({enabled: Boolean(system[property.replaceAll('-', '_')])}),
            change() {
                close();
                run();
            },
        };
    }
    return [
        ['Lock', 'system-lock-screen', action('can-lock-screen', () => Main.screenShield.lock(true))],
        ['Log out', 'system-log-out', action('can-logout', () => system.activateLogout())],
        ['Restart', 'system-reboot', action('can-restart', () => system.activateRestart())],
        ['Power off', 'system-shutdown', action('can-power-off', () => system.activatePowerOff())],
    ];
}

export function state() {
    const result = {};
    for (const [key, model] of Object.entries(models())) {
        try {
            const {enabled, value, detail} = model.read();
            result[key] = enabled ? value : null;
            if (key === 'wifi' || key === 'bluetooth')
                result[key + 'Name'] = enabled ? detail || null : null;
        } catch {
            result[key] = null;
        }
    }
    return result;
}
