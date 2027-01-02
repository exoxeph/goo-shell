import GObject from 'gi://GObject';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import {ISLE, enter} from './settings.js';
import {ink} from './tone.js';
import {Tuck} from './tuck.js';

// CSS pixels, like Isle's open notch shoulder. Set to zero for square corners.
const RADIUS = 22;
/** The bar in the frame's black. */
export const STYLE = 'barstyles-bezel';
const SMEAR = 3;        // how far the notch runs out to each side as it melts into the bar, for each pixel it hangs

function check(island) {
    const box = Main.layoutManager.panelBox;
    const controller = Extension.lookupByUUID(ISLE)?._controller;
    if (controller?._island !== island || typeof controller?._topBar?.blendsIn !== 'boolean' ||
        !Number.isFinite(island?.topInset) || !Number.isFinite(island?._shoulder?.value) ||
        !Number.isFinite(island._width?.value) || !Number.isFinite(island._height?.value) ||
        island.get_parent() !== Main.layoutManager.uiGroup || Main.panel.get_parent() !== box ||
        typeof box.add_style_class_name !== 'function' || box.name !== 'panelBox' || Main.panel.name !== 'panel')
        throw new Error('Missing Isle notch or unexpected panel layout');

    const open = Extension.lookupByUUID('openbar@neuromorph');
    if (open) {
        const prefs = open._settings;
        if (!['position', 'bartype', 'fitts-widgets'].every(key => prefs?.settings_schema?.has_key(key)) ||
            prefs.get_string('position') !== 'Top' || prefs.get_string('bartype') !== 'Islands' ||
            prefs.get_boolean('fitts-widgets'))
            throw new Error('Unexpected Open Bar layout');
    }
    return controller;
}

// Paint just the part outside a quarter circle. Mirror it into each corner.
function corner(right, bottom) {
    const area = new St.DrawingArea({reactive: false, visible: false});
    area.connect('repaint', actor => {
        const [w, h] = actor.get_surface_size();
        const cr = actor.get_context();
        try {
            cr.translate(right ? w : 0, bottom ? h : 0);
            cr.scale(right ? -w : w, bottom ? -h : h);
            cr.setSourceRGB(...ink([0, 0, 0]));
            cr.moveTo(0, 0);
            cr.lineTo(1, 0);
            cr.arcNegative(1, 1, 1, -Math.PI / 2, -Math.PI);
            cr.closePath();
            cr.fill();
        } finally {
            cr.$dispose();
        }
    });
    return area;
}

/** What joins the notch to the frame on one side: its shoulder, and on the way into the bar the side itself, slumped. */
class Join extends St.DrawingArea {
    static {
        GObject.registerClass(this);
    }

    /** `radius` of the shoulder; the slope from `out` beside the notch's edge to `into` it, `deep`, steepest at `bend`; `corner`: the notch's own; `right`: the notch's right side. */
    shape(at) {
        const {_at: was} = this;
        if (was && Object.keys(at).every(key => at[key] === was[key]))
            return;
        const {radius, out, corner, deep, right, edge, y} = at, wide = Math.max(radius, out);
        this.set_size(corner + wide, Math.max(radius, deep));
        this.set_position(right ? edge - corner : edge - wide, y);
        this._at = at;
        this.queue_repaint();
    }

    vfunc_repaint() {
        const cr = this.get_context(), [width] = this.get_surface_size(), {radius: r, out, into, bend, corner, deep, right} = this._at;
        try {
            if (!right) {
                cr.translate(width, 0);
                cr.scale(-1, 1);
            }
            cr.translate(corner, 0);
            cr.setSourceRGB(...ink([0, 0, 0]));
            cr.moveTo(0, 0);
            cr.lineTo(r, 0);
            cr.arcNegative(r, r, r, -Math.PI / 2, -Math.PI);
            cr.closePath();
            cr.fill();
            if (out > 0) {
                cr.moveTo(-corner, 0);
                cr.lineTo(out, 0);
                cr.curveTo(bend, 0, bend, deep, -into, deep);
                cr.lineTo(-corner, deep);
                cr.closePath();
                cr.fill();
            }
        } finally {
            cr.$dispose();
        }
    }
}

export class Bezel {
    corners = [];
    _signals = [];
    _joins = [];
    _island = null;
    _islandSignals = [];
    _joined = false;

    /** `bare`: Venom's goo is the band and its corners (goo.js); only what meets the island is still drawn here. */
    constructor(bare = false) {
        this._bare = bare;
    }

    set bare(bare) {
        if (bare === this._bare)
            return;
        this._bare = bare;
        this.sync();
    }

    /** Whether that goo has come as far as the island. */
    set joined(joined) {
        if (joined === this._joined)
            return;
        this._joined = joined;
        this._syncJoins();
    }

