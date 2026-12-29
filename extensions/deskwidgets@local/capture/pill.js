import {onKey} from '../keys.js';
import Clutter from 'gi://Clutter';
import {autocomplete} from '../board/address.js';
import St from 'gi://St';
import {add, box, button, label} from '../dashboard/ui.js';
import {islandRect} from '../dashboard/growth.js';
import {falls} from '../host/falls.js';
import {capture} from './save.js';

export class Pill {
    constructor(host, clipboard) {
        const [left, , right, bottom] = islandRect(host.scale);
        const width = Math.min(560 * host.scale, host.primaryMonitor.width);
        const actor = this.actor = box(true, 'db-panel', {reactive: true, width,
            height: 96 * host.scale, x: Math.round((left + right - width) / 2), y: Math.round(bottom)});
        const input = this.input = new St.Entry({x_expand: true, can_focus: true, y_align: Clutter.ActorAlign.CENTER,
            hint_text: 'Inbox   ·   t task   ·   @repo task', style_class: 'db-editor'});
        const save = this.save = () => {
            const board = this.address.resolve();
            if (board === null) return;
            if (capture(host, board ? input.get_text().replace(/^@\S*/, '@' + board) : input.get_text()))
                host.dismiss();
            else
                input.hint_text = 'Check for changes on disk';
        };
        // Some input methods briefly reveal the last password character.
        // Suppress the text actor entirely while sharing, including preedit.
        const field = new St.Widget({layout_manager: new Clutter.BinLayout(), x_expand: true});
        this.dots = label('••••••', 'db-title');
        this.dots.x_align = Clutter.ActorAlign.CENTER;
        input.clutter_text.connect('text-changed', () => {
            this.dots.text = '•'.repeat(Math.min(24, input.get_text().length) || 6);
        });
        add(field, input, this.dots);
        this.address = autocomplete(host, input, n => actor.height = (96 + 49 * n) * host.scale);
        // A way out that never depends on the modal's event capture: Esc on the entry itself, and a close button.
        const cancel = button('×', () => host.guard(() => host.dismiss()), 'db-button');
        cancel.accessible_name = 'Close capture';
        add(actor, add(box(), label('CAPTURE', 'db-heading'), field, button('Save', save, 'db-button db-active'), cancel), this.address.list);
        input.clutter_text.connect('activate', () => host.guard(save));
        onKey(input.clutter_text, key => {
            if (key !== Clutter.KEY_Escape)
                return Clutter.EVENT_PROPAGATE;
            host.guard(() => host.dismiss());
            return Clutter.EVENT_STOP;
        });
        host.overlay.add_child(actor);
        this.mask(host.hidden);
        if (!falls(actor, true)) {
            actor.set_pivot_point(0.5, 0);
            actor.set_scale(0.35, 0.05);
            actor.ease({scale_x: 1, scale_y: 1, duration: 270, mode: Clutter.AnimationMode.EASE_OUT_BACK});
        }
        input.grab_key_focus();
        if (clipboard) {
            St.Clipboard.get_default().get_text(St.ClipboardType.CLIPBOARD, (_, value) => {
                if (host.pill === this && value && !input.get_text())
                    input.set_text(value.replace(/[\r\n]+/g, ' '));
            });
        }
    }
    mask(hidden) {
        this.input.opacity = hidden ? 0 : 255;
        this.input.clutter_text.opacity = hidden ? 0 : 255;
        this.dots.visible = hidden;
        this.address.update();
    }
}
