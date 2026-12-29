// The lock screen, and the welcome after logging in, dressed with the symbiote: a black body hangs from the notch on
// writhing tendrils, holding the clock and the mascot, then the password box; unlocking, it is swallowed back up.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {NOTCH} from './goo.js';
import {Strength} from './strength.js';
import {ASKING, Column, NotchContent, Weather, greetingCard, grow, held, mourn, namePill, padlock, placePill, rain, rectOf,
    scaleFactor, smallLock, turn, watchTyping} from './dress.js';
import {isLight, toned} from './tone.js';
import {WALLPAPER, coolDown, sceneFor, warmUp} from './webbed.js';

const GREETING = {width: 330, height: 206};

export default toned(class LockRice extends Extension {
    enable() {
        if (this._on)           // GNOME can tell it twice to start, or to stop, when its rounds of restarts overlap
            return;
        this._on = true;
        this._weather = new Weather(w => this._column?.weather(w), 'lockrice');
        this._strength = new Strength(this.dir, 'reactions', () => this._warm());
        this._warm();
        this._parts = [];
        this._greetId = 0;
        this._failed = false;
        this._locked = Main.sessionMode.isLocked;
        this._modeId = Main.sessionMode.connect('updated', () => {
            const locked = Main.sessionMode.isLocked;
            if (locked && !this._locked)
                this._failed = false;   // a fresh try at each lock
            if (locked) {
                this._endWelcome();
                this._endGreeting();
                // dress the lock screen before it is first drawn, so GNOME's own clock never flashes
                this._tick();
            }
            if (this._locked && !locked && !this._failed)
                this._greet();
            this._locked = locked;
        });
        this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
            this._tick();
            return GLib.SOURCE_CONTINUE;
        });
        // just logged in (not merely turned off and on again, as GNOME does around the lock screen)
        if (!this._locked && !this._greeted && Main.layoutManager._startingUp) {
            this._greeted = true;
            try {
                this._welcome();
            } catch (e) {
                this._endWelcome();
                console.log(`lockrice: ${e.message}`);
            }
        }
    }

    // Venom's goo takes the graphics card a moment the first time: not while the screen locks
    _warm() {
        if (this._strength?.venom)
            warmUp();
    }

    // Stays on in the lock screen (see session-modes).
    disable() {
        if (!this._on)
            return;
        this._on = false;
        GLib.source_remove(this._timer);
        this._endWelcome();
        coolDown();
        Main.sessionMode.disconnect(this._modeId);
        this._weather.destroy();
        this._endGreeting();
        this._detach();
        this._lastBody = null;
        this._strength.destroy();
        this._strength = null;
    }

    // How lively the reactions are now; 0: not at all.
    get _power() {
        return St.Settings.get().enable_animations ? this._strength?.power ?? 0 : 0;
    }

    _detach() {
        this._unwatchPassword();
        this._watcher = null;
        if (this._dialogId)
            this._dialog.disconnect(this._dialogId);
        this._dialogId = 0;
        for (const part of [...this._parts])
            part.destroy();
        this._parts = [];
        this._scene = this._column = this._notch = this._pill = null;
        for (const [label, visible] of this._labels ?? [])
            label.visible = visible;
        this._labels = null;
        this._promptBox?.remove_style_class_name('lockrice-light');
        this._promptBox = null;
        this._dialog = null;
    }

    _track(actor) {
        this._parts.push(actor);
        actor.connect('destroy', () => (this._parts = this._parts.filter(p => p !== actor)));
        return actor;
    }

    _tick() {
        if (this._failed)
            return;
        try {
            this._update();
        } catch (e) {
            this._failed = true;
            this._detach();
            console.log(`lockrice: ${e.message}\n${e.stack}`);
        }
    }

    _update() {
        const dialog = Main.screenShield?._dialog;
        const clock = dialog?._clock;
        if (!clock?._time || !clock._date || !clock._hint || !dialog._backgroundGroup ||
            !dialog._promptBox || !Main.screenShield._lockDialogGroup || !Main.layoutManager.primaryMonitor)
            return;
        // GNOME describes the screens anew when they change
        if (this._dialog !== dialog || !this._scene || this._scene.destroyed || this._monitor !== Main.layoutManager.primaryMonitor)
            this._attach(dialog);
        this._weather.tick();
        this._column.update();

        const asking = dialog._activePage === dialog._promptBox;
        if (asking !== this._asking) {
            this._asking = asking;
            this._failedAt = 0;
            this._unwatchPassword();
            this._watcher = turn(asking, this.dir, {scene: this._scene, notch: this._notch, column: this._column, pill: this._pill});
        }
        this._hold(dialog);
        if (asking)
            this._watchPassword(dialog);
    }

    // What the body holds: the clock column, or the password box once it is up.
    _hold(dialog) {
        const column = this._column.place(this._monitor);
        const prompt = this._asking && column ? rectOf(dialog._authPrompt) ?? rectOf(dialog._promptBox) : null;
        const rect = held(column, prompt);
        if (!rect)
            return;
        this._scene.setBody(rect);
        this._lastBody = rect;
    }

    _attach(dialog) {
        this._detach();
        console.log('lockrice: dressing the lock screen');
        this._dialog = dialog;
        this._asking = null;
        this._dialogId = dialog.connect('destroy', () => {
            this._labels = this._promptBox = null;
            this._detach();
        });
        const monitor = this._monitor = Main.layoutManager.primaryMonitor;
        const clock = dialog._clock;
        this._labels = [clock._time, clock._date, clock._hint].map(label => [label, label.visible]);
        for (const [label] of this._labels)
            label.hide();
        // the theme writes the password page in white, for a dark wallpaper; here it lies on white goo
        if (isLight()) {
            this._promptBox = dialog._promptBox;
            this._promptBox.add_style_class_name('lockrice-light');
        }

        // over the wallpaper, under GNOME's password box: rain, then the shape
        // not among GNOME's own backgrounds: an add-on for those expects a blur on each, and without one never shows the password box
        const back = this._track(new Clutter.Actor());
        dialog.insert_child_above(back, dialog._backgroundGroup);
        if (St.Settings.get().enable_animations)
            rain(monitor, actor => back.add_child(actor));
        this._scene = sceneFor(this._strength.venom, monitor, scaleFactor());
        this._scene.hurry = this._strength.hurry;
        back.add_child(this._scene.canvas);

        // over everything, taking no clicks: the column, the notch's content and the name pill
        const layer = this._track(new St.Widget({reactive: false}));
        Main.screenShield._lockDialogGroup.add_child(layer);
        this._column = new Column(this.dir);
        this._column.weather(this._weather.current);
        layer.add_child(this._column.actor);
        this._scene.carry?.(this._column.actor);
        this._notch = new NotchContent();
        layer.add_child(this._notch.actor);
        this._scene.onFrame(scene => this._notch.follow(scene.notchRect()));
        this._pill = namePill(GLib.get_real_name(), 'Press any key to unlock');
        layer.add_child(this._pill);
        placePill(this._pill, monitor);
        this._pill.translation_y = 90 * scaleFactor();
        this._pill.ease({translation_y: 0, duration: 600, mode: Clutter.AnimationMode.EASE_OUT_BACK});
    }

    _unwatchPassword() {
        if (this._failureId)
            this._verifier.disconnect(this._failureId);
        this._failureId = 0;
        this._verifier = null;
    }

    _watchPassword(dialog) {
        const prompt = dialog._authPrompt;
        const face = this._watcher;
        if (this._verifier !== prompt?._userVerifier)
            this._unwatchPassword();
        if (!prompt || !face)
            return;
        if (!this._verifier && prompt._userVerifier) {
            this._verifier = prompt._userVerifier;
            this._failureId = this._verifier.connect('verification-failed', () => {
                this._failedAt = GLib.get_monotonic_time();
                mourn(this._watcher);
                // it recoils too: only the shape behind the password box, which stays where it is and keeps the keys
                try {
                    if (this._power > 0)
                        this._scene?.recoil(this._power);
                } catch (e) {
                    console.log(`lockrice: ${e.message}`);
                }
            });
        }
        if (this._failedAt && GLib.get_monotonic_time() - this._failedAt < 2.5e6)
            return;
        watchTyping(face, prompt);
    }

    // A shape and notch content of their own, over the desktop or a cover; gone with `end()`.
    _overlay(parent = Main.uiGroup) {
        const scene = sceneFor(this._strength.venom, Main.layoutManager.primaryMonitor, scaleFactor(), {there: parent !== Main.uiGroup});
        scene.hurry = this._strength.hurry;
        const notch = new NotchContent();
        const layer = new St.Widget({reactive: false});
        layer.add_child(notch.actor);
        // The greeting is purely visual and needs no input region or struts.
        parent.add_child(scene.canvas);
        parent.add_child(layer);
        scene.onFrame(sc => notch.follow(sc.notchRect()));
        const end = () => {
            scene.destroy();
            layer.destroy();
        };
        const fade = done => {
            for (const actor of [scene.canvas, layer]) {
                actor.ease({opacity: 0, duration: 400, mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                    onStopped: () => actor === layer && done()});
            }
        };
        return {scene, notch, layer, end, fade};
    }

    // After logging in: the login screen's picture stays over the desktop while it loads, the symbiote still holding
    // the clock as on the login screen. Once the desktop is ready it is swallowed into the notch, which bursts into the
    // greeting at the very moment the desktop comes forward. It takes no input, and is gone in 12 s whatever happens.
    _welcome() {
        console.log('lockrice: covering the desktop while it loads');
        const picture = WALLPAPER();
        const image = GLib.file_test(picture, GLib.FileTest.IS_REGULAR)
            ? `background-image: url("${GLib.filename_to_uri(picture, null)}"); background-size: cover;` : '';
        const monitor = Main.layoutManager.primaryMonitor;
        const cover = this._cover = new St.Widget({
            width: global.screen_width, height: global.screen_height,
            style: `background-color: #262838; ${image}`,
        });
        global.stage.add_child(cover);
        const overlay = this._coverOverlay = this._overlay(cover);
        const column = new Column(this.dir, {weather: false});
        column.face.bot.setForm('thinking');
        overlay.layer.insert_child_at_index(column.actor, 0);
        const words = ['Getting your desk ready…', 'Almost there…', 'Almost there…'];
        const holdColumn = () => {
            column.update(words);
            const rect = column.place(monitor);
            if (rect)
                overlay.scene.setBody(grow(rect, 44 * scaleFactor(), 30 * scaleFactor()));
        };
        holdColumn();
        overlay.notch.show(smallLock());

        const started = GLib.get_monotonic_time();
        let calm = 0;
        this._coverId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 200, () => {
            const seconds = (GLib.get_monotonic_time() - started) / 1e6;
            const manager = Main.extensionManager;
            const loaded = !Main.layoutManager._startingUp &&
                (manager._enabledExtensions ?? []).every(u => ![6, 8].includes(manager.lookup(u)?.state));
            // a moment more after the last extension, for the bars and icons to settle
            calm = loaded ? calm + 0.2 : 0;
            if ((calm < 1.6 || seconds < 3) && seconds < 12) {
                holdColumn();
                return GLib.SOURCE_CONTINUE;
            }
            this._coverId = 0;
            console.log(`lockrice: desktop ready after ${seconds.toFixed(1)} s`);
            this._reveal(cover, overlay, column);
            return GLib.SOURCE_REMOVE;
        });
    }

    // One moment: the body is swallowed, the notch bursts into "Welcome home!", the picture dissolves and the desktop
    // comes forward from just behind it.
    _reveal(cover, overlay, column) {
        // the shape and greeting go above the desktop; the picture can then fade on its own
        const {scene, layer} = overlay;
        for (const actor of [scene.canvas, layer]) {
            cover.remove_child(actor);
            global.stage.add_child(actor);
        }
        column.actor.ease({opacity: 0, duration: 220, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        scene.setBody(null);
        scene.setNotch(GREETING.width, GREETING.height);
        overlay.notch.show(greetingCard(this.dir, 'Welcome home!'));

        const ui = Main.layoutManager.uiGroup;
        this._pivot = ui.get_pivot_point();
        ui.set_pivot_point(0.5, 0.5);
        ui.set_scale(0.94, 0.94);
        // GNOME measures the bars where they are on screen: asked while they are drawn smaller, it decides they touch no
        // edge and gives their space away. Ask again once they are back, or windows and widgets go under the taskbar.
        ui.ease({scale_x: 1, scale_y: 1, delay: 120, duration: 900, mode: Clutter.AnimationMode.EASE_OUT_QUART,
            onStopped: () => Main.layoutManager._queueUpdateRegions?.()});
        cover.ease({opacity: 0, delay: 120, duration: 800, mode: Clutter.AnimationMode.EASE_IN_OUT_QUAD,
            onStopped: () => {
                if (this._cover === cover) {
                    this._cover = null;
                    cover.destroy();
                }
            }});
        // the greeting stays a moment on the live desktop, then shrinks into Isle
        this._coverSteps = [
            GLib.timeout_add(GLib.PRIORITY_DEFAULT, 2900, () => {
                overlay.notch.show(null);
                scene.setNotch(NOTCH.width, NOTCH.height);
                return GLib.SOURCE_REMOVE;
            }),
            GLib.timeout_add(GLib.PRIORITY_DEFAULT, 3500, () => {
                overlay.fade(() => this._endWelcome());
                return GLib.SOURCE_REMOVE;
            }),
        ];
    }

    _endWelcome() {
        if (this._coverId)
            GLib.source_remove(this._coverId);
        this._coverId = 0;
        for (const id of this._coverSteps ?? [])
            GLib.MainContext.default().find_source_by_id(id)?.destroy();
        this._coverSteps = [];
        const overlay = this._coverOverlay;
        const cover = this._cover;
        this._cover = this._coverOverlay = null;
        overlay?.end();
        cover?.destroy();
        if (this._pivot) {
            const ui = Main.layoutManager.uiGroup;
            ui.remove_transition('scale-x');
            ui.remove_transition('scale-y');
            ui.set_scale(1, 1);
            ui.set_pivot_point(...this._pivot);
            this._pivot = null;
        }
    }

    // After unlocking: the body that held the password box is swallowed into the notch, the padlock opens, the mascot
    // cheers, and it all shrinks back into Isle.
    _greet() {
        this._endGreeting();
        console.log('lockrice: greeting');
        const overlay = this._greeting = this._overlay();
        const {scene, notch} = overlay;
        const open = () => {
            scene.setNotch(GREETING.width, GREETING.height);
            notch.show(greetingCard(this.dir, 'Yay, you are back!'));
        };
        const close = () => {
            notch.show(null);
            scene.setNotch(NOTCH.width, NOTCH.height);
        };
        const fade = () => overlay.fade(() => this._greeting === overlay && this._endGreeting());

        scene.setNotch(ASKING.width, ASKING.height, true);
        notch.show(padlock(false));
        const body = this._lastBody;
        if (body)
            scene.setBody(body, body);
        const steps = [...body ? [[60, () => scene.setBody(null)]] : [], [body ? 440 : 500, () => notch.show(padlock(true))],
            [800, open]];
        const reach = this._power;
        if (reach > 0) {
            // awake: a stretch just before it settles back into the island
            steps.push([3100, () => scene.setNotch(GREETING.width * (1 - 0.2 * reach), GREETING.height * (1 + 0.22 * reach))],
                [300, close]);
        } else {
            steps.push([3400, close]);
        }
        steps.push([600, fade]);
        const run = () => {
            const step = steps.shift();
            if (!step)
                return;
            this._greetId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, step[0], () => {
                this._greetId = 0;
                step[1]();
                run();
                return GLib.SOURCE_REMOVE;
            });
        };
        run();
    }

    _endGreeting() {
        if (this._greetId)
            GLib.source_remove(this._greetId);
        this._greetId = 0;
        const greeting = this._greeting;
        this._greeting = null;
        greeting?.end();
    }
});
