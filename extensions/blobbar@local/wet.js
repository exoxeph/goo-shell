// The taskbar's side of Venom's previews, which parasite draws (venom/preview.js there): asked for at each opening, told where
// things are, and gone again when it says so. Without parasite, or in Lite, the previews grow on their tendrils as before.
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {rectOf} from './measure.js';

export class Wet {
    /** `panel()`: where the goo around the previews is to be, [x1, y1, x2, y2], or null; `again`: the bar draws them itself now. */
    constructor(bar, panel, again) {
        Object.assign(this, {bar, panel, again});
        /** Whether these previews are Venom's, until the next opening. */
        this.on = false;
        this._pane = null;
        this._was = false;
    }

    /** `shown`: whether the previews are open. */
    follow(shown) {
        if (shown && !this._was && !this._pane) {
            this._pane = Main.extensionManager.lookup('parasite@local')?.stateObj?.stretch?.(this._page()) ?? null;
            this.on = !!this._pane;
        }
        this._was = shown;
    }

    _page() {
        const {bar} = this, {menu, canvas} = bar;
        return {
            monitor: bar.panel.monitor,
            above: canvas,
            over: topmost(menu),
            boxes: () => {
                const open = isOpen(bar), box = open ? this.panel() : null, root = bar.anchor;
                return {shown: canvas.visible, open, root: root && (root[0] + root[2]) / 2, top: bar.goal?.pills.find(Boolean)?.[1] ?? bar.top,
                    panel: box && root && [box[0], box[1], box[2] - box[0], box[3] - box[1]]};
            },
            contents: opacity => {
                if (opacity !== undefined)
                    menu.menu.opacity = Math.round(255 * opacity);
                return menu.visible ? menu.menu.opacity / 255 : 0;
            },
            lost: () => {
                this._pane = null;
                this.on = false;
                this.again();
            },
            done: () => {
                this._pane = null;
                this._was = false;
            },
        };
    }

    restack() {
        this._pane?.restack();
    }

    leave() {
        this._pane?.stop();
        this._pane = null;
        this.on = false;
    }
}

// what it is on, straight on the stage's top layer
function topmost(actor) {
    while (actor.get_parent() && actor.get_parent() !== Main.layoutManager.uiGroup)
        actor = actor.get_parent();
    return actor;
}

export const isOpen = ({menu, closing}) => menu.opened && !closing && menu.menu.visible && menu.visible;

/** Where the goo around the previews is to be: a margin round the pictures, kept on screen. */
export function around({menu, panel: {monitor}}, scale) {
    const inner = rectOf(menu.menu), m = 8 * scale, edge = 2 * scale;
    return inner && [Math.max(monitor.x + edge, inner[0] - m), inner[1] - m, Math.min(monitor.x + monitor.width - edge, inner[2] + m), inner[3] + m];
}
