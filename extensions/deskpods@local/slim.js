// The slim pods of a look, instead of skin.js: the rail, its rows and the pod that is open beside it. To window.js it is a skin that also
// says where everything is.
import Cairo from 'cairo';
import GObject from 'gi://GObject';
import Graphene from 'gi://Graphene';
import Gdk from 'gi://Gdk?version=4.0';
import Gsk from 'gi://Gsk?version=4.0';
import Gtk from 'gi://Gtk?version=4.0';
import {advance} from './motion.js';
import {clamp} from './folds.js';
import {across, beside, capacity, covered, layout, mirrored, SHAPES} from './slim-shape.js';
import {color, glyph, rect, words} from './skin.js';
import {Spring} from './spring.js';

const SLIDE = 14, GLIDE = {stiffness: 300, damping: 34};
const SWELL = 7;            // how far the edge of the rail comes out under the mouse
const size = r => new Graphene.Size({width: r, height: r});

/** The stylesheet of a look, from its colours (deskwidgets, looks/tokens.js). */
export function sheet({skin, colors: c}) {
    const small = skin === 'terminal' ? 4 : 11;
    return `
        window.pods { background: transparent; box-shadow: none; border: none; }
        .pods { color: ${c.hi}; font-size: 13px; font-family: ${skin === 'terminal' ? '"JetBrains Mono", monospace' : 'Inter, sans-serif'}; }
        .pods .title { font-weight: 600; font-size: ${skin === 'terminal' ? 14 : 16}px; }
        .pods .sub { color: ${c.mid}; font-size: 11px; }
        ${skin === 'terminal' ? '.pods gridview child .tile { margin: 0 6px; }' : ''}
        .pods .filename { font-size: ${skin === 'terminal' ? 12 : 11}px; color: ${c.mid}; }
        .pods gridview, .pods scrolledwindow { background: transparent; color: ${c.hi}; }
        .pods gridview child { padding: 3px; border-radius: ${small}px; }
        .pods gridview child:hover, .pods gridview child:selected { background: ${c.up}; color: ${c.hi}; }
        .pods gridview child:hover .filename { color: ${c.hi}; }
        .pods gridview child:selected { box-shadow: inset 0 0 0 1px ${c.accent}; }
        .pods popover > contents, .pods popover > arrow { background: ${c.solid}; color: ${c.hi}; border: 1px solid ${c.edge}; }
        .pods popover > contents { font-size: 13px; border-radius: ${small + 3}px; }
        .pods entry selection { background: ${c.accent}; color: ${c.onAccent}; }
        .pods button, .pods entry { background: ${c.up}; color: ${c.hi}; border: none; box-shadow: none; padding: 5px 10px; border-radius: ${small}px; min-height: 22px; }
        .pods button:hover, .pods button:focus { background: ${c.up}; box-shadow: inset 0 0 0 1px ${c.accent}; }
        .pods button:disabled { color: ${c.low}; }
        .pods entry:focus { box-shadow: inset 0 0 0 1px ${c.accent}; }
        .pods popover button { background: transparent; }
        .pods popover button:hover, .pods popover button:focus { background: ${c.up}; box-shadow: none; }
        .pods popover separator { background: ${c.edge}; min-height: 1px; margin: 2px 8px; }
        .pods popover listview { background: transparent; color: ${c.hi}; }
        .pods popover row:hover, .pods popover row:selected { background: ${c.up}; color: ${c.hi}; }
        .pods .loose .filename { color: white; text-shadow: 0 1px 2px black, 0 0 6px black; }
        .pods .loose gridview child, .pods .loose gridview child:hover { background: transparent; }
        .pods button.quiet { background: transparent; padding: 0; min-height: 24px; min-width: 24px; opacity: 0.6; }
        .pods button.quiet:hover { opacity: 1; box-shadow: none; }
    `;
}

