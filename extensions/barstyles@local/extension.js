import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import Cairo from 'cairo';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {Bezel, STYLE as BEZEL} from './bezel.js';
import {Goo} from './goo.js';
import {Pills} from './pills.js';
import {restore} from './settings.js';
import {ink, toned} from './tone.js';

const VERTICAL = 'orientation' in St.BoxLayout.prototype
    ? {orientation: Clutter.Orientation.VERTICAL} : {vertical: true};

const STYLES = [
    ['spread', 'Spread'],
    ['grouped', 'Grouped'],
    ['capsule', 'Island'],
    ['bezel', 'Bezel'],
];

// A tiny picture of each top bar on a dark screen: the island in the middle, the icon groups as white pills.
function sketch(area, mode) {
    const [width, height] = area.get_surface_size();
    const cr = area.get_context();
    try {
        cr.scale(width / 72, height / 40);
        const round = (x, y, w, h, r) => {
            cr.newSubPath();
            cr.arc(x + w - r, y + r, r, -Math.PI / 2, 0);
            cr.arc(x + w - r, y + h - r, r, 0, Math.PI / 2);
            cr.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
            cr.arc(x + r, y + r, r, Math.PI, 1.5 * Math.PI);
            cr.closePath();
        };
        round(0, 0, 72, 40, 7);
        cr.clip();
        cr.setSourceRGB(0.17, 0.19, 0.24);
        cr.paint();
        const island = () => {
            cr.setSourceRGB(...ink([0, 0, 0]));
            round(26, mode === 'bezel' ? 5 : 0, 20, 9, 4.5);
            cr.fill();
        };
        const pills = inset => {
            cr.setSourceRGB(0.91, 0.97, 1);
            round(inset, 3, 14, 4, 2);
            round(72 - inset - 14, 3, 14, 4, 2);
            cr.fill();
        };
        if (mode === 'bezel') {
            cr.setSourceRGB(...ink([0, 0, 0]));
            cr.rectangle(0, 0, 72, 40);
            round(4, 6, 64, 30, 5);
            cr.setFillRule(Cairo.FillRule.EVEN_ODD);
            cr.fill();
            cr.setFillRule(Cairo.FillRule.WINDING);
            island();
        } else if (mode === 'capsule') {
            cr.setSourceRGB(...ink([0, 0, 0]));
            round(8, 0, 56, 10, 5);
            cr.fill();
            cr.setSourceRGB(...ink([0.91, 0.97, 1]));
            for (const x of [14, 18, 22, 50, 54, 58])
                round(x - 1.2, 3.8, 2.4, 2.4, 1.2);
            cr.fill();
        } else {
            island();
            pills(mode === 'spread' ? 3 : 11);
        }
    } finally {
        cr.$dispose();
    }
}

// The wallpaper picker lives in the desktop widgets add-on (deskwidgets@local), when it is running.
const looks = () => Main.extensionManager.lookup('deskwidgets@local')?.stateObj?.looks ?? null;
const GAP = 8;

