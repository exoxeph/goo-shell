// SPDX-License-Identifier: GPL-3.0-or-later
// Keys a text field must leave to us (Enter in a checklist, Esc). GNOME 51's text fields act on a key before the
// 'key-press-event' signal hears of it; its own kind of key handler, asked on the way down to the field, comes first.
import Clutter from 'gi://Clutter';

const state = keys => keys.get_state().slice(1).reduce((all, some) => all | some, 0);   // pressed, latched, locked

/** Runs `handler(symbol, modifiers)` for each key pressed in `field` (a Clutter.Text); true keeps the key from it. */
export function onKey(field, handler) {
    if (!Clutter.KeyController)
        return field.connect('key-press-event', (_, event) => !!handler(event.get_key_symbol(), event.get_state()));
    const keys = new Clutter.KeyController();
    keys.connect('key-press', () => !!handler(keys.get_key()[1], state(keys)));
    field.add_action_full('goo-keys-' + field.get_actions().length, Clutter.EventPhase.CAPTURE, keys);
    return 0;
}
