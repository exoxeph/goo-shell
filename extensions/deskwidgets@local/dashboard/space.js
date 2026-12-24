import {Activity} from '../board/activity.js';
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Signals} from '../signals.js';
import {Document, expand, timeout} from '../notes/store.js';
import {refresh} from '../board/address.js';
import {Pill} from '../capture/pill.js';
import {capture} from '../capture/save.js';
import {Privacy} from './privacy.js';
import {Screen} from './screen.js';
import {assignment} from './pages.js';
import {connectors} from './monitors.js';
import {pour} from './motion.js';
import {box, add, button, label, center} from './ui.js';

export class Dashboard {
    signals = new Signals();
    docs = new Map();
    screens = [];
    repos = [];
    directory = [{name: 'personal', aliases: []}];
    names = [];
    bindings = [];
    input = new Signals();
    constructor(settings, grid) {
        this.settings = settings;
        this.grid = grid;
        this.root = expand(settings.get_string('notes-dir'));
        if (GLib.getenv('SHOT_OUT'))
            this.root = GLib.getenv('SHOT_OUT') + '/dashboard-notes';
        if (GLib.getenv('SHOT_OUT') && GLib.getenv('SHOT_SCENARIO') === 'github') {
            this.root = GLib.get_home_dir() + '/synthetic-notes';
            this.fixture = [];
        }
        try {
            this.start(settings);
        } catch (e) {
            this.destroy();
            throw e;
        }
    }
    start(settings) {
        this.activity = new Activity(this, message => {
            if (GLib.getenv('SHOT_OUT')) this.lastNotice = message;
            Main.notify('Dashboard', message);
        });
        this.privacy = new Privacy(value => this.guard(() => this.setSharing(value)));
        const bind = (key, fn) => {
            Main.wm.addKeybinding(key, settings, Meta.KeyBindingFlags.NONE, Shell.ActionMode.NORMAL,
                () => this.guard(fn));
            this.bindings.push(key);
        };
        bind('dashboard-toggle', () => this.toggle());
        bind('capture', () => this.quick(false));
        bind('capture-clipboard', () => this.quick(true));
        const on = (source, signal, fn) => this.signals.on(source, signal, () => this.guard(fn));
        on(Main.overview, 'showing', () => this.reset());
        on(Main.sessionMode, 'updated', () => {
            if (Main.sessionMode.isLocked)
                this.reset();
        });
        for (const key of ['notify::focus-window', 'in-fullscreen-changed'])
            on(global.display, key, () => {
                if (global.display.focus_window?.is_fullscreen())
                    this.reset();
            });
        on(Main.layoutManager, 'monitors-changed', () => {
            const reopen = this.opened;
            this.reset();
            this.displays();
            if (reopen)
                this.open();
        });
        on(settings, 'changed::widgets-place', () => this.widgets());
        on(settings, 'changed::share-privacy', () => this.updatePrivacy());
        on(settings, 'changed::monitor-pages', () => this.assign());
        on(settings, 'changed::notes-dir', () => {
            this.reset();
            this.directory = [{name: 'personal', aliases: []}];
            this.repos = [];
            if (!GLib.getenv('SHOT_OUT'))
                this.root = expand(settings.get_string('notes-dir'));
        });
        this.displays();
    }
    // the widgets' right-click menu offers the dashboard (the grid menu no longer does)
    get menuLabel() {
        return 'Dashboard    ' + this.shortcut('dashboard-toggle');
    }
    shortcut(name) {
        const key = this.settings.get_strv(name)[0] ?? '';
        return key.replace(/</g, '').replace(/>/g, '+').replace(/.$/, c => c.toUpperCase());
    }
    displays() {
        this.displayJob?.cancel();
        this.names = [];
        connectors(this.displayJob = new Gio.Cancellable(), names => {
            this.names = names;
            this.guard(() => this.assign());
        });
    }
    assign() {
        if (!this.opened)
            return;
        const pages = assignment(this.screens.map((_, i) => this.names[i]), this.primary,
            this.settings.get_value('monitor-pages').deepUnpack());
        this.screens.forEach((s, i) => s.show(Number(pages[i] === 'widgets')));
        this.widgets();
    }
    get scale() {
        return St.ThemeContext.get_for_stage(global.stage).scale_factor;
    }
    get primary() {
        return Main.layoutManager.primaryIndex;
    }
    get primaryMonitor() {
        return Main.layoutManager.primaryMonitor;
    }
    get hidden() {
        return !!this.sharing && !this.revealed && this.settings.get_string('share-privacy') === 'hide';
    }
    setSharing(value) {
        this.sharing = value;
        this.onWidgetSharing?.(value);
        this.revealed = false;
        this.updatePrivacy();
    }
    reveal() {
        this.revealed = true;
        this.updatePrivacy();
    }
    updatePrivacy() {
        this.pill?.mask(this.hidden);
        if (this.opened) {
            for (const screen of this.screens)
                screen.privacy();
            if (this.hidden && !this.pill)
                this.overlay.grab_key_focus();
        } else if (this.hidden && this.screens.length) {
            this.reset();
        }
    }
    document(path) {
        const key = this.root + '\0' + path;
        for (const [id, cached] of this.docs) {
            if (id !== key && !cached.dirty && !cached.listeners.size)
                this.docs.delete(id);
        }
        let doc = this.docs.get(key);
        if (!doc) {
            doc = new Document(this.root, path);
            this.docs.set(key, doc);
        } else if (!doc.listeners.size) {
            doc.check();
        }
        return doc;
    }
    guard(fn) {
        try {
            return fn();
        } catch (e) {
            this.reset();
            console.error(e);
            Main.notifyError('Dashboard', e.message);
            return false;
        }
    }
    mount() {
        if (!this.overlay) {
            this.overlay = new St.Widget({name: 'dashboard-space', can_focus: true,
                width: global.stage.width, height: global.stage.height});
            Main.uiGroup.insert_child_below(this.overlay, Main.layoutManager.panelBox);

        }
        this.overlay.show();
        // Grab the common ancestor so panel and island menus can nest their
        // own grabs. The dashboard itself owns keyboard focus.
        if (!this.grab) {
            this.grab = Main.pushModal(Main.uiGroup, {actionMode: Shell.ActionMode.NORMAL});
            // While Main.uiGroup holds the modal grab, Clutter starts event capture at the grab actor, so a
            // 'captured-event' handler on the stage alone never sees keys or clicks (Esc and clicks outside the
            // capture pill were ignored). Listen on the grab root as well; the overlay also handles Esc and
            // clicks itself (below), so there is always a way out.
            const capture = (_, e) => this.guard(() => {
                const target = global.stage.get_event_actor(e);
                if (target && target !== global.stage && target !== Main.uiGroup &&
                    !this.overlay.contains(target))
                    return false;
                return this.event(e);
            });
            this.input.on(Main.uiGroup, 'captured-event', capture);
            this.input.on(this.overlay, 'key-press-event', (_, e) => this.guard(() =>
                e.get_key_symbol() === Clutter.KEY_Escape ? this.key(Clutter.KEY_Escape) : false));
            this.input.on(this.overlay, 'button-press-event', (_, e) => this.guard(() =>
                this.pill && !this.pill.actor.contains(global.stage.get_event_actor(e)) ? (this.dismiss(), true) : false));
            this.input.on(global.stage, 'captured-event', (_, e) => this.guard(() => {
                // Destroying an editor or a tile can return key focus to the
                // stage. Keep Esc working, without stealing nested menu keys.
                const target = global.stage.get_event_actor(e);
                if (target && target !== global.stage && target !== Main.uiGroup &&
                    !this.overlay.contains(target))
                    return false;
                return this.event(e);
            }));
        }
        this.overlay.grab_key_focus();
    }
    release() {
        this.input.clear();
        const grab = this.grab;
        this.grab = null;
        if (grab)
            Main.popModal(grab);
    }
    toggle() {
        this.guard(() => this.opened ? this.close() : this.open());
    }
    open() {
        if (this.opened || !this.primaryMonitor || Main.overview.visible || Main.sessionMode.isLocked)
            return;
        this.dismiss();
        this.cancelExpiry();
        this.mount();
        this.opened = true;
        try { this.activity.open(); } catch (e) { console.warn(e.message); }
        this.onState?.(true);
        this.grid.edit(false);
        if (!this.screens.length) {
            for (const monitor of Main.layoutManager.monitors)
                this.screens.push(new Screen(this, monitor));
        } else {
            for (const screen of this.screens) {
                screen.actor.show();
                screen.resume();
            }
        }
        this.active = this.screens[this.primary];
        this.assign();
        if (!this.settings.get_boolean('coach-seen')) {
            this.active.welcome();
            this.settings.set_boolean('coach-seen', true);
        }
        for (const screen of this.screens) {
            screen.privacy(false);
            pour(this, screen, true);
        }
        if (!this.active.index)
            this.active.board?.focus();
        const job = this.scan = new Gio.Cancellable();
        refresh(this, job).catch(console.error);
    }
    page(index, screen = this.active) {
        if (!this.opened || !screen)
            return;
        this.active = screen;
        screen.show(index ? 1 : 0);
        this.widgets();
        this.overlay.grab_key_focus();
        if (!index)
            screen.board.focus();
    }
    widgets() {
        const pages = this.opened ? this.screens.filter(s => s.index) : [];
        const target = this.settings.get_string('widgets-place') === 'wallpaper' ? null
            : pages.includes(this.active) ? this.active : pages[0];
        this.grid.dock(target?.dock);
        for (const screen of pages) {
            screen.empty.visible = screen !== target || !screen.dock.get_n_children();
            screen.empty.text = target ? screen === target ? 'Enable widgets in Settings'
                : 'Widgets are on another display' : 'Widgets are on the wallpaper';
        }
    }
    pointer(e) {
        return [Clutter.EventType.BUTTON_PRESS, Clutter.EventType.MOTION, Clutter.EventType.BUTTON_RELEASE]
            .includes(e.type()) && this.guard(() => this.event(e));
    }
    event(e) {
        const type = e.type();
        if (type === Clutter.EventType.BUTTON_PRESS && this.pill &&
            !this.pill.actor.contains(global.stage.get_event_actor(e))) {
            this.dismiss();
            return true;
        }
        if (type === Clutter.EventType.KEY_PRESS)
            return this.key(e.get_key_symbol(), e.get_state());
        if (!this.opened || this.pill)
            return false;
        const drag = this.screens.find(s => s.board?.drag)?.board;
        if (drag && type === Clutter.EventType.MOTION) {
            drag.motion(...e.get_coords());
            return true;
        }
        if (drag && type === Clutter.EventType.BUTTON_RELEASE) {
            drag.endDrag(true);
            return true;
        }
        if (type === Clutter.EventType.SCROLL && e.get_scroll_direction() === Clutter.ScrollDirection.SMOOTH) {
            const [dx, dy] = e.get_scroll_delta();
            if (Math.abs(dx) > Math.abs(dy)) {
                if (e.get_time() - (this.swipe ?? -500) > 350)
                    this.page(dx > 0 ? 1 : 0);
                this.swipe = e.get_time();
                return true;
            }
        }
        return false;
    }
    key(key, mods = 0) {
        if (!this.pill && this.active?.coach && key !== Clutter.KEY_Escape) {
            if ([Clutter.KEY_Return, Clutter.KEY_space].includes(key))
                this.active.dismissCoach();
            return true;
        }
        if (key === Clutter.KEY_Escape) {
            if (this.pill)
                this.dismiss();
            else if (this.active?.notes?.actor.mapped && this.active.notes.sheet?.escape())
                return true;
            else if (this.screens.some(s => s.board?.drawer)) {
                const focus = global.stage.get_key_focus();
                const screen = this.screens.find(s => focus && s.board?.drawer?.actor.contains(focus)) ??
                    this.screens.find(s => s.board?.drawer);
                if (!screen.board.drawer.sheet?.escape()) screen.board.closeCard();
            } else
                this.close();
            return true;
        }
        if (this.pill && key === Clutter.KEY_Return) {
            this.pill.save();
            return true;
        }
        if (this.pill || !this.opened)
            return false;
        const focus = global.stage.get_key_focus();
        const screen = this.screens.find(s => focus && s.actor.contains(focus)) ?? this.active;
        if (mods & Clutter.ModifierType.CONTROL_MASK) {
            if ([Clutter.KEY_Page_Up, Clutter.KEY_Page_Down].includes(key)) {
                this.page(1 - screen.index, screen);
                return true;
            }
            if (key === Clutter.KEY_f && !screen.index) {
                screen.board?.closeCard();
                screen.notes.find();
                return true;
            }
            return false;
        }
        if (key === Clutter.KEY_Tab && !screen.board?.address?.list.visible)
            return this.overlay.navigate_focus(focus, mods & Clutter.ModifierType.SHIFT_MASK ?
                St.DirectionType.TAB_BACKWARD : St.DirectionType.TAB_FORWARD, true);
        if (focus && screen.board?.drawer?.actor.contains(focus)) return false;
        if (focus instanceof Clutter.Text || focus instanceof St.Entry ||
            mods & (Clutter.ModifierType.SUPER_MASK | Clutter.ModifierType.MOD1_MASK))
            return false;
        if (focus instanceof St.Button && [Clutter.KEY_Return, Clutter.KEY_space].includes(key))
            return false;
        if (key === Clutter.KEY_question) {
            screen.showTips();
            return true;
        }
        return !screen.index && screen.board.key(key, mods);
    }
    quick(clipboard) {
        if (this.pill || !this.primaryMonitor || Main.overview.visible || Main.sessionMode.isLocked)
            return;
        if (!this.opened)
            this.reset();
        this.mount();
        if (!this.opened)
            this.overlay.reactive = true;
        if (!this.opened) {
            this.scan = new Gio.Cancellable();
            refresh(this, this.scan).catch(console.error);
        }
        this.pill = new Pill(this, clipboard);
    }
    dismiss() {
        if (!this.pill)
            return;
        this.pill.actor.destroy();
        this.pill = null;
        if (this.opened)
            this.overlay.grab_key_focus();
        else
            this.reset();
    }
    toast(text, undo) {
        this.clearToast();
        const bar = this.toastActor = add(box(false, 'db-banner', {x_align: center}),
            label(text), button('Undo', () => {
                this.clearToast();
                undo();
            }));
        add(this.active.notice, bar);
        this.toastTimer = timeout(5000, () => {
            this.toastTimer = 0;
            this.clearToast();
        });
    }
    clearToast() {
        if (this.toastTimer)
            GLib.Source.remove(this.toastTimer);
        this.toastTimer = 0;
        this.toastActor?.destroy();
        this.toastActor = null;
    }
    cancelExpiry() {
        if (this.expiry)
            GLib.Source.remove(this.expiry);
        this.expiry = 0;
    }
    pause() {
        this.activity?.close();
        this.opened = false;
        this.onState?.(false);
        this.scan?.cancel();
        this.clearToast();
        if (this.grid.docked)
            this.grid.dock(null);
        for (const screen of this.screens)
            screen.pause();
    }
    close() {
        this.guard(() => {
            this.dismiss();
            if (!this.opened)
                return;
            this.release();
            this.pause();
            for (const screen of this.screens)
                pour(this, screen, false, () => screen.actor.hide());
            this.expiry = timeout(60000, () => {
                this.expiry = 0;
                this.reset();
            });
        });
    }
    reset() {
        this.release();
        this.cancelExpiry();
        this.pause();
        for (const screen of this.screens)
            screen.stop?.();
        this.screens = [];
        for (const doc of this.docs.values()) {
            doc.signals.clear();
            doc.monitor?.cancel();
            doc.monitor = null;
            doc.listeners.clear();
            doc.flush();
        }
        this.overlay?.destroy();
        this.overlay = this.active = this.pill = null;
        for (const [key, doc] of this.docs) {
            if (!doc.dirty)
                this.docs.delete(key);
        }
    }
    destroy() {
        this.activity?.destroy();
        this.signals.clear();
        this.displayJob?.cancel();
        this.privacy?.destroy();
        for (const key of this.bindings)
            Main.wm.removeKeybinding(key);
        this.action?.destroy();
        this.reset();
    }
    hooks() {
        return {
            open: () => this.guard(() => this.open()),
            close: () => this.close(),
            isOpen: () => !!this.opened,
            page: n => this.page(n),
            setNotesDir: path => {
                this.reset();
                this.root = path;
            },
            notes: () => this.active?.notes,
            board: name => {
                const board = this.active?.board;
                if (name && name !== board.name)
                    board.select(name);
                return board;
            },
            addCard: (col, text) => this.active.board.create(col, text),
            moveCard: (id, col) => this.active.board.move(id, col),
            keyPress: (key, mods) => this.guard(() => this.key(key, mods)),
            capture: text => capture(this, text),
            quick: clipboard => this.guard(() => this.quick(clipboard)),
            fixture: repo => { this.fixture = this.repos = [repo]; },
            setTime: time => {
                this.testTime = time;
                for (const screen of this.screens) screen.board?.render();
            },
            notice: () => this.lastNotice,
            server: Gio.File.new_for_uri(import.meta.url).get_parent().get_parent().get_child('notes-mcp').get_path(),
            typeCapture: text => this.pill.input.set_text(text),
            setSharing: value => this.setSharing(value),
            state: () => ({hidden: this.hidden, pages: this.screens.map(s => s.index),
                grabbed: !!this.grab, capture: !!this.pill, masked: this.pill?.input.clutter_text.opacity === 0}),
            rss: () => Number(new TextDecoder().decode(GLib.file_get_contents('/proc/self/status')[1])
                .match(/VmRSS:\s+(\d+)/)[1]),
        };
    }
}