export const Slim = GObject.registerClass(class Slim extends Gtk.Widget {
    /** `dress`: {skin, side, colors, glass: {file, size, at: where the desktop begins in it}}. */
    wear(edge, dress) {
        const c = dress.colors;
        Object.assign(this, {edge, shape: SHAPES[dress.skin], plain: dress.skin === 'terminal', right: dress.side === 'right', rows: [], glass: null});
        this.wide = across(this.shape);
        this.tones = Object.fromEntries(['hi', 'mid', 'low', 'accent', 'up', 'edge'].map(key => [key, color(c[key])]));
        if (dress.glass) {
            try {
                this.glass = {...dress.glass, texture: Gdk.Texture.new_from_filename(dress.glass.file)};
            } catch (e) {
                console.warn('Desk Pods: no glass. ' + e.message);
            }
        }
        this.tones.body = color(this.glass ? c.body : c.shut);
        this.card = {body: color(c.shut), edge: this.tones.edge, round: this.shape.body};
        [this.top, this.high, this.spot] = [0, 0, 0].map(() => new Spring(0, GLIDE));
        this.show = new Spring(0, {...GLIDE, eps: 0.002});
    }

    /** How much room at the edge it takes. */
    get reach() { return this.shape.wide + 8; }
    capacity(height, count) { return capacity(this.shape, height, count); }
    // one place of a wheel's step
    get pitch() { return this.shape.row; }

    /** A frame, `dt` seconds after the last. Whether more follow. */
    paint(dt) {
        const {edge, shape} = this, {strip} = edge, {rows, y, h} = layout(shape, edge.height, strip.length, edge.offset);
        const hot = edge.fences?.peeked?.id ?? edge.hot, live = new Set(), fresh = !this.high.value;
        [this.top.target, this.high.target] = [y, h];
        if (fresh)
            [this.top, this.high].forEach(s => s.reset(s.target));
        let moving = advance([this.top, this.high], dt, edge.animate);
        for (const r of rows) {
            const p = r.more ? null : strip[r.i], rest = shape.wide;
            Object.assign(r, {id: r.more ? `more ${r.ridge}` : p?.id ?? '+', name: p?.name, takes: p?.takes, tab: true, count: p?.kind === 'collection' ? p.items.length : edge.sources.get(p?.id)?.count});
            live.add(r.id);
            r.hot = r.id === hot || r.id === edge.active;
            r.over = r.id === edge.drag?.id;
            // motion.js moves Original's pods, which grow when the mouse is on them: here that growth is the glow
            r.room = rest + 14;
            moving = edge.state(r.id, r).pose(r, {}, dt, edge.animate) || moving;
            r.glow = clamp((r.w - rest) / 14, 0, 1);
            r.w = rest;
            r.cut = !!r.name && this.words(r, r.name).is_ellipsized();
        }
        for (const id of edge.states.keys())
            if (!live.has(id)) edge.states.delete(id);
        this.rows = edge.rows = rows;
        moving = this.open(dt) || moving;
        this.trace();
        this.queue_draw();
        return moving;
    }

    // the pod beside the rail
    open(dt) {
        const {edge, show, spot} = this, row = this.rows.find(r => r.id === (edge.active || edge.closing)), {panel} = edge;
        if (row) {
            this.at = beside(this.shape, edge.height, row.y);
            spot.target = this.at.y;
            if (!show.value)
                spot.reset(spot.target);
        }
        show.target = edge.active && row ? 1 : 0;
        const moving = advance([show, spot], dt, edge.animate), seen = clamp(show.value, 0, 1);
        panel.set_visible(seen > 0);
        panel.set_can_target(!!edge.active);
        if (!seen && edge.closing) {
            edge.closing = null;
            if (edge.child) panel.remove(edge.child);
            edge.child = null;
        }
        if (seen && edge.child && this.at) {
            const {x, y, w, h} = this.box = this.placed({...this.at, x: this.at.x - SLIDE * (1 - seen), y: spot.value});
            panel.clip = [x, y, w, h];
            panel.move(edge.child, x + 12, y + 14);
            panel.set_opacity(seen);
            panel.queue_draw();
            if (edge.focus && seen === 1) {
                edge.focus.grab_focus();
                edge.focus = null;
            }
        }
        this.seen = seen;
        return moving;
    }

    placed(box) { return this.right ? mirrored(box, this.wide) : box; }
    // round where they do not touch the screen's edge
    get corners() { const {round} = this.shape; return this.right ? [round, 0, 0, round] : [0, round, round, 0]; }
    get rail() { return this.placed({x: 0, y: Math.round(this.top.value), w: this.shape.wide, h: Math.round(this.high.value)}); }

    trace() {
        const input = new Cairo.Region();
        if (!this.edge.off) {
            covered(this.rail, this.corners).forEach(run => input.unionRectangle(run));
            if (this.edge.active && this.box)
                covered({...this.placed(this.at), y: Math.round(this.spot.target)}, Array(4).fill(this.shape.body)).forEach(run => input.unionRectangle(run));
        }
        this.input = input;
        this.apply();
    }

    apply() {
        if (this.input) this.get_native()?.get_surface()?.set_input_region(this.input);
    }

    hit(x, y) {
        const {edge, at} = this, inside = r => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
        if (edge.active && at && inside(this.placed(at))) {
            const {tab, ...row} = this.rows.find(r => r.id === edge.active) ?? {};
            return row;
        }
        return inside(this.rail) ? this.rows.find(r => Math.abs(r.y - y) <= r.h / 2) : undefined;
    }

    vfunc_snapshot(s) {
        // a window that draws nothing keeps its last picture
        if (this.edge.off) return s.append_color(new Gdk.RGBA(), rect(0, 0, this.wide, this.get_height()));
        if (!this.rows.length) return;
        this.frames = (this.frames ?? 0) + 1;
        const {rail, tones} = this;
        this.tile(s, rail, this.corners);
        if (this.edge.fences)       // Venom
            this.rows.filter(r => r.glow > 0.02).forEach(r => this.swell(s, r));
        s.push_clip(rect(rail.x, rail.y, rail.w, rail.h));
        for (const r of this.rows) this.label(s, r, rail.x);
        s.pop();
        for (const {lump} of this.rows) {
            if (!lump) continue;
            const x = this.right ? this.wide - lump.x : lump.x, dot = rect(x - lump.radius, lump.y - lump.radius, 2 * lump.radius, 2 * lump.radius);
            s.push_rounded_clip(new Gsk.RoundedRect().init_from_rect(dot, lump.radius));
            s.append_color(tones.accent, dot);
            s.pop();
        }
        if (this.seen && this.edge.child) {
            s.push_opacity(this.seen);
            this.tile(s, this.box, Array(4).fill(this.shape.body));
            s.pop();
        }
    }

    // the rail's edge where the mouse is
    swell(s, {y, h, glow}) {
        const {rail, right, tones} = this, way = right ? -1 : 1, x = (right ? rail.x : rail.x + rail.w) - way, wide = Math.min(38, h * 0.62), out = x + way * SWELL * glow;
        const path = new Gsk.PathBuilder();
        path.move_to(x, y - wide);
        path.cubic_to(x, y - wide * 0.5, out, y - wide * 0.42, out, y);
        path.cubic_to(out, y + wide * 0.42, x, y + wide * 0.5, x, y + wide);
        const line = path.to_path();
        s.push_fill(line, Gsk.FillRule.WINDING);
        this.ground(s, rect(Math.min(x, out), y - wide, SWELL, 2 * wide));
        s.pop();
        s.append_stroke(line, Gsk.Stroke.new(1), tones.edge);
    }

    // the look's colour, or its piece of the wallpaper's glass
    ground(s, box) {
        const {glass, tones} = this;
        if (glass)
            s.append_texture(glass.texture, rect(-glass.at[0] - this.edge.origin, -glass.at[1], ...glass.size));
        else
            s.append_color(tones.body, box);
    }

    // what everything lies on
    tile(s, {x, y, w, h}, corners) {
        const {tones} = this, box = rect(x, y, w, h), round = new Gsk.RoundedRect().init(box, ...corners.map(size));
        s.push_rounded_clip(round);
        this.ground(s, box);
        s.pop();
        const [right, left] = [corners[1] ? 1 : 0, corners[0] ? 1 : 0];
        s.append_border(round, [1, right, 1, left], Array(4).fill(tones.edge));
    }

    words({more}, value, bold = false) {
        const {plain, shape} = this;
        return plain ? words(this, String(value).toLowerCase(), 14, shape.wide - 50, {bold, family: 'JetBrains Mono, monospace', left: true})
            : words(this, value, bold ? 16 : 11, shape.wide - 6, {bold, family: 'Inter, sans-serif'});
    }

    label(s, r, x0) {
        const {tones, plain, shape} = this, lit = r.glow > 0.5 || r.over, put = (layout, x, y, ink) => {
            s.save();
            s.translate(new Graphene.Point({x: Math.round(x), y: Math.round(y)}));
            s.append_layout(layout, ink);
            s.restore();
        };
        const middle = (layout, x, y, ink) => put(layout, x, y - layout.get_pixel_size()[1] / 2, ink);
        if (r.over) {
            const box = rect(x0 + 4, r.y - r.h / 2 + 2, shape.wide - 8, r.h - 4);
            s.push_rounded_clip(new Gsk.RoundedRect().init_from_rect(box, plain ? 4 : 11));
            s.append_color(tones.up, box);
            s.pop();
        }
        if (r.more || r.id === '+') {
            const text = r.more ? `+${r.more}` : '+', big = !r.more;
            middle(words(this, text, big ? 18 : 11, shape.wide - 6, {family: plain ? 'JetBrains Mono, monospace' : 'Inter, sans-serif'}), x0 + 3, r.y, lit ? tones.accent : tones.low);
            return;
        }
        const count = this.words(r, r.count ?? '·', true), strong = r.pulse || r.id === this.edge.active || r.over ? tones.accent : tones.hi;
        if (plain) {
            const [wide] = count.get_pixel_size();
            middle(count, x0 + 31 - wide, r.y, strong);
            if (r.name)
                middle(this.words(r, r.name), x0 + 40, r.y, lit ? tones.hi : tones.mid);
            else if (r.takes)
                glyph(this, s, r.takes, x0 + 40, r.y - 7, lit ? tones.hi : tones.mid);
            return;
        }
        put(count, x0 + 3, r.y - 19, strong);
        if (r.name)
            put(this.words(r, r.name), x0 + 3, r.y + 2, lit ? tones.hi : tones.mid);
        else if (r.takes)
            glyph(this, s, r.takes, x0 + (shape.wide - 13) / 2, r.y + 4, lit ? tones.hi : tones.mid);
    }
});
