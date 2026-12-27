// Isle keeps the clipboard history (its page, Super+V, pins, Clear all, password secrets, hiding while
// you share). This only adds to it, while it runs: save an item to a note or card, pause for an hour,
// and a swatch for colour codes. Isle's files are never edited, and everything is put back on disable.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {makeCard, saveNote, widgets} from './desk.js';

const ISLE = 'isle@zickrian.github.io';
const PAUSE_S = 3600;
const COLOUR = /^\s*(#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})|rgba?\(\s*[\d.]+\s*(?:,\s*[\d.]+\s*){2,3}\))\s*$/i;

export const colourOf = item => item.kind === 'text' ? item.preview.match(COLOUR)?.[1] ?? null : null;

export class Clips {
    constructor(settings) {
        this._settings = settings;
        this._hooked = null;
        this._idle = this._retry = this._timer = this._tries = 0;
        this._manager = Main.extensionManager.connect('extension-state-changed', (_, extension) => {
            if (extension.uuid === ISLE)
                this._queue();
        });
        const group = Main.layoutManager.uiGroup;
        const added = ['child-added', 'actor-added'].find(name => GObject.signal_lookup(name, group.constructor.$gtype));
        this._added = added ? group.connect(added, (_, actor) => {
            if (actor.name === 'isleIsland')
                this._queue();
        }) : 0;
        this._changed = settings.connect('changed::clip-paused-until', () => this._sync());
        this._queue();
    }

    get pausedFor() {
        return Math.max(0, this._settings.get_int64('clip-paused-until') - Math.floor(Date.now() / 1000));
    }

    /** The island's clipboard history, held open for the arrows and Enter. */
    show() {
        const controller = Main.extensionManager.lookup(ISLE)?.stateObj?._controller;
        if (typeof controller?._toggleFromKeyboard !== 'function')
            return false;
        controller._toggleFromKeyboard('clipboard');
        return true;
    }

    /** true when the history really is being held back (or let go) now. */
    pause(on) {
        if (on && !this._hooked)
            this._attach();
        if (on && !this._hooked)
            return false;
        this._settings.set_int64('clip-paused-until', on ? Math.floor(Date.now() / 1000) + PAUSE_S : 0);
        return true;
    }

    _queue() {
        this._tries = 0;
        if (this._idle)
            return;
        this._idle = GLib.idle_add(GLib.PRIORITY_LOW, () => {
            this._idle = 0;
            this._attach();
            return GLib.SOURCE_REMOVE;
        });
    }

    // Isle builds over several turns, so a missing piece is looked for again for a little while.
    _again() {
        if (this._retry || this._tries++ >= 20)
            return;
        this._retry = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, 1, () => {
            this._retry = 0;
            this._attach();
            return GLib.SOURCE_REMOVE;
        });
    }

    _attach() {
        const controller = Main.extensionManager.lookup(ISLE)?.stateObj?._controller;
        const history = controller?._clipboard;
        const shelf = controller?._shelf;
        const clips = shelf?._clips;
        if (this._hooked && this._hooked.clips === clips && this._hooked.history === history)
            return;
        this._detach();
        if (!controller)
            return;
        if (controller._building || !history || !clips) {
            this._again();
            return;
        }
        if (typeof history._onCopied !== 'function' || typeof clips._actions !== 'function' ||
            typeof clips._body !== 'function' || typeof clips._filter !== 'function' || !clips._cards ||
            !shelf._clipboardControls || !shelf._clear) {
            console.warn('goo-shell: Isle changed, leaving its clipboard as it is');
            return;
        }
        const hooked = this._hooked = {history, clips, shelf};

        // The pause: Isle never sees the copy, so nothing is kept. Its own switch is left alone.
        const copied = history._onCopied;
        history._onCopied = () => {
            if (this.pausedFor > 0) {
                history._ownCopy = false;
                history._lastText = null;
            } else {
                copied.call(history);
            }
        };

        clips._actions = (item, card) => {
            const actions = Object.getPrototypeOf(clips)._actions.call(clips, item, card);
            if (widgets()) {
                const size = actions.get_first_child()?.child?.icon_size || 11;
                actions.insert_child_at_index(this._button('document-new-symbolic', 'Save to notes', size,
                    () => this._save(item, saveNote, 'Saved to notes')), 1);
                actions.insert_child_at_index(this._button('view-grid-symbolic', 'Make a board card', size,
                    () => this._save(item, makeCard, 'Card in Inbox')), 2);
            }
            // Five buttons reach the age in the corner: the header steps aside while they show.
            const header = card.get_last_child();
            if (header && widgets()) {
                card.connect('notify::hover', () =>
                    header.ease({opacity: card.hover ? 0 : 255, duration: 120}));
            }
            return actions;
        };
        clips._body = item => {
            const body = Object.getPrototypeOf(clips)._body.call(clips, item);
            const colour = colourOf(item);
            if (colour) {
                body.insert_child_at_index(new St.Widget({style_class: 'goo-swatch', x_expand: true,
                    style: `background-color: ${colour};`}), 0);
            }
            return body;
        };

        hooked.button = new St.Button({style_class: 'isle-button isle-button-round isle-button-small',
            can_focus: true, y_align: Clutter.ActorAlign.CENTER,
            child: new St.Icon({icon_size: 13})});
        hooked.button.connect('clicked', () => this.pause(this.pausedFor === 0));
        shelf._clipboardControls.insert_child_below(hooked.button, shelf._clear);
        // The page goes when Isle rebuilds; find the new one.
        hooked.gone = clips.connect('destroy', () => {
            if (this._hooked === hooked) {
                delete history._onCopied;
                this._hooked = null;
            }
            this._queue();
        });
        this._redraw(clips);
        this._sync();
    }

    _button(icon, name, size, clicked) {
        const button = new St.Button({style_class: 'isle-button isle-clip-action', can_focus: true,
            accessible_name: name, child: new St.Icon({icon_name: icon, icon_size: size})});
        button.connect('clicked', clicked);
        return button;
    }

    async _save(item, save, said) {
        const {clips, history} = this._hooked;
        try {
            let value;
            if (item.kind === 'image') {
                value = {image: item.image};
            } else if (item.kind === 'files') {
                value = {text: item.uris.join('\n')};
            } else {
                const [text] = await history._daemon.call('clipboard', 'GetText', item.id) ?? [];
                if (text === undefined)
                    throw Error('that copy is gone');
                value = {text};
            }
            await save(value);
            if (this._hooked?.clips === clips)
                clips.flash(item, 'isle-check-symbolic', said);
        } catch (error) {
            console.warn(`goo-shell: could not save a copy: ${error.message}`);
            if (this._hooked?.clips === clips)
                clips.flash(item, 'isle-close-symbolic', 'Not saved');
        }
    }

    _redraw(clips) {
        for (const card of clips._cards.values())
            card.destroy();
        clips._cards.clear();
        clips._filter();
    }

    _sync() {
        if (this._timer)
            GLib.source_remove(this._timer);
        this._timer = 0;
        const left = this.pausedFor;
        const button = this._hooked?.button;
        if (button) {
            button.child.icon_name = left ? 'media-playback-start-symbolic' : 'media-playback-pause-symbolic';
            button.accessible_name = left ? 'Keep clipboard history again' : 'Pause clipboard history for an hour';
            button[left ? 'add_style_class_name' : 'remove_style_class_name']('goo-paused');
        }
        if (left) {
            this._timer = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, Math.min(left, 60) + 1, () => {
                this._timer = 0;
                this._sync();
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    _detach() {
        const hooked = this._hooked;
        this._hooked = null;
        if (!hooked)
            return;
        const {history, clips, button, gone} = hooked;
        delete history._onCopied;
        try {
            clips.disconnect(gone);
            delete clips._actions;
            delete clips._body;
            button.destroy();
            this._redraw(clips);
        } catch (error) {
            console.debug(`goo-shell: Isle's clipboard page was already gone: ${error.message}`);
        }
    }

    destroy() {
        Main.extensionManager.disconnect(this._manager);
        if (this._added)
            Main.layoutManager.uiGroup.disconnect(this._added);
        this._settings.disconnect(this._changed);
        for (const id of [this._idle, this._retry, this._timer]) {
            if (id)
                GLib.source_remove(id);
        }
        this._idle = this._retry = this._timer = 0;
        this._detach();
    }
}
