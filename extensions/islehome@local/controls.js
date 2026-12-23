// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Slider} from 'resource:///org/gnome/shell/ui/slider.js';
import {box, card, center, icon, label} from './widgets.js';
import {models, sessionActions} from './models.js';
import {Surface, place} from './panel.js';
import {appearance} from './appearance.js';
import {Signals, current} from './signals.js';

// A missing radio or a changed Shell object affects just its own button.
function bind(name, actor, key, paint, signal) {
    let model = null;
    const connections = new Signals(() => {
        // The slider and its parent can go in either order. Silence all
        // callbacks now, but keep watching the other sources for destroy.
        dragging = false;
        model = null;
    });
    let painting = false;
    let failed = false;
    let dragging = false;
    function stop() {
        const previous = model;
        model = null;
        connections.clear();
        if (dragging) {
            dragging = false;
            previous.drag('drag-end');
        }
    }
    function guard(fn) {
        if (failed || !model || !current(actor))
            return;
        try {
            fn();
        } catch (error) {
            failed = true;
            stop();
            actor.reactive = actor.can_focus = false;
            actor.opacity = 95;
            console.warn(`islehome: ${name} unavailable (${error.message})`);
        }
    }
    function refresh() {
        guard(() => {
            const data = model.read();
            actor.reactive = actor.can_focus = data.enabled;
            actor.opacity = data.enabled ? 255 : 115;
            painting = true;
            paint(data);
            painting = false;
        });
    }
    return {
        start(sources) {
            model = typeof key === 'string' ? sources[key] : key;
            guard(() => {
                for (const [source, event] of model.signals) {
                    if (source)
                        connections.connect(source, event, refresh);
                }
                if (model.drag) {
                    // Shell holds back the volume feedback sound until release.
                    for (const event of ['drag-begin', 'drag-end']) {
                        connections.connect(actor, event, () => guard(() => {
                            dragging = event === 'drag-begin';
                            model.drag(event);
                        }));
                    }
                }
                connections.connect(actor, signal, () => guard(() => {
                    if (!painting && actor.reactive && model.read().enabled)
                        model.change(signal === 'clicked' ? undefined : actor.value);
                }));
                refresh();
            });
        },
        stop, refresh,
    };
}

function tile(row, parts, title, symbol, model, compact = false) {
    const image = icon(symbol + '-symbolic');
    const inner = compact ? image : box('ih-inner');
    let sub;
    if (!compact) {
        const lines = box('', true);
        lines.y_align = center;
        lines.add_child(label(title, 'ih-title'));
        sub = label('—', 'ih-detail');
        lines.add_child(sub);
        image.add_style_class_name('ih-badge');
        inner.add_child(image);
        inner.add_child(lines);
    }
    const button = new St.Button({
        style_class: compact ? 'ih-action' : 'ih-tile',
        child: inner, accessible_name: title, x_expand: true, y_expand: true,
    });
    row.add_child(button);
    parts.push(bind(title, button, model, ({enabled, value, detail}) => {
        if (compact) {
            if (typeof value === 'boolean')
                button.checked = enabled && value;
            return;
        }
        if (title === 'Microphone')
            image.icon_name = value ? 'audio-input-microphone-symbolic' : 'microphone-sensitivity-muted-symbolic';
        if (title === 'Power mode' && value)
            image.icon_name = 'power-profile-' + value + '-symbolic';
        button.checked = enabled && Boolean(value) && value !== 'balanced';
        sub.text = enabled ? detail || (value ? 'On' : 'Off') : 'Unavailable';
        button.accessible_name = title + ', ' + sub.text;
    }, 'clicked'));
    return button;
}

function level(row, parts, name, symbol, model) {
    const group = box('ih-inner');
    group.add_child(icon(symbol + '-symbolic', 15));
    const slider = new Slider(0);
    slider.accessible_name = name;
    slider.y_align = center;
    slider.add_style_class_name('ih-slider');
    group.add_child(slider);
    row.add_child(group);
    parts.push(bind(name, slider, model, ({maximum, value}) => {
        slider.maximum_value = maximum;
        slider.value = value;
        group.opacity = slider.reactive ? 255 : 130;
    }, 'notify::value'));
}

// Keep the tiles, but look up Shell's current items each time Home opens.
function liveCard(name, body, parts) {
    let live = false;
    function stop() {
        live = false;
        for (const part of parts)
            part.stop();
    }
    function start() {
        const sources = models();
        live = true;
        for (const part of parts)
            part.start(sources);
    }
    const entry = card(name, body, [{
        start, stop,
        refresh: () => parts.forEach(part => part.refresh()),
    }]);
    entry.rebind = () => {
        if (live) {
            stop();
            start();
        }
    };
    return entry;
}

function pill(parts, name, symbol, key) {
    const group = new St.Widget({layout_manager: new Clutter.BinLayout()});
    const slider = new Slider(0);
    slider.accessible_name = name;
    slider.add_style_class_name('ih-pill');
    slider.y_expand = true;
    group.add_child(slider);
    const overlay = box('ih-pill-overlay');
    const percent = label('—', 'ih-percent');
    const image = icon(symbol + '-symbolic', 17);
    overlay.add_child(image);
    overlay.add_child(new St.Widget({x_expand: true}));
    overlay.add_child(percent);
    group.add_child(overlay);
    parts.push(bind(name, slider, key, ({maximum, value, enabled}) => {
        slider.maximum_value = maximum;
        slider.value = value;
        percent.text = enabled ? Math.round(value * 100) + '%' : '—';
        if (key === 'volume')
            image.icon_name = value ? 'audio-volume-high-symbolic' : 'audio-volume-muted-symbolic';
        overlay.opacity = enabled ? 255 : 145;
    }, 'notify::value'));
    return group;
}

