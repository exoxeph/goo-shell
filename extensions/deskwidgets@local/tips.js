// SPDX-License-Identifier: GPL-3.0-or-later
// A word or two under any icon-only button on the island and the top bar, so nobody has to guess what it does.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Signals} from './signals.js';

// names that are too long, or say less than a shorter word
const SHORT = {'Dashboard: notes and board': 'Notes & board', 'Code': 'GitHub'};

/** True when the button already shows words (the open tab, a tile with a title). */
function worded(actor) {
    if (!actor.visible)
        return false;
    if (actor instanceof St.Label)
        return actor.width > 0 && /\p{L}{2}/u.test(actor.text) && (actor.get_parent()?.width ?? 0) > 0;
    return actor.get_children().some(worded);
}

export function words(actor) {
    const name = actor.accessible_name?.trim();
    if (!name || worded(actor))
        return null;
    const short = SHORT[name] ?? name.split(/[,:]/)[0];
    return short.length <= 24 ? short : null;
}

export class Tips {
    signals = new Signals();

    constructor() {
        this.label = new St.Label({style_class: 'dw-tip', visible: false, reactive: false});
        Main.uiGroup.add_child(this.label);
        const island = () => Main.layoutManager.uiGroup.get_children().find(a => a.name === 'isleIsland');
        this.watched = new Map();
        const watch = actor => {
            if (!actor || this.watched.has(actor))
                return;
            // kept here, not in Signals: a destroyed island must be forgotten, not disconnected later
            this.watched.set(actor, [
                actor.connect('captured-event', (_, event) => {
                    this.event(event);
                    return Clutter.EVENT_PROPAGATE;
                }),
                actor.connect('destroy', () => this.watched.delete(actor)),
            ]);
        };
        watch(Main.panel);
        watch(island());
        // Isle may start after us
        this.signals.on(Main.layoutManager.uiGroup, 'child-added', () => watch(island()));
    }

    // Motion reaches the panel and the island from any button inside them (crossing events stop short).
    event(event) {
        const type = event.type();
        if (type === Clutter.EventType.BUTTON_PRESS || type === Clutter.EventType.TOUCH_BEGIN) {
            // stays hidden until the pointer moves on to another button
            this.cancel();
            return;
        }
        if (type !== Clutter.EventType.MOTION)
            return;
        let actor = global.stage.get_event_actor(event);
        while (actor && !(actor.accessible_name && actor.reactive))
            actor = actor.get_parent();
        if (actor === this.over)
            return;
        this.hide();
        if (!actor)
            return;
        this.over = actor;
        // leaving it, closing its page or destroying it takes the words away
        this.left = [
            actor.connect('notify::hover', () => !actor.hover && this.hide()),
            actor.connect('notify::mapped', () => !actor.mapped && this.hide()),
            actor.connect('destroy', () => {
                this.left = null;
                this.hide();
            }),
        ];
        this.timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 350, () => {
            this.timer = 0;
            this.show(actor);
            return GLib.SOURCE_REMOVE;
        });
    }

    show(actor) {
        const text = actor.mapped ? words(actor) : null;
        if (!text)
            return;
        this.label.text = text;
        this.label.show();
        Main.uiGroup.set_child_above_sibling(this.label, null);
        const [x, y] = actor.get_transformed_position();
        const [w, h] = actor.get_transformed_size();
        const [, wide] = this.label.get_preferred_width(-1);
        const [, tall] = this.label.get_preferred_height(-1);
        const left = Math.max(4, Math.min(global.stage.width - wide - 4, x + (w - wide) / 2));
        // below the button; above it for buttons at the bottom of the screen
        const below = y + h + 6;
        this.label.set_position(Math.round(left), Math.round(below + tall < global.stage.height ? below : y - tall - 6));
    }

    cancel() {
        if (this.timer)
            GLib.Source.remove(this.timer);
        this.timer = 0;
        this.label.hide();
    }

    hide() {
        this.cancel();
        for (const id of this.left ?? [])
            this.over.disconnect(id);
        this.left = this.over = null;
    }

    destroy() {
        this.hide();
        this.signals.clear();
        for (const [actor, ids] of this.watched)
            ids.forEach(id => actor.disconnect(id));
        this.watched.clear();
        this.label.destroy();
    }
}
