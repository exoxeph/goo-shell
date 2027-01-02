// SPDX-License-Identifier: GPL-3.0-or-later
// The apps' pictures in the taskbar as the look of the wallpaper wants them: their own colours, quiet ones, or their names. All of it is
// put on Zorin's own buttons and taken off again; its settings are never touched.
import Clutter from 'gi://Clutter';
import St from 'gi://St';

import {called, named} from './dress-bar.js';

const GREY = 0.85, PALE = 205, HOVER = 160;
// CSS px: beside a name, between a picture's edge and its name, between the last name and the readings
const [AIR, BESIDE, GAP] = [9, 13, 24];

export class Icons {
    /** `icons()`: Zorin's buttons; `retell(icon)`: its name came or went. */
    constructor(taskbar, icons, retell) {
        Object.assign(this, {taskbar, icons, retell, dress: null, signs: new Map(), hidden: new Set(), parts: ''});
    }

    get quiet() {
        return !!this.dress?.quiet;
    }

    /** Whether apps are called by name here. */
    get names() {
        return this.dress?.skin === 'terminal' && !!this.dress.colors && !this.taskbar.dtpPanel?.geom?.vertical;
    }

    wear(dress) {
        this.dress = dress;
        this.parts = '';
        for (const icon of this.icons()) {
            if (this.signs.has(icon))
                this._bare(icon);
            if (!this.quiet)
                this._loud(icon);
            this.add(icon);
            this.retell(icon);
        }
    }

    add(icon) {
        const bin = icon.icon._iconBin;
        if (this.quiet && !bin.get_effect('blobbar-quiet')) {
            bin.add_effect_with_name('blobbar-quiet', new Clutter.DesaturateEffect({factor: GREY}));
            icon.connectObject('notify::hover', () => this._hover(icon), this);
        }
        // a button for each window has that window's title beside it already
        if (this.names && !icon.window && icon._dtpIconContainer && !this.signs.has(icon))
            this._name(icon);
        this._settle(icon);
    }

    _name(icon) {
        const label = new St.Label({y_align: Clutter.ActorAlign.CENTER, x_align: Clutter.ActorAlign.CENTER, x_expand: true, y_expand: true}), sign = {label, on: true, text: null, align: icon._iconContainer.x_align};
        label.connect('destroy', () => this.signs.delete(icon));
        // under the count, which Zorin puts on top
        icon._dtpIconContainer.insert_child_at_index(label, 1);
        this.signs.set(icon, sign);
        this._write(icon, sign);
        this._place(icon, sign);
    }

    _write(icon, sign) {
        const open = !!icon._nWindows, {colors} = this.dress, text = Number.isFinite(sign.progress) ? `${called(icon.app.get_name())} ${Math.round(sign.progress * 100)}%`
            : called(icon.app.get_name(), icon._nWindows);
        // beside the picture when both are there; otherwise in its place, where the picture still is, unseen: drops aim at it
        const before = this.quiet && sign.on ? this.taskbar.iconSize + BESIDE : AIR;
        if (text === sign.text && open === sign.open && before === sign.before)
            return;
        Object.assign(sign, {text, open, before});
        sign.label.text = text;
        sign.label.style = `font-family: "JetBrains Mono", monospace; font-size: 13px; padding: 0 ${AIR}px 0 ${before}px; color: ${open ? colors.hi : colors.mid};`;
    }

    _place(icon, sign) {
        sign.label.visible = sign.on;
        icon._iconContainer.x_align = this.quiet && sign.on ? Clutter.ActorAlign.START : sign.align;
        this._refit(icon);
    }

    // Zorin's line under an open app is as wide as the button was, and would keep it that wide
    _refit(icon) {
        for (const dots of [icon._focusedDots, icon._unfocusedDots]) {
            dots?.remove_all_transitions();
            dots?.set_width(1);
        }
        icon._settingsChangeRefresh?.();
    }

    /** How see-through the picture is when nothing travels. */
    _rest(icon) {
        const faded = this.quiet && !icon.hover;
        return this.signs.get(icon)?.on && !this.quiet ? 0 : faded ? PALE : 255;
    }

