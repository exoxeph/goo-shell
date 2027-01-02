// SPDX-License-Identifier: GPL-3.0-or-later
// The picker's row with the look of this wallpaper's widgets, pods and taskbar (skins.js).
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {ORIGINAL, SKINS} from './skins.js';

const {CENTER} = Clutter.ActorAlign;

export class LookRow {
    constructor(looks, guard) {
        this.looks = looks;
        this.actor = new St.BoxLayout({style_class: 'lk-row'});
        this.actor.add_child(new St.Label({text: 'Look', style_class: 'lk-label', y_align: CENTER}));
        this.chips = SKINS.map(([id, name]) => {
            const inside = new St.BoxLayout({style_class: 'lk-auto'});
            // a widget of that look, small
            inside.add_child(new St.Widget({style_class: `lk-widget lk-sample lk-${id}`, y_align: CENTER}));
            inside.add_child(new St.Label({text: name, y_align: CENTER}));
            const chip = new St.Button({style_class: 'lk-chip', can_focus: true, y_align: CENTER, child: inside, accessible_name: `Look ${name}`});
            chip.connect('clicked', () => guard(() => looks.setLook({skin: id})));
            this.actor.add_child(chip);
            return [id, chip];
        });
        this.actor.add_child(new St.Widget({x_expand: true}));
        const toggle = (text, act) => {
            const chip = new St.Button({label: text, style_class: 'lk-chip', can_focus: true, y_align: CENTER});
            chip.connect('clicked', () => guard(act));
            this.actor.add_child(chip);
            return chip;
        };
        this.quiet = toggle('Quiet icons', () => looks.setLook({quiet: !looks.chosen.quiet}));
        this.side = toggle('', () => looks.setLook({side: looks.chosen.side === 'right' ? 'left' : 'right'}));
        this.pods = toggle('Pods', () => looks.setLook({pods: !looks.chosen.pods}));
    }

    /** `filled`: the style of what is chosen. */
    paint(filled) {
        const {skin, pods, side, quiet} = this.looks.chosen, runs = uuid => Main.extensionManager.lookup(uuid)?.state === 1, there = runs('deskpods@local');
        for (const [id, chip] of this.chips) {
            chip.style_class = `lk-chip${id === skin ? ' lk-on' : ''}`;
            chip.style = id === skin ? filled : '';
        }
        this.pods.visible = there;
        this.quiet.visible = runs('blobbar@local');
        for (const [chip, on] of [[this.pods, pods], [this.quiet, quiet]]) {
            chip.style_class = `lk-chip${on ? ' lk-on' : ''}`;
            chip.style = on ? filled : '';
        }
        // Original's pods are drawn for the left edge
        this.side.visible = there && pods && skin !== ORIGINAL;
        this.side.label = side === 'right' ? 'On the right' : 'On the left';
    }
}