export default toned(class BarStyles extends Extension {
    enable() {
        if (this._on)           // GNOME can tell it twice to start, or to stop, when its rounds of restarts overlap
            return;
        this._on = true;
        this._file = GLib.build_filenamev([GLib.get_user_config_dir(), 'barstyle']);
        this._mode = 'spread';
        try {
            const saved = new TextDecoder().decode(GLib.file_get_contents(this._file)[1]).trim();
            if (STYLES.some(([id]) => id === saved))
                this._mode = saved;
        } catch {
            // no saved choice yet
        }

        this._warned = false;
        this._worked = false;
        this._bezel = null;
        this._pills = null;
        this._middle = this._lastIsland = null;
        this._dead = new WeakSet();
        this._moved = new Map();
        // Isle may start after us on login or unlock.
        this._waitUntil = GLib.get_monotonic_time() + 5000000;
        // now, while all of the bar is dressed anyway, and not when Isle has come: that would be seen
        if (this._mode === 'bezel')
            Main.layoutManager.panelBox.add_style_class_name(BEZEL);
        else
            this._restore();

        this._capsule = new St.Widget({
            style: ink('background-color: #000000; border-radius: 0 0 18px 18px;'),
            visible: false,
        });
        Main.uiGroup.insert_child_below(this._capsule, Main.layoutManager.panelBox);

        this._button = new PanelMenu.Button(0.5, 'Bar style');
        this._button.add_child(new St.Icon({icon_name: 'view-grid-symbolic', style_class: 'system-status-icon'}));
        this._button.connect('destroy', () => {
            // Shell can tear down the panel before the last timer tick at shutdown.
            if (this._timer)
                GLib.source_remove(this._timer);
            this._timer = 0;
            this._button = null;
        });
        try {
            this._buildMenu();
        } catch (e) {
            this._button.destroy();
            this._capsule.destroy();
            throw e;
        }
        Main.panel.addToStatusArea(this.uuid, this._button, 0, 'right');

        // In the grouped and one-island looks most of the bar is empty, see-through space; GNOME still grabs the
        // maximised window under a press there (to drag it off the bar), which makes it twitch on every stray click.
        // Only the spread-out bar keeps that.
        this._covered = new Map();
        if (typeof Main.panel._tryDragWindow === 'function') {
            const drag = Main.panel._tryDragWindow;
            this._originalDrag = Object.getOwnPropertyDescriptor(Main.panel, '_tryDragWindow');
            this._drag = event => this._mode === 'spread' || global.zorinTaskbar?.panels?.some(p => p.panel === Main.panel)
                ? drag.call(Main.panel, event) : Clutter.EVENT_PROPAGATE;
            Main.panel._tryDragWindow = this._drag;
        } else {
            // Newer panels use a named gesture instead of _tryDragWindow.
            this._gesture = Main.panel.get_action?.('window-drag');
            this._dragEnabled = this._gesture?.enabled;
        }

        if (GLib.getenv('SHOT_OUT') !== null) {
            globalThis.__barstylesTest = {
                setMode: id => this._select(id),
                mode: () => this._mode,
                corners: () => [...(this._bezel?.corners ?? [])],
            };
        }

        this._pills = new Pills();
        this._goo = new Goo(() => {
            this._soon = true;
        });

        // icons come and go and the island changes width, so keep the layout current: soon after the bar asks to be laid
        // out again, and once a second in case something moved without saying so
        this._soon = false;
        const soon = () => {
            this._soon = true;      // returns nothing: a listener that answers true keeps GNOME’s events from everyone after it
        };
        for (const box of [Main.panel._leftBox, Main.panel._centerBox, Main.panel._rightBox, Main.layoutManager.panelBox]) {
            box.connectObject('queue-relayout', soon, 'notify::allocation', soon, 'notify::visible', soon,
                'child-added', soon, 'child-removed', soon, this);
        }
        Main.overview.connectObject('showing', soon, 'hidden', soon, this);
        let ticks = 0;
        this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 200, () => {
            if (this._soon || ++ticks >= 5) {
                ticks = 0;
                this._soon = false;
                this._apply();
            }
            return GLib.SOURCE_CONTINUE;
        });
        this._apply();
    }

    disable() {
        if (!this._on)
            return;
        this._on = false;
        if (this._pickerIdle)
            GLib.source_remove(this._pickerIdle);
        this._pickerIdle = 0;
        if (GLib.getenv('SHOT_OUT') !== null)
            delete globalThis.__barstylesTest;
        for (const from of [Main.panel._leftBox, Main.panel._centerBox, Main.panel._rightBox, Main.layoutManager.panelBox, Main.overview])
            from.disconnectObject(this);
        if (this._drag && Main.panel._tryDragWindow === this._drag) {
            if (this._originalDrag)
                Object.defineProperty(Main.panel, '_tryDragWindow', this._originalDrag);
            else
                delete Main.panel._tryDragWindow;
        }
        this._drag = null;
        this._goo?.leave();
        this._goo = null;
        this._pills?.destroy();
        this._pills = null;
        this._standAside();
        this._gesture = null;
        this._capsule.destroy();
        this._tuck(false);
        this._button?.destroy();
        this._capsule = this._button = null;
        this._tiles = this._looksItem = this._mode = null;
    }

    // ---- the menu: four pictures of the top bar, then Wallpaper & feel ----
    // (other add-ons add their own items below these, e.g. Goo Shell settings)

    _buildMenu() {
        const menu = this._button.menu;
        const section = new PopupMenu.PopupBaseMenuItem({reactive: false, can_focus: false, style_class: 'barstyles-tiles-item'});
        const column = new St.BoxLayout({...VERTICAL, x_expand: true, style_class: 'barstyles-tiles-column'});
        column.add_child(new St.Label({text: 'TOP BAR', style_class: 'barstyles-heading'}));
        const row = new St.BoxLayout({style_class: 'barstyles-tiles', x_expand: true});
        this._tiles = new Map();
        for (const [id, label] of STYLES) {
            const picture = new St.DrawingArea({style_class: 'barstyles-sketch'});
            picture.connect('repaint', () => sketch(picture, id));
            const inside = new St.BoxLayout({...VERTICAL, style_class: 'barstyles-tile-box'});
            inside.add_child(picture);
            inside.add_child(new St.Label({text: label, style_class: 'barstyles-tile-label', x_align: Clutter.ActorAlign.CENTER}));
            const tile = new St.Button({style_class: 'barstyles-tile', can_focus: true, child: inside,
                x_expand: true, accessible_name: 'Top bar: ' + label});
            tile.connect('clicked', () => this._select(id));
            row.add_child(tile);
            this._tiles.set(id, tile);
        }
        column.add_child(row);
        section.add_child(column);
        menu.addMenuItem(section);
        this._looksItem = new PopupMenu.PopupMenuItem('Wallpaper & feel');
        this._looksItem.connect('activate', () => {
            // after the menu has closed, so the picker can take the keyboard
            this._pickerIdle = GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                this._pickerIdle = 0;
                try {
                    looks()?.picker.open();
                } catch (e) {
                    console.error('barstyles: wallpaper picker: ' + e.message);
                }
                return GLib.SOURCE_REMOVE;
            });
        });
        menu.addMenuItem(this._looksItem);
        menu.connect('open-state-changed', (_, open) => {
            if (open) {
                this._looksItem.visible = !!looks();
                this._paintTiles();
            }
        });
        this._paintTiles();
    }

    _paintTiles() {
        // the chosen tile is ringed in the desktop's accent (the wallpaper picker writes it)
        let accent = '#8fd8f2';
        try {
            const saved = new TextDecoder().decode(GLib.file_get_contents(
                GLib.build_filenamev([GLib.get_user_config_dir(), 'goo-accent']))[1]).trim();
            if (/^#[0-9a-f]{6}$/i.test(saved))
                accent = saved;
        } catch {
            // no feel chosen yet
        }
        for (const [id, tile] of this._tiles) {
            if (id === this._mode) {
                tile.add_style_pseudo_class('checked');
                tile.style = ink(`border-color: ${accent};`);
            } else {
                tile.remove_style_pseudo_class('checked');
                tile.style = null;
            }
        }
    }

    /** For other add-ons (the wallpaper picker): the styles, the one in use, and a way to choose one. */
    get styles() {
        return this._button ? STYLES : null;
    }

    get mode() {
        return this._mode;
    }

    select(id) {
        if (this._button && STYLES.some(([each]) => each === id))
            this._select(id);
    }

    _select(id) {
        if (!STYLES.some(([style]) => style === id))
            throw new Error(`Unknown bar style ${id}`);
        this._mode = id;
        if (this._goo.on) {
            this._arrange();
            Main.panel.get_allocation_box();        // lays them out now: the goo sets off for where they will be
        }
        this._apply();
        GLib.file_set_contents(this._file, this._mode);
    }

    _warn(error) {
        if (!this._warned)
            console.warn(`Bar Styles: ${error.message}`);
        this._warned = true;
    }

    _restore() {
        try {
            restore();
        } catch (error) {
            this._warn(error);
        }
    }

    _leaveBezel() {
        this._bezel?.destroy();
        this._bezel = null;
        Main.layoutManager.panelBox.remove_style_class_name(BEZEL);
        // they stay over a lock: Isle would dress its bar anew for each of them just after the desktop is back
        if (!Main.sessionMode.isLocked)
            this._restore();
    }

    _syncBezel() {
        if (this._mode !== 'bezel') {
            if (Main.layoutManager.panelBox.has_style_class_name(BEZEL))
                this._leaveBezel();
            return;
        }
        try {
            if (this._bezel) {
                this._bezel.update(this._watched);
                this._bezel.bare = this._goo.on;
                this._bezel.joined = this._goo.joined;
                this._worked = true;
            } else {
                if (!this._watched && GLib.get_monotonic_time() < this._waitUntil)
                    return;
                Main.layoutManager.panelBox.add_style_class_name(BEZEL);
                this._bezel = new Bezel(this._goo.on);
                this._bezel.start(this._watched);
            }
        } catch (error) {
            this._leaveBezel();
            // Isle comes and goes with a lock, a moment before or after this add-on. Only once per time that it worked: an Isle
            // set up so that it never can must not be tried for ever
            if (this._worked)
                this._waitUntil = GLib.get_monotonic_time() + 5000000;
            this._worked = false;
            if (GLib.get_monotonic_time() < this._waitUntil) {
                this._soon = true;
                return;
            }
            this._mode = 'grouped';
            this._warn(error);
        }
    }

    // Isle's island on screen, its curved shoulders included and a margin round it (while it grows it draws a little
    // past its own size), as [left, right] in stage pixels; null if not there. Also starts following its size.
    _island() {
        const island = Main.layoutManager.uiGroup.get_children().find(a =>
            !this._dead.has(a) && a.name === 'isleIsland');
        this._watch(island);
        if (!island?.visible || !island.mapped)
            return null;
        // the island's own size lags while it grows: what it holds is already laid out at the new size, so its
        // reach is the widest of it and what it holds (two levels down)
        let [left, right] = [Infinity, -Infinity];
        const reach = (actor, depth) => {
            if (!actor.visible)
                return;
            const [ax] = actor.get_transformed_position();
            const [aw, ah] = actor.get_transformed_size();
            if (Number.isFinite(ax) && aw > 1 && ah > 1) {
                left = Math.min(left, ax);
                right = Math.max(right, ax + aw);
            }
            if (depth > 0)
                actor.get_children().forEach(child => reach(child, depth - 1));
        };
        reach(island, 2);
        if (!Number.isFinite(left) || right <= left)
            return null;
        // only while its size is changing (and a moment after) does it draw past its own size: a margin then; at
        // rest its own edge, so the icons sitting right beside it stay
        const now = GLib.get_monotonic_time();
        if (this._lastIsland?.[0] !== left || this._lastIsland?.[1] !== right) {
            this._lastIsland = [left, right];
            this._islandMoved = now;
        }
        const changing = now - (this._islandMoved ?? 0) < 400000;
        if (changing)
            this._soon = true;   // its margin goes again once it rests
        const margin = changing ? 48 * St.ThemeContext.get_for_stage(global.stage).scale_factor : 0;
        return [left - margin, right + margin];
    }

    // whether the pointer is on Isle's island (all of it, as big as it is drawn right now)
    _hoveringIsland() {
        const island = this._watched;
        if (!island?.visible || !island.mapped)
            return false;
        const [x, y] = island.get_transformed_position();
        const [w, h] = island.get_transformed_size();
        const [px, py] = global.get_pointer();
        return px >= x && px <= x + w && py >= y && py <= y + h;
    }

    // the island grows fast: what it covers is looked at again as soon as its size changes, not on the next tick
    _watch(island) {
        if (island === this._watched)
            return;
        if (this._watched) {
            this._watched.disconnect(this._watchId);
            this._watched.disconnect(this._destroyId);
        }
        this._watched = island ?? null;
        this._watchId = island?.connect('notify::allocation', () => this._cover(this._island())) ?? 0;
        this._destroyId = island?.connect('destroy', () => {
            this._dead.add(island);
            this._watched = null;
            this._uncover(new Set());
        }) ?? 0;
    }

    // slides a side to its place instead of jumping there (the island grows and shrinks smoothly too)
    _shift(box, to) {
        if (box._barstylesShift === to)
            return;
        // the first placement after login or unlock is instant: the icons are simply where they belong, instead of
        // sliding in from the bar's ends every time the screen is unlocked
        const first = box._barstylesShift === undefined;
        box._barstylesShift = to;
        box.remove_transition('translation-x');
        if (first || this._goo.on)
            box.translation_x = to;
        else
            box.ease({translation_x: to, duration: 220, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
    }

    // Isle draws over the icons itself. Give it a little room for clicks and hovers without hiding anything.
    _cover(island) {
        const under = new Set();
        // Anything inside can take clicks on its own, and children can come and go while covered.
        const include = actor => {
            if (this._dead.has(actor))
                return;
            under.add(actor);
            actor.get_children().forEach(include);
        };
        if (island) {
            for (const box of [Main.panel._leftBox, Main.panel._rightBox]) {
                // where each icon will be once its side has slid to its place
                const shift = (box._barstylesShift ?? 0) - box.translation_x;
                for (const item of box.get_children()) {
                    if (this._dead.has(item) || !item.visible || !item.mapped)
                        continue;
                    const x = item.get_transformed_position()[0] - item.translation_x;
                    const [w] = item.get_transformed_size();
                    if (w > 1 && x + shift < island[1] && x + shift + w > island[0])
                        include(item);
                }
            }
        }
        // A reactive change can dismiss a menu. Watch the whole set before changing any of it.
        for (const actor of under) {
            if (this._dead.has(actor))
                continue;
            if (!this._covered.has(actor)) {
                const id = actor.connect('destroy', () => {
                    this._dead.add(actor);
                    this._covered.delete(actor);
                });
                this._covered.set(actor, {reactive: actor.reactive, id});
            }
        }
        this._uncover(under);
        for (const actor of under) {
            if (this._covered.has(actor))
                actor.reactive = false;
        }
    }

    // Give each actor back its own setting, even if it has since moved to another icon.
    _uncover(keep) {
        for (const [actor, {reactive, id}] of this._covered) {
            if (keep.has(actor))
                continue;
            this._covered.delete(actor);
            actor.disconnect(id);
            actor.reactive = reactive;
        }
    }

    // Move the icons nearest the notch to the left until both sides weigh about the same.
    _balance(split) {
        const left = Main.panel._leftBox, right = Main.panel._rightBox;
        // A panel item can go away while it lives on the other side, even between ticks.
        const forget = actor => {
            actor.disconnect(this._moved.get(actor));
            this._moved.delete(actor);
        };
        for (const actor of this._moved.keys()) {
            if (actor.get_parent() !== left)
                forget(actor);
        }
        const children = right.get_children().filter(a => !this._dead.has(a));
        const quick = Main.panel.statusArea.quickSettings?.container;
        const items = [...this._moved.keys(), ...children.filter(a => a !== quick)];
        const widths = new Map();   // asked for many times below
        const width = a => {
            if (!widths.has(a))
                widths.set(a, !this._dead.has(a) && a.visible ? a.get_preferred_width(-1)[1] : 0);
            return widths.get(a);
        };
        const sum = list => list.reduce((s, a) => s + width(a), 0);
        const own = sum(left.get_children().filter(a => !this._moved.has(a)));
        let best = 0;
        if (split && children.includes(quick)) {
            let smallest = Infinity;
            for (let k = 0; k <= items.length; k++) {
                const diff = Math.abs(own + sum(items.slice(0, k)) - (width(quick) + sum(items.slice(k))));
                if (diff < smallest) {
                    smallest = diff;
                    best = k;
                }
            }
        }
        const toLeft = items.slice(0, best);
        for (const a of items.slice(best).reverse()) {
            if (this._moved.has(a)) {
                left.remove_child(a);
                if (this._moved.has(a)) {
                    forget(a);
                    right.insert_child_at_index(a, 0);
                }
            }
        }
        for (const a of toLeft) {
            if (!this._dead.has(a) && !this._moved.has(a) && right.get_children().includes(a)) {
                this._moved.set(a, a.connect('destroy', () => {
                    this._dead.add(a);
                    this._moved.delete(a);
                }));
                right.remove_child(a);
                if (this._moved.has(a))
                    left.add_child(a);
            }
        }
    }

    // Our top bar buttons would only crowd a taskbar. Their menus and shortcuts still work from elsewhere.
    _tuck(hide) {
        this._tucked ??= new Map();
        const wanted = hide ? [this.uuid, 'codepulse@local', 'deskwidgets-dashboard']
            .map(role => Main.panel.statusArea[role]?.container).filter(Boolean) : [];
        for (const actor of wanted) {
            if (!this._tucked.has(actor))
                this._tucked.set(actor, actor.connect('destroy', () => this._tucked.delete(actor)));
            actor.hide();
        }
        if (!hide) {
            for (const [actor, id] of this._tucked) {
                actor.disconnect(id);
                actor.show();
            }
            this._tucked.clear();
        }
    }

    // Everything _apply() arranges, undone. The chosen style is kept for when there is a top bar again.
    _standAside() {
        this._goo?.leave();
        this._leaveBezel();
        this._watch(null);
        this._uncover(new Set());
        this._balance(false);
        if (this._gesture)
            this._gesture.enabled = this._dragEnabled;
        for (const box of [Main.panel._leftBox, Main.panel._rightBox]) {
            box.remove_transition('translation-x');
            box.translation_x = 0;
            delete box._barstylesShift;
        }
        this._capsule.visible = false;
        this._middle = null;
    }

    _apply() {
        // Most Zorin layouts have no separate top bar: Main.panel is then the taskbar itself, and arranging it
        // would push Zorin's own buttons on top of each other. Leave it alone until a top bar is back.
        const merged = Boolean(global.zorinTaskbar?.panels?.some(p => p.panel === Main.panel));
        this._tuck(merged);
        this._pills.aside = merged;
        if (merged) {
            this._standAside();
            return;
        }
        this._goo.ask();
        const laid = this._arrange();
        if (laid)
            this._goo.lay(laid);
    }

    // everything in its place; where the island and the slab are, or null while the bar is still being laid out
    _arrange() {
        const panel = Main.panel;
        const left = panel._leftBox, center = panel._centerBox, right = panel._rightBox;
        const island = this._island();
        this._syncBezel();
        const grouped = this._mode === 'grouped' || this._mode === 'capsule';
        if (this._button?.menu.isOpen)
            this._paintTiles();
        if (this._gesture)
            this._gesture.enabled = this._dragEnabled && this._mode === 'spread';
        this._balance(grouped);

        let leftShift = 0, rightShift = 0, start = 0, end = 0;
        // the icons gather round the middle of the bar, where Isle keeps room for its island at rest; when the island
        // grows over them for a moment (hovered, an alert) they stay put, hidden under it and taking no clicks
        let [middleStart, middleEnd] = [center.x, center.x + center.width];
        // While the bar re-lays itself out (a menu or the overview opening, the screen locking) its boxes can report a
        // stale place for a frame, e.g. the right-hand group at x = 0 or an empty middle. Taking that at face value
        // sent a group flying to the bar's end and back. Hold the icons where they are until the layout makes sense.
        const settled = center.width > 0 && middleStart > 0 && left.x + left.width <= middleStart + 1 &&
            right.x >= middleEnd - 1;
        if (grouped && !settled) {
            this._soon = true;
            this._cover(island);
            return null;
        }
        // Isle makes room in the middle as it grows; while the pointer is on it (a hover that will pass) the icons
        // stay where they are and the island grows over them, instead of sliding out and back. A lasting change
        // (music, a longer clock) is followed once the pointer is elsewhere.
        if (this._hoveringIsland() && this._middle) {
            [middleStart, middleEnd] = this._middle;
            this._soon = true;
        } else {
            this._middle = [middleStart, middleEnd];
        }
        if (grouped && middleEnd > middleStart) {
            const gap = GAP * St.ThemeContext.get_for_stage(global.stage).scale_factor;
            const leftWidth = Math.min(left.width, left.get_preferred_width(-1)[1]);
            const rightWidth = Math.min(right.width, right.get_preferred_width(-1)[1]);
            // never further out than their own place at the bar's ends
            leftShift = Math.max(0, Math.round(middleStart - gap - (left.x + leftWidth)));
            rightShift = Math.min(0, Math.round(middleEnd + gap - (right.x + right.width - rightWidth)));
            // as impasto does: both sides get the wider one's room, so the notch stays in the middle
            const half = Math.max(leftWidth, rightWidth) + 2 * gap;
            start = middleStart - half;
            end = middleEnd + half;
        }
        this._shift(left, leftShift);
        this._shift(right, rightShift);
        this._cover(island);

        const box = Main.layoutManager.panelBox;
        const shown = box.visible && !Main.overview.visible, show = this._mode === 'capsule' && end > start && shown && !this._goo.on;
        this._capsule.visible = show;
        if (show) {
            this._capsule.set_position(box.x + panel.x + start, box.y);
            this._capsule.set_size(end - start, panel.height);
        }
        const at = box.x + panel.x + (middleStart + middleEnd) / 2, wide = Math.min(middleEnd - middleStart, this._watched?._width?.value || Infinity) / 2;
        return {mode: this._mode, isle: this._watched ? [at - wide, at + wide] : null, half: (end - start) / 2, shown};
    }
});