    _settle(icon) {
        const sign = this.signs.get(icon), away = this.hidden.has(icon);
        icon.icon._iconBin.opacity = away ? 0 : this._rest(icon);
        if (sign)
            sign.label.opacity = away ? 0 : 255;
    }

    _hover(icon) {
        const bin = icon.icon._iconBin, mode = Clutter.AnimationMode.EASE_OUT_QUAD;
        bin.ease_property('@effects.blobbar-quiet.factor', icon.hover ? 0 : GREY, {duration: HOVER, mode});
        if (!this.hidden.has(icon))
            bin.ease({opacity: this._rest(icon), duration: HOVER, mode});
    }

    /** Something of it travels (`there` false), or it is home again. */
    show(icon, there) {
        this.hidden[there ? 'delete' : 'add'](icon);
        icon.icon._iconBin.remove_transition('opacity');
        this._settle(icon);
    }

    /** Whether the name says how far the app got (null: nothing going on), so nothing has to be drawn over its picture. */
    tell(icon, progress) {
        const sign = this.signs.get(icon);
        if (!sign)
            return false;
        sign.progress = progress ?? NaN;
        this._write(icon, sign);
        return sign.on;
    }

    /** What travels in its place. */
    copy(icon) {
        const sign = this.signs.get(icon);
        if (sign?.on && !this.quiet)
            return new St.Label({text: sign.text, style: sign.label.style});
        const copy = icon.app.create_icon_texture(this.taskbar.iconSize);
        if (this.quiet)
            copy.add_effect(new Clutter.DesaturateEffect({factor: GREY}));
        return copy;
    }

    /** Names as they are now, as many as fit from the row's beginning to `end` on screen. */
    look(end, scale) {
        if (!this.signs.size)
            return;
        const row = this.taskbar._scrollView, [x] = row?.get_transformed_position() ?? [NaN], list = [...this.icons()].filter(icon => this.signs.has(icon) && !icon._dashItemContainer?.animatingOut);
        for (const icon of list)
            this._write(icon, this.signs.get(icon));
        const room = end - x - GAP * scale;
        if (!Number.isFinite(room))
            return;
        const parts = JSON.stringify([Math.round(room), this.quiet, list.map(icon => [this.signs.get(icon).text, this.signs.get(icon).open])]);
        if (parts === this.parts)
            return;
        this.parts = parts;
        const keep = named(list.map(icon => {
            const {label, on, open} = this.signs.get(icon);
            // a hidden actor has no width to tell
            label.show();
            const more = Math.max(0, label.get_preferred_width(-1)[1] - icon._iconContainer.get_preferred_width(-1)[1]);
            label.visible = on;
            const now = icon.get_preferred_width(-1)[1], bare = on ? now - more : now;
            return {open, bare, full: bare + more};
        }), room);
        list.forEach((icon, i) => {
            const sign = this.signs.get(icon);
            if (sign.on === keep[i])
                return;
            sign.on = keep[i];
            this._write(icon, sign);
            this._place(icon, sign);
            this._settle(icon);
            this.retell(icon);
        });
    }

    _bare(icon) {
        const {label, align} = this.signs.get(icon);
        label.destroy();
        icon._iconContainer.x_align = align;
        this._refit(icon);
    }

    _loud(icon) {
        const bin = icon.icon._iconBin;
        icon.disconnectObject(this);
        bin.remove_transition('@effects.blobbar-quiet.factor');
        bin.remove_transition('opacity');
        bin.remove_effect_by_name('blobbar-quiet');
    }

    forget(icon) {
        this.signs.delete(icon);
        this.hidden.delete(icon);
    }

    destroy() {
        this.dress = null;
        for (const icon of this.icons()) {
            try {
                this._loud(icon);
                if (this.signs.has(icon))
                    this._bare(icon);
                icon.icon._iconBin.opacity = 255;
            } catch (e) {
                console.log(`blobbar: ${e.message}`);
            }
        }
    }
}
