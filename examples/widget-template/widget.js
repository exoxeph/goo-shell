// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import St from 'gi://St';

export function create({width, size, settings}) {
    const vertical = 'orientation' in St.BoxLayout.prototype
        ? {orientation: Clutter.Orientation.VERTICAL} : {vertical: true};
    const actor = new St.BoxLayout({...vertical, reactive: true, style_class: 'dw-card'});
    if (size !== 'small' && settings['show-icon'])
        actor.add_child(new St.Icon({icon_name: 'starred-symbolic', style_class: 'dw-icon'}));
    actor.add_child(new St.Label({text: settings.message, style_class: 'dw-name'}));
    if (size === 'large')
        actor.add_child(new St.Label({text: 'Welcome back', style_class: 'dw-subtitle'}));
    return {
        actor, width,
        setActive(_active) {}, // No background work in this example.
        destroy() { actor.destroy(); },
    };
}