function centreControls(px, settings, collapse) {
    const parts = [];
    const rows = [box('ih-row'), box('ih-row'), box('ih-row')];
    tile(rows[0], parts, 'Wi-Fi', 'network-wireless', 'wifi');
    tile(rows[0], parts, 'Bluetooth', 'bluetooth-active', 'bluetooth');
    tile(rows[1], parts, 'Power mode', 'power-profile-balanced', 'power');
    tile(rows[1], parts, 'Focus', 'notifications-disabled', 'dnd');
    tile(rows[2], parts, 'Microphone', 'audio-input-microphone', 'microphone');
    tile(rows[2], parts, 'Airplane', 'airplane-mode', 'airplane');
    const volume = pill(parts, 'Volume', 'audio-volume-high', 'volume');
    const brightness = pill(parts, 'Brightness', 'display-brightness', 'brightness');
    const style = appearance(settings, collapse);
    const body = new Surface((width, height) => {
        const gap = Math.min(Math.round(px(16)), Math.floor(height / 22));
        const small = Math.round(gap * 0.65);
        const slider = Math.min(Math.round(px(48)), Math.floor(height / 10));
        const bottom = Math.round(height * 0.35);
        const top = height - bottom - 3 * gap - 2 * slider;
        const inside = top - 2 * small;
        rows.forEach((row, i) => {
            const start = Math.round(i * inside / 3);
            place(row, 0, start + i * small, width, Math.round((i + 1) * inside / 3) - start);
        });
        place(volume, 0, top + gap, width, slider);
        place(brightness, 0, top + 2 * gap + slider, width, slider);
        place(style.button, 0, height - bottom, width, bottom);
    });
    for (const child of [...rows, volume, brightness, style.button])
        body.add_child(child);
    const entry = liveCard('controls', body, parts);
    const start = entry.start;
    entry.start = () => {
        start();
        style.refresh();
    };
    entry.actor.style_class = 'ih-controls';
    return entry;
}

export function controls(px = null, settings = null, collapse = null) {
    if (px)
        return centreControls(px, settings, collapse);
    const parts = [];
    const body = box('ih-stack', true);
    const first = box('ih-row');
    const second = box('ih-row');
    const sliders = box('ih-levels');
    for (const row of [first, second, sliders])
        body.add_child(row);
    tile(first, parts, 'Wi-Fi', 'network-wireless', 'wifi');
    tile(first, parts, 'Bluetooth', 'bluetooth-active', 'bluetooth');
    tile(first, parts, 'Power mode', 'power-profile-balanced', 'power');
    tile(second, parts, 'Do Not Disturb', 'notifications-disabled', 'dnd');
    tile(second, parts, 'Microphone', 'audio-input-microphone', 'microphone');
    tile(second, parts, 'Airplane mode', 'airplane-mode', 'airplane');
    level(sliders, parts, 'Volume', 'audio-volume-high', 'volume');
    level(sliders, parts, 'Brightness', 'display-brightness', 'brightness');
    return liveCard('controls', body, parts);
}

export function actions(close, strip = false) {
    if (strip) {
        const row = box('ih-row');
        const parts = [];
        const buttons = sessionActions(close);
        buttons.splice(1, 0, ['Night Light', 'night-light', 'nightLight']);
        for (const [title, symbol, key] of buttons)
            tile(row, parts, title, symbol, key, true);
        // Wallpaper & feel: the picker pours out of the island (deskwidgets@local), when it is running
        const looks = () => Main.extensionManager.lookup('deskwidgets@local')?.stateObj?.looks ?? null;
        const wallpaper = new St.Button({style_class: 'ih-action', child: icon('preferences-desktop-wallpaper-symbolic'),
            accessible_name: 'Wallpaper & feel', x_expand: true, y_expand: true, visible: !!looks()});
        wallpaper.connect('clicked', () => {
            close();
            // once Isle has let go of the keyboard
            GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
                try {
                    looks()?.picker.open();
                } catch (error) {
                    console.warn('islehome: wallpaper picker unavailable (' + error.message + ')');
                }
                return GLib.SOURCE_REMOVE;
            });
        });
        row.add_child(wallpaper);
        const entry = liveCard('actions', row, parts);
        const start = entry.start;
        entry.start = () => {
            wallpaper.visible = !!looks();
            start();
        };
        entry.actor.style_class = 'ih-strip';
        return entry;
    }
    const parts = [];
    const body = box('ih-stack', true);
    const row = box('ih-row');
    const caption = label('Actions', 'isle-home-caption-label');
    body.add_child(caption);
    tile(body, parts, 'Night Light', 'night-light', 'nightLight');
    body.add_child(row);
    for (const [title, symbol, model] of sessionActions(close)) {
        const button = tile(row, parts, title, symbol, model, true);
        button.connect('notify::hover', () => {
            caption.text = button.hover ? title : 'Actions';
        });
        button.connect('key-focus-in', () => (caption.text = title));
        button.connect('key-focus-out', () => (caption.text = 'Actions'));
    }
    return liveCard('actions', body, parts);
}
