// The first look round: the screen dims except for one real thing, and a card says what it is for. The cat, if it is on,
// stands on the card and points, until it is its own turn to be shown.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {VERTICAL} from './vertical.js';
import {place} from './placing.js';
import {steps} from './steps.js';

const DIM = 0.62, ROUND = 16, PAD = 6, MOVE = 340, WIDTH = 300, CAT = 1.15;     // css px, ms, css px a cat unit

export class Tour {
    /** `done()` when it was seen to the end or closed by hand, not when a lock ended it. */
    constructor(done) {
        this._done = done;
    }

    /** All of it, or the steps named in `only`. */
    open(only = null) {
        if (this._actor || Main.sessionMode.isLocked)
            return false;
        this._steps = steps().filter(step => !only || only.includes(step.id));
        if (!this._steps.length)
            return false;
        this._scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        Main.overview.hide();
        const {x, y, width, height} = this._monitor = Main.layoutManager.primaryMonitor;
        const root = this._actor = new St.Widget({name: 'gooTour', reactive: true, x, y, width, height,
            layout_manager: new Clutter.FixedLayout()});
        const dim = `background-color: rgba(0, 0, 0, ${DIM});`;
        this._sides = Array.from({length: 4}, () => new St.Widget({style: dim}));
        this._corners = Array.from({length: 4}, (_, i) => this._corner(i));
        this._ring = new St.Widget({style_class: 'goo-tour-ring'});
        this._make();
        for (const actor of [...this._sides, ...this._corners, this._ring, this._card])
            root.add_child(actor);
        root.connect('captured-event', (_, event) => this._key(event));
        this._monitors = Main.layoutManager.connect('monitors-changed', () => this.destroy());
        Main.layoutManager.addTopChrome(root);
        this._grab = Main.pushModal(root);
        global.focus_manager.add_group(this._card);
        this._clock = new Clutter.Timeline({actor: root, duration: MOVE});
        this._clock.connect('new-frame', () => this._lay(this._clock.get_progress()));
        this._clock.connect('completed', () => this._lay(1));
        root.opacity = 0;
        root.ease({opacity: 255, duration: 220, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        this._cat();
        this._show(0);
        return true;
    }

    // the outside of a rounded corner, so that the hole in the dimming is round
    _corner(i) {
        const size = ROUND * this._scale, area = new St.DrawingArea({width: size, height: size});
        area.connect('repaint', () => {
            const cr = area.get_context(), cx = i % 2 ? 0 : size, cy = i > 1 ? 0 : size;
            cr.setSourceRGBA(0, 0, 0, DIM);
            // the square's far corner, and back along the arc
            const [fx, fy] = [i % 2 ? size : 0, i > 1 ? size : 0], start = [Math.PI, 1.5 * Math.PI, 0.5 * Math.PI, 0][i];
            cr.moveTo(fx, fy);
            cr.arc(cx, cy, size, start, start + Math.PI / 2);
            cr.closePath();
            cr.fill();
            cr.$dispose();
        });
        return area;
    }

    _make() {
        const card = this._card = new St.BoxLayout({style_class: 'goo-sheet goo-tour', ...VERTICAL, reactive: true,
            style: `width: ${WIDTH}px;`});
        this._title = new St.Label({style_class: 'goo-title'});
        this._text = new St.Label({style_class: 'goo-tour-text'});
        Object.assign(this._text.clutter_text, {line_wrap: true, ellipsize: Pango.EllipsizeMode.NONE});
        card.add_child(this._title);
        card.add_child(this._text);
        const row = new St.BoxLayout({style_class: 'goo-buttons'});
        this._dots = new St.Label({style_class: 'goo-hint', x_expand: true, x_align: Clutter.ActorAlign.START, y_align: Clutter.ActorAlign.CENTER});
        row.add_child(this._dots);
        const button = (label, act, style = 'goo-button') => {
            const b = new St.Button({label, style_class: style, can_focus: true});
            b.connect('clicked', act);
            row.add_child(b);
            return b;
        };
        this._skip = button('Skip', () => this.close());
        this._back = button('Back', () => this._show(this._at - 1));
        this._next = button('Next', () => this._go(), 'goo-button goo-primary');
        card.add_child(row);
    }

    _cat() {
        const ext = Main.extensionManager.lookup('goocat@local'), goo = ext?.state === 1 ? ext.stateObj : null;
        if (!goo?.make || !St.Settings.get().enable_animations)
            return;
        const came = goo.lend(() => {
            if (!this._actor || !this._lent)
                return;
            this._figure = goo.make(CAT * this._scale);
            this._figure.hit.reactive = false;
            this._actor.add_child(this._figure.actor);
            this._stand();
            this._figure.hold('sit');
            this._point();
        }, () => this._sendHome(false));
        this._lent = came ? goo : null;
    }

    _stand() {
        const [x, y] = this._cardAt;
        this._figure?.put(x + 62 * this._scale, y + 5 * this._scale);
    }

    _point() {
        const to = this._to.hole;
        if (!this._figure)
            return;
        if (to) {
            this._figure.face([this._monitor.x + (to[0] + to[2]) / 2, this._monitor.y + (to[1] + to[3]) / 2]);
            this._figure.play('tap');
        } else {
            this._figure.face(null);
        }
    }

    _sendHome(back = true) {
        const goo = this._lent;
        this._lent = null;
        this._figure?.destroy();
        this._figure = null;
        if (goo && back)
            goo.giveBack();
    }

    _go() {
        if (this._at + 1 < this._steps.length)
            this._show(this._at + 1);
        else
            this.close();
    }

    _show(at, tries = 4) {
        if (at < 0 || !this._actor)
            return;
        this._forget();
        this._at = at;
        const step = this._steps[at], s = this._scale, {x: ox, y: oy, width, height} = this._monitor;
        if (step.id === 'cat' && this._lent)
            this._sendHome();
        let found = null;
        try {
            found = step.find();
        } catch {
            // gone since: told without showing it
        }
        // it may be on its way home from this very card
        if (!found && step.id === 'cat' && tries) {
            this._wait = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 500, () => {
                this._wait = 0;
                this._show(at, tries - 1);
                return GLib.SOURCE_REMOVE;
            });
        }
        this._title.text = step.title;
        this._text.text = step.text;
        this._dots.text = `${at + 1} of ${this._steps.length}`;
        this._back.visible = at > 0;
        const last = at === this._steps.length - 1;
        this._skip.visible = !last;
        this._next.label = last ? 'Done' : 'Next';
        const hole = found && [Math.max(0, found[0] - ox - PAD * s), Math.max(0, found[1] - oy - PAD * s),
            Math.min(width, found[2] - ox + PAD * s), Math.min(height, found[3] - oy + PAD * s)].map(Math.round);
        this._card.set_height(-1);
        // wrapped text that is not told its width asks for one line's height
        const inner = WIDTH * s;
        this._text.set_height(-1);
        this._text.set_size(inner, this._text.get_preferred_height(inner)[1]);
        const [, w] = this._card.get_preferred_width(-1), [, h] = this._card.get_preferred_height(w);
        const card = place(hole, w, h, [0, 0, width, height], this._lent && step.id !== 'cat' ? 74 * s : 0);
        const middle = hole ? [(hole[0] + hole[2]) / 2, (hole[1] + hole[3]) / 2] : null;
        const from = this._hole;
        this._from = {hole: from ?? (hole ? [middle[0], middle[1], middle[0], middle[1]] : null), card: this._cardAt ?? card};
        this._to = {hole, card};
        // to or from nothing: the hole closes where it was
        if (!hole && from)
            this._to.shut = [(from[0] + from[2]) / 2, (from[1] + from[3]) / 2, (from[0] + from[2]) / 2, (from[1] + from[3]) / 2];
        this._clock.stop();
        if (St.Settings.get().enable_animations && this._cardAt) {
            this._clock.rewind();
            this._clock.start();
        } else {
            this._lay(1);
        }
        this._point();
        this._next.grab_key_focus();
    }

    _forget() {
        if (this._wait)
            GLib.source_remove(this._wait);
        this._wait = 0;
    }

    _lay(t) {
        const k = 1 - (1 - t) ** 3, between = (a, b) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
        const {width, height} = this._monitor, s = this._scale, to = this._to.hole ?? this._to.shut;
        const hole = t >= 1 ? this._to.hole : this._from.hole && to ? between(this._from.hole, to) : null;
        this._hole = hole;
        const [l, t_, r, b] = hole ?? [0, 0, 0, 0], [top, bottom, left, right] = this._sides;
        const put = (a, x, y, w, h) => {
            a.set_position(x, y);
            a.set_size(w, h);
            a.visible = w > 0 && h > 0;
        };
        if (hole) {
            put(top, 0, 0, width, t_);
            put(bottom, 0, b, width, height - b);
            put(left, 0, t_, l, b - t_);
            put(right, r, t_, width - r, b - t_);
        } else {
            put(top, 0, 0, width, height);
            [bottom, left, right].forEach(a => a.hide());
        }
        const size = ROUND * s, round = !!hole && r - l >= 2 * size && b - t_ >= 2 * size;
        this._corners.forEach((a, i) => {
            a.visible = round;
            a.set_position(i % 2 ? r - size : l, i > 1 ? b - size : t_);
        });
        this._ring.visible = round;
        this._ring.set_position(l, t_);
        this._ring.set_size(r - l, b - t_);
        this._cardAt = between(this._from.card, this._to.card);
        this._card.set_position(...this._cardAt);
        this._stand();
    }

    _key(event) {
        if (event.type() !== Clutter.EventType.KEY_PRESS)
            return Clutter.EVENT_PROPAGATE;
        const key = event.get_key_symbol();
        if (key === Clutter.KEY_Escape)
            this.close();
        else if (key === Clutter.KEY_Right)
            this._go();
        else if (key === Clutter.KEY_Left)
            this._show(this._at - 1);
        else
            return Clutter.EVENT_PROPAGATE;
        return Clutter.EVENT_STOP;
    }

    close() {
        if (!this._actor)
            return;
        this.destroy();
        this._done();
    }

    destroy() {
        const actor = this._actor;
        if (!actor)
            return;
        this._actor = null;
        this._forget();
        this._clock.stop();
        this._clock = null;
        Main.layoutManager.disconnect(this._monitors);
        Main.popModal(this._grab);
        this._grab = null;
        this._sendHome();
        this._hole = this._cardAt = null;
        Main.layoutManager.removeChrome(actor);
        actor.destroy();
    }
}