    start(island) {
        const controller = check(island);
        enter();
        this._tuck = new Tuck(controller);
        const layout = Main.layoutManager;
        for (let i = 0; i < 4; i++) {
            const area = corner(i % 2, i >= 2);
            global.stage.add_child(area);
            area.connect('destroy', () => {
                delete this.corners[i];
            });
            this.corners.push(area);
        }

        // The concave corners face each other. Keep them behind Isle and out of its layout.
        for (let i = 0; i < 2; i++) {
            const area = new Join({reactive: false, visible: false});
            layout.uiGroup.insert_child_below(area, island);
            area.connect('destroy', () => {
                delete this._joins[i];
            });
            this._joins.push(area);
        }
        this._watch(island);

        // Follow the panel on the same frame, including Open Bar's windowmax change.
        for (const [actor, signal] of [
            [layout.panelBox, 'notify::allocation'], [layout.panelBox, 'notify::mapped'],
            [layout, 'monitors-changed'], [global.display, 'in-fullscreen-changed'],
            [Main.sessionMode, 'updated'],
        ])
            this._signals.push([actor, actor.connect(signal, () => this.sync())]);
        this.sync();
    }

    update(island) {
        const controller = check(island);
        if (!controller._topBar.blendsIn || controller._pill || controller._settings.get_boolean('island-in-top-bar'))
            throw new Error('Isle is no longer drawing a hanging black notch');
        this._watch(island);
        this._tuck.look();
        this.sync();
    }

    _watch(island) {
        if (this._island === island)
            return;
        for (const id of this._islandSignals)
            this._island.disconnect(id);
        this._islandSignals = [];
        this._island = island;
        if (!island)
            return;
        for (const signal of ['geometry-changed', 'notify::mapped', 'notify::opacity']) {
            this._islandSignals.push(island.connect(signal, () => this._syncJoins()));
        }
        this._islandSignals.push(island.connect('destroy', () => {
            this._island = null;
            this._islandSignals = [];
            this._joins.forEach(area => area.hide());
        }));
    }

    // Isle centres the body and both shoulders as one. Its actor also includes
    // the shoulders, so use the body spring, not the allocation or Home's target.
    // Start at the visible band edge even if Isle's own flare ends inside it.
    _syncJoins() {
        const island = this._island;
        const {primaryMonitor: monitor, panelBox} = Main.layoutManager;
        if (this._bare && !this._joined || !island?.mapped || !island.opacity || !monitor || island._monitor !== monitor ||
            !panelBox.mapped || Main.sessionMode.isLocked || monitor.inFullscreen || island._lift) {
            this._joins.forEach(area => area.hide());
            return;
        }
        const y = panelBox.y + panelBox.height;
        const depth = monitor.y + island._height.value - y;
        const radius = Math.round(Math.min(island._shoulder.value, depth / 2));
        // on its way into the bar it does not only get shorter: its sides slump and run out along the frame
        const gone = Math.max(0, 1 - depth / this._tuck.depth), full = this._tuck.depth;
        const middle = monitor.x + monitor.width / 2;
        const width = island._width.value;
        // at first it is the notch's own rounded side, soon all of the slope is beside it
        const soon = Math.min(1, gone * 2.5), out = gone && Math.round(radius * 0.6 + gone * full * SMEAR), bend = out * 0.45 * soon;
        const corner = Math.ceil(Math.max(0, Math.min(island._radius.value, width / 3))), into = corner * (1 - soon);
        this._joins.forEach((area, i) => {
            area.visible = radius > 0 && width > 0;
            if (!area.visible)
                return;
            area.opacity = island.opacity;
            area.shape({radius, out, into, bend, corner, deep: Math.round(depth), right: i === 1, y,
                edge: i ? Math.floor(middle + width / 2) : Math.ceil(middle - width / 2)});
        });
    }

    sync() {
        this._syncJoins();
        const {primaryMonitor: monitor, panelBox} = Main.layoutManager;
        const size = Math.round(RADIUS * St.ThemeContext.get_for_stage(global.stage).scale_factor);
        const show = !this._bare && monitor && size > 0 && !Main.sessionMode.isLocked && panelBox.mapped &&
            panelBox.height > 0 && !global.display.get_monitor_in_fullscreen(monitor.index);
        this.corners.forEach((area, i) => {
            area.visible = Boolean(show);
            if (!show)
                return;
            area.set_size(size, size);
            area.set_position(monitor.x + (i % 2 ? monitor.width - size : 0),
                i >= 2 ? monitor.y + monitor.height - size : panelBox.y + panelBox.height);
        });
    }

    destroy() {
        this._tuck?.destroy();
        this._watch(null);
        this._joins.forEach(area => area.destroy());
        this._joins.length = 0;
        for (const [actor, id] of this._signals)
            actor.disconnect(id);
        this.corners.forEach(area => area.destroy());
        this.corners.length = this._signals.length = 0;
    }
}
