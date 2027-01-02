// SPDX-License-Identifier: GPL-3.0-or-later
// The picker's row that puts the widgets in order (host/order.js).
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import {PLANS} from '../host/arrange.js';

const {CENTER} = Clutter.ActorAlign;

export class OrderRow {
    constructor(order, guard, repaint) {
        this.order = order;
        this.actor = new St.BoxLayout({style_class: 'lk-row'});
        const label = (text, style) => {
            const actor = new St.Label({text, style_class: style, y_align: CENTER});
            this.actor.add_child(actor);
            return actor;
        };
        const chip = (text, act) => {
            const actor = new St.Button({label: text, style_class: 'lk-chip', can_focus: true, y_align: CENTER});
            actor.connect('clicked', () => guard(act));
            this.actor.add_child(actor);
            return actor;
        };
        label('Arrange', 'lk-label');
        this.plans = PLANS.map(([id, name]) => [id, chip(name, () => order.run(id).then(repaint).catch(e => console.warn(`deskwidgets: ${e.message}`)))]);
        this.undo = chip('Undo', () => {
            order.undo();
            repaint();
        });
        this.undo.add_style_class_name('lk-quiet');
        this.left = label('', 'lk-label');
        this.actor.add_child(new St.Widget({x_expand: true}));
        this.away = chip('Tidy away', () => {
            order.tidy();
            repaint();
        });
    }

    /** `filled`: the style of what is chosen. */
    paint(filled) {
        const {order} = this;
        for (const [id, chip] of this.plans)
            chip.visible = order.fits(id);
        this.undo.visible = order.undoable;
        this.left.text = order.undoable && order.left ? `${order.left} found no room` : '';
        this.away.style_class = `lk-chip${order.away ? ' lk-on' : ''}`;
        this.away.style = order.away ? filled : '';
        this.away.label = order.away ? 'Bring back' : 'Tidy away';
    }
}
