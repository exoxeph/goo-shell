// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {VERTICAL} from '../box.js';
import {ink} from '../dashboard/tone.js';
import {Signals} from '../signals.js';
import {iconFor} from './catalog.js';
import {blank} from './kit.js';

export function row(parent, vertical = false, style_class = 'dw-strip') {
    const child = new St.BoxLayout({style_class, ...(vertical && VERTICAL)});
    parent.add_child(child);
    return child;
}

export function text(parent, value, style_class = 'dw-detail') {
    const label = new St.Label({text: value, style_class, y_align: Clutter.ActorAlign.CENTER});
    parent.add_child(label);
    return label;
}

export function action(parent, title, callback, icon = null) {
    const button = new St.Button({accessible_name: title, can_focus: true, style_class: 'dw-action',
        ...(icon ? {child: new St.Icon({icon_name: icon, icon_size: 20})} : {label: title})});
    button.connect('clicked', callback);
    parent.add_child(button);
    return button;
}

// A scope lasts exactly one visible interval. Late replies can't update a resumed card.
export function starter(context, start) {
    const {entry, size, width, kit, face} = context;
    let actor, header, body, sheet;
    if (face) {
        ({actor, sheet, body} = blank(kit));
    } else {
        actor = new St.BoxLayout({...VERTICAL, reactive: true, style_class: 'dw-card dw-starter dw-' + size});
        header = row(actor, false, 'dw-caption');
        header.add_child(iconFor(entry, 22));
        text(header, entry.name.toUpperCase(), 'dw-heading').x_expand = true;
        body = row(actor, true, 'dw-body');
    }
    const small = size === 'small';
    const large = size === 'large';
    let scope;
    function stop() {
        const old = scope;
        scope = null;
        for (const fn of old?.cleanup.reverse() ?? []) {
            try { fn(); } catch { console.warn('Widget cleanup failed'); }
        }
    }
    const card = {
        actor, width, body, sheet,
        setAccent(color) {
            if (header) {
                header.style = ink('color: ' + color + ';');
            } else if (scope) {
                // a face is built in its colours
                card.setActive(false);
                card.setActive(true);
            }
        },
        setActive(active) {
            if (active === !!scope)
                return;
            if (!active)
                return stop();
            const current = scope = {cleanup: []};
            const signals = new Signals();
            const end = fn => current.cleanup.push(fn);
            end(() => signals.clear());
            const guard = fn => (...args) => {
                if (current !== scope)
                    return;
                try { return fn(...args); } catch { context.fail(); }
            };
            const watch = (object, name, fn) => signals.on(object, name, guard(fn));
            const after = (ms, fn) => {
                const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, Math.max(1, ms), () => {
                    timers.delete(id);
                    guard(fn)();
                    return GLib.SOURCE_REMOVE;
                });
                timers.add(id);
            };
            const timers = new Set();
            end(() => timers.forEach(id => GLib.Source.remove(id)));
            const clear = () => body.destroy_all_children();
            const empty = message => {
                clear();
                if (face) {
                    kit.text(body, message, {color: 'mid', wrap: true, x_expand: true, y_expand: true, style: 'padding: 16px 18px; text-align: center;'});
                    return;
                }
                const line = text(body, message);
                line.clutter_text.line_wrap = true;
            };
            clear();
            start({...context, actor, body, header, small, large, watch, after, end, guard, clear, empty});
        },
        destroy() { stop(); actor.destroy(); },
    };
    return card;
}

export function provider(ctx, uuid, subscribe) {
    let release;
    function bind() {
        release?.();
        release = subscribe(Main.extensionManager.lookup(uuid)?.stateObj);
    }
    ctx.watch(Main.extensionManager, 'extension-state-changed', (_, ext) => {
        if (ext.uuid === uuid)
            bind();
    });
    ctx.end(() => release?.());
    bind();
}
