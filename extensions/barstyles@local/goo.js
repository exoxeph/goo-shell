// The bar styles' side of Venom's top bar, which parasite draws (venom/panel.js there): it is asked for, told how the bar is
// laid out, and gone again when it says so. Without parasite, or in Lite, the bar is drawn as before.
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const STYLE = 'barstyles-wet';
// Isle writes the bar's colour on the bar itself, over any stylesheet, and minds that nobody else writes `background-color`
const CLEAR = ' background: transparent;';

export class Goo {
    /** `again`: the bar has to be looked at once more. */
    constructor(again) {
        this._again = again;
        this._pane = null;
        /** Whether the goo is as far as the island, for the bezel. */
        this.joined = false;
    }

    get on() {
        return !!this._pane;
    }

    /** Whether it is there can change at any time, and either add-on may start first. */
    ask() {
        if (this._pane)
            return;
        this._pane = Main.extensionManager.lookup('parasite@local')?.stateObj?.bar?.({
            lost: () => this._lost(),
            joined: joined => {
                if (joined !== this.joined) {
                    this.joined = joined;
                    this._again();
                }
            },
        }) ?? null;
        if (this._pane)
            Main.layoutManager.panelBox.add_style_class_name(STYLE);
    }

    lay(bar) {
        const style = Main.panel.get_style() ?? '';
        if (this._pane && !style.endsWith(CLEAR))
            Main.panel.set_style(style.replace(CLEAR, '') + CLEAR);
        this._pane?.lay(bar);
    }

    _lost() {
        this._pane = null;
        this.joined = false;
        Main.layoutManager.panelBox.remove_style_class_name(STYLE);
        Main.panel.set_style((Main.panel.get_style() ?? '').replace(CLEAR, '') || null);
        this._again();
    }

    leave() {
        if (this._pane) {
            this._pane.stop();
            this._lost();
        }
    }
}
