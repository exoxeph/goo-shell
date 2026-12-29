// The login screen, dressed as the lock screen is (the same clock column, symbiote and notch: goo.js, dress.js). It
// only draws, and takes no clicks: GNOME's user list and password box are left as they are, and an error here must
// never get in the way of logging in.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {Column, NotchContent, Weather, held, mourn, namePill, padlock, placePill, rain, rectOf, scaleFactor, smallLock,
    turn, watchTyping} from './dress.js';
import {sceneFor} from './webbed.js';

export default class LockRiceGreeter extends Extension {
    enable() {
        this._weather = new Weather(w => this._column?.weather(w), 'lockrice-greeter');
        this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 50, () => {
            try {
                this._tick();
            } catch (e) {
                this._failOpen(e);
            }
            return GLib.SOURCE_CONTINUE;
        });
        this._eventId = global.stage.connect('captured-event', (_stage, event) => {
            try {
                return this._onEvent(event);
            } catch (e) {
                this._failOpen(e);
                return Clutter.EVENT_PROPAGATE;
            }
        });
    }

    // Something went wrong: GNOME's own login screen, as it is, comes back.
    _failOpen(e) {
        console.log(`lockrice-greeter: ${e.message}\n${e.stack}`);
        this._revealed = true;
        if (this._dialog)
            this._showGnome(this._dialog, true);
    }

    disable() {
        global.stage.disconnect(this._eventId);
        if (this._dialog)
            this._showGnome(this._dialog, true);
        GLib.source_remove(this._timer);
        this._weather.destroy();
        this._drop();
        Main.panel.statusArea.dateMenu?.container.show();
        this._dialog = null;
    }

    _drop() {
        this._layer?.destroy();
        this._scene?.destroy();
        this._rainActor?.destroy();
        this._layer = this._scene = this._rainActor = this._column = this._notch = this._pill = null;
    }

    _tick() {
        const dialog = Main.screenShield?._dialog;
        if (!dialog?._authPrompt)
            return;
        if (this._dialog !== dialog || !this._scene || this._scene.destroyed)
            this._attach(dialog);
        this._weather.tick();
        this._column.update();
        // the pill once the account is known
        const user = this._onlyUser(dialog)?.user;
        if (user && !this._pill.visible) {
            this._pill.nameLabel.text = user.get_real_name() || user.get_user_name();
            this._pill.show();
            placePill(this._pill, this._monitor);
        }
        this._mood(dialog);
        this._hold(dialog);
    }

    // What the body holds: the clock column, or the password box once it is up.
    _hold(dialog) {
        const rect = held(this._asking ? null : this._column.place(this._monitor), this._asking ? rectOf(dialog._authPrompt) : null);
        if (rect)
            this._scene.setBody(rect);
    }

    // The only account, or null: with more than one, GNOME's list has to stay in sight.
    _onlyUser(dialog) {
        const items = Object.values(dialog._userList?._items ?? {});
        return items.length === 1 ? items[0] : null;
    }

    _listNeeded(dialog, age) {
        const accounts = Object.keys(dialog._userList?._items ?? {}).length;
        return this._revealed || accounts > 1 || (accounts === 0 && age > 5);
    }

    // GNOME's list, logo and session cog: out of sight while the clock is up, back for the password page.
    _showGnome(dialog, shown) {
        // the lock screen has no logo, so neither does this
        if (dialog._logoBin)
            dialog._logoBin.opacity = 0;
        for (const actor of [dialog._userSelectionBox, dialog._menuButtonBox]) {
            if (actor)
                actor.opacity = shown ? 255 : 0;
        }
    }

    // As on the lock screen: any key or click on the clock opens the password box. Tab shows GNOME's own list.
    _onEvent(event) {
        const dialog = this._dialog;
        if (!dialog || dialog._authPrompt.visible || this._revealed || Main.panel.menuManager.activeMenu)
            return Clutter.EVENT_PROPAGATE;
        const user = this._onlyUser(dialog);
        if (!user)
            return Clutter.EVENT_PROPAGATE;
        const type = event.type();
        if (type === Clutter.EventType.KEY_PRESS) {
            const key = event.get_key_symbol();
            if (key === Clutter.KEY_Tab) {
                this._revealed = true;
                this._showGnome(dialog, true);
                return Clutter.EVENT_STOP;
            }
            // leave shortcuts and lone modifiers alone
            const shortcut = event.get_state() & (Clutter.ModifierType.CONTROL_MASK | Clutter.ModifierType.MOD1_MASK);
            if (shortcut || (key >= Clutter.KEY_Shift_L && key <= Clutter.KEY_Hyper_R) || key === Clutter.KEY_Escape)
                return Clutter.EVENT_PROPAGATE;
        } else if (type === Clutter.EventType.BUTTON_PRESS || type === Clutter.EventType.TOUCH_BEGIN) {
            const [, y] = event.get_coords();
            if (y < this._monitor.y + Main.layoutManager.panelBox.height)
                return Clutter.EVENT_PROPAGATE;
        } else {
            return Clutter.EVENT_PROPAGATE;
        }
        user.emit('activate');
        return Clutter.EVENT_STOP;
    }

    _mood(dialog) {
        const prompt = dialog._authPrompt;
        const asking = prompt.visible;
        if (asking !== this._asking) {
            this._asking = asking;
            this._opened = false;
            this._failedAt = 0;
            this._watcher = turn(asking, this.dir, {scene: this._scene, notch: this._notch, column: this._column, pill: this._pill});
        }
        if (!asking) {
            // checked every time: the list arrives a moment after the screen does
            this._showGnome(dialog, this._listNeeded(dialog, this._column.age));
            return;
        }
        this._showGnome(dialog, true);
        this._watchPassword(prompt);
    }

    _watchPassword(prompt) {
        if (this._verifier !== prompt._userVerifier && prompt._userVerifier) {
            this._verifier = prompt._userVerifier;
            this._verifier.connect('verification-failed', () => {
                this._failedAt = GLib.get_monotonic_time();
                mourn(this._watcher);
            });
            this._verifier.connect('verification-complete', () => {
                if (this._opened || !this._notch)
                    return;
                this._opened = true;
                this._notch.show(padlock(true));
            });
        }
        const face = this._watcher;
        if (this._opened || !face || (this._failedAt && GLib.get_monotonic_time() - this._failedAt < 2.5e6))
            return;
        watchTyping(face, prompt);
    }

    _attach(dialog) {
        this._drop();
        this._dialog = dialog;
        this._asking = null;
        const group = Main.screenShield._lockDialogGroup;
        dialog.connect('destroy', () => {
            if (this._dialog === dialog) {
                this._drop();
                this._dialog = null;
            }
        });
        // the big clock stands in for the small one in the top bar, which would sit on the notch
        Main.panel.statusArea.dateMenu?.container.hide();
        const monitor = this._monitor = Main.layoutManager.primaryMonitor;

        // under the login box (it has no background of its own): rain, then the shape
        if (St.Settings.get().enable_animations) {
            rain(monitor, actor => {
                this._rainActor = actor;
                group.insert_child_below(actor, dialog);
            });
        }
        // the file is there where whoever installed this had Venom on (install.sh)
        this._scene = sceneFor(this.dir.get_child('venom-on').query_exists(null), monitor, scaleFactor());
        group.insert_child_below(this._scene.canvas, dialog);

        // over it, taking no clicks
        const layer = this._layer = new St.Widget({reactive: false});
        group.add_child(layer);
        this._column = new Column(this.dir);
        this._column.weather(this._weather.current);
        layer.add_child(this._column.actor);
        this._scene.carry?.(this._column.actor);
        this._notch = new NotchContent();
        layer.add_child(this._notch.actor);
        this._notch.show(smallLock());
        this._scene.onFrame(scene => this._notch.follow(scene.notchRect()));
        this._pill = namePill('', 'Press any key to log in');
        layer.add_child(this._pill);
        this._pill.hide();

        this._failedAt = 0;
        this._revealed = false;
        // hidden the moment the account arrives, so GNOME's card never flashes
        dialog._userList.connect('item-added', () => this._showGnome(dialog, this._listNeeded(dialog, 0)));
        // picking a user, GNOME fades a copy of the list: the copy ignores that the list is invisible and shows in
        // the top left corner. This runs after GNOME's own handler, and hides it.
        dialog._userList.connect('activate', () => {
            for (const child of Main.uiGroup.get_children()) {
                if (child instanceof Clutter.Clone && child.source === dialog._userSelectionBox)
                    child.hide();
            }
        });
        this._showGnome(dialog, false);
        console.log('lockrice-greeter: dressed the login screen');
    }
}
