import Cairo from 'cairo';
import GObject from 'gi://GObject';
import Graphene from 'gi://Graphene';
import Gtk from 'gi://Gtk?version=4.0';
import Gdk from 'gi://Gdk?version=4.0';
import Gsk from 'gi://Gsk?version=4.0';
import Pango from 'gi://Pango';
import {flipped, flippedSheet} from './flip.js';
import {outline, web, region, thread, threadRegion, sag} from './outline.js';

export function color(hex) {
    const rgba = new Gdk.RGBA();
    rgba.parse(hex);
    return rgba;
}
export const rect = (x, y, w, h) => new Graphene.Rect().init(x, y, w, h);

/** Original's stylesheet. */
export function original(accent, light) {
    const sheet = `
        window.pods { background: transparent; box-shadow: none; border: none; }
        .pods { color: white; font-size: 13px; }
        .pods .title { font-weight: bold; font-size: 16px; }
        .pods .sub { color: #bbb; font-size: 11px; }
        .pods .filename { font-size: 11px; }
        .pods gridview, .pods scrolledwindow { background: transparent; color: white; }
        .pods gridview child { padding: 3px; border-radius: 14px; }
        .pods gridview child:hover { background: #1c1c20; }
        .pods gridview child:selected { background: #27272c; color: white; box-shadow: inset 0 0 0 1px ${accent}; }
        .pods popover > contents, .pods popover > arrow { background: #111114; color: white; border: none; }
        /* both tones */
        .pods entry selection { background: ${accent}; color: black; }
        .pods popover > contents { font-size: 13px; }
        .pods popover button { background: transparent; }
        .pods popover button:hover, .pods popover button:focus { background: #27272c; }
        .pods popover separator { background: #333338; min-height: 1px; margin: 2px 8px; }
        .pods popover listview { background: transparent; color: white; }
        .pods popover row:hover, .pods popover row:selected { background: #27272c; color: white; }
        .pods button, .pods entry { background: #242429; color: white; border: none;
            box-shadow: none; padding: 5px 10px; border-radius: 14px; min-height: 22px; }
        .pods button:hover { background: #37373e; }
        .pods button:disabled { color: #777; }
        /* both tones */
        .pods .loose .filename { color: white; text-shadow: 0 1px 2px black, 0 0 6px black; }
        .pods .loose gridview child, .pods .loose gridview child:hover { background: transparent; }
        .pods button.quiet { background: transparent; padding: 0; min-height: 24px; min-width: 24px; opacity: 0.6; }
        .pods button.quiet:hover { opacity: 1; }
        .pods entry:focus { box-shadow: inset 0 0 0 1px ${accent}; }
    `;
    return light ? flippedSheet(sheet) : sheet;
}

/** Everything in the program looks like `sheet` says. Returns what ends that. */
export function style(display, sheet) {
    const css = new Gtk.CssProvider();
    css.load_from_data(sheet, -1);
    Gtk.StyleContext.add_provider_for_display(display, css, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION);
    return () => Gtk.StyleContext.remove_provider_for_display(display, css);
}

/** Text to draw in `widget`, at most `lines` of `width`. */
export function words(widget, value, size, width, {lines = 1, bold = false, family = 'Sans', left = false} = {}) {
    const layout = widget.create_pango_layout(String(value));
    layout.set_font_description(Pango.FontDescription.from_string(`${family} ${bold ? 'Bold ' : ''}${size}px`));
    layout.set_width(Math.floor(width) * Pango.SCALE);
    layout.set_height(-lines);
    layout.set_wrap(Pango.WrapMode.WORD_CHAR);
    layout.set_alignment(left ? Pango.Alignment.LEFT : Pango.Alignment.CENTER);
    layout.set_ellipsize(Pango.EllipsizeMode.END);
    return layout;
}

/** The small picture of what a pod without a name has in it. */
export function glyph(widget, s, kind, x, y, ink) {
    const icon = Gtk.IconTheme.get_for_display(widget.get_display()).lookup_icon(
        {apps: 'view-app-grid-symbolic', folders: 'folder-symbolic', pictures: 'image-x-generic-symbolic',
            documents: 'x-office-document-symbolic'}[kind] ?? 'text-x-generic-symbolic',
        null, 13, widget.get_scale_factor(), Gtk.TextDirection.NONE, Gtk.IconLookupFlags.FORCE_SYMBOLIC);
    s.save();
    s.translate(new Graphene.Point({x: Math.round(x), y: Math.round(y)}));
    icon.snapshot_symbolic(s, 13, 13, [ink]);
    s.restore();
}

function fill(snapshot, path, ink) {
    if (snapshot.append_fill) {
        const b = Gsk.PathBuilder.new();
        b.move_to(...path[0]);
        for (const p of path.slice(1)) {
            if (p.length === 6) b.cubic_to(...p);
            else b.line_to(...p);
        }
        b.close();
        snapshot.append_fill(b.to_path(), Gsk.FillRule.WINDING, ink);
    } else {
        const ys = path.flat().filter((_, i) => i % 2);
        const cr = snapshot.append_cairo(rect(0, Math.min(...ys) - 1, 460, Math.max(...ys) - Math.min(...ys) + 2));
        cr.moveTo(...path[0]);
        for (const p of path.slice(1)) {
            if (p.length === 6) cr.curveTo(...p);
            else cr.lineTo(...p);
        }
        cr.closePath();
        cr.setSourceRGBA(ink.red, ink.green, ink.blue, 1);
        cr.fill();
        cr.$dispose();
    }
}

// A round blob, drawn as two curves.
const blob = (x, y, r) => [[x - r, y], [x - r, y - 1.33 * r, x + r, y - 1.33 * r, x + r, y],
    [x + r, y + 1.33 * r, x - r, y + 1.33 * r, x - r, y]];

export const Skin = GObject.registerClass(class Skin extends Gtk.Widget {
    update(rows, height, alpha, off) {
        this.rows = off ? [] : rows;
        this.off = off;
        this.alpha = alpha;
        const shapes = [], threads = [];
        let prev;
        for (const r of rows) {
            const join = prev && web(prev, r);
            if (join) shapes.push(join);
            shapes.push(outline(r));
            if (r.lump) threads.push(blob(r.lump.x, r.lump.y, r.lump.radius));
            // open, it stays tied to the spine by two strands
            if (r.w > 140 && !r.naming) {
                const top = r.y - r.h / 2, bottom = r.y + r.h / 2;
                threads.push(thread(r.w * .3, top - 40, top + 3, 4), thread(r.w * .52, bottom + 34, bottom - 6, 3));
            }
            if (r.lag > 1) {
                // they end well inside the body, or a flat tip pokes out past the pinched neck
                const x = Math.max(8, r.w * .4);
                const top = r.y - r.h / 2, bottom = r.y + r.h / 2;
                threads.push(thread(x, top - r.lag, top + r.h * .28), thread(x * .78, bottom + r.lag, bottom - r.h * .28));
            }
            if (r.birth > 0 && r.birth < .88 && r.id !== '+') {
                const bud = rows.find(b => b.id === '+');
                if (bud) threads.push(thread(r.w * .65, bud.y - 4, r.y, 5));
            }
            prev = r;
        }
        this.shapes = shapes;
        this.threads = threads;
        const input = new Cairo.Region();
        if (!off)
            for (const run of region(height, shapes)) input.unionRectangle(run);
        for (const path of off ? [] : threads)
            for (const run of threadRegion(path)) input.unionRectangle(run);
        this.input = input;
        this.apply();
        this.queue_draw();
    }

    apply() {
        if (this.input) this.get_native()?.get_surface()?.set_input_region(this.input);
    }

    vfunc_snapshot(s) {
        // a window that draws nothing keeps its last picture
        if (this.off) return s.append_color(new Gdk.RGBA(), rect(0, 0, 460, this.get_height()));
        if (!this.rows) return;
        this.frames = (this.frames ?? 0) + 1;
        if (this.alpha < 1) s.push_opacity(this.alpha);
        s.append_color(this.goo, rect(0, 0, 3, this.get_height()));
        for (const shape of this.shapes) {
            if (shape.rect) s.append_color(this.goo, rect(...shape.rect));
            for (const path of shape.paths) fill(s, path, this.goo);
        }
        for (const path of this.threads) fill(s, path, this.goo);
        for (const {lump} of this.rows)
            if (lump) fill(s, blob(lump.x, lump.y, lump.radius * .63), this.accent);
        for (const shape of this.shapes)
            if (shape.rim) fill(s, shape.rim, this.accent);
        for (const r of this.rows) this.label(s, r);
        if (this.alpha < 1) s.pop();
    }

    label(s, r) {
        if ((r.w > 110 && !r.naming) || r.w < 19 || r.h < 14) return;
        // every label sits in the same column, whatever shape the head around it has
        const column = r.naming ? r.w - 12 : Math.min(r.w - 4, 52);
        const text = (value, size, y, ink, bold = false, lines = 1) => {
            const layout = words(this, value, size, column, {lines, bold});
            const height = layout.get_pixel_size()[1];
            s.save();
            // one line is centred on y; more lines hang from where the first one would be
            s.translate(new Graphene.Point({x: 2, y: Math.round(y - height / layout.get_line_count() / 2)}));
            s.append_layout(layout, ink);
            s.restore();
        };
        if (r.more) text('+' + r.more, 10, r.y, this.dim, true);
        else if (r.id === '+') text('+', 23, r.y, this.accent);
        else if (r.h > 48) {
            const middle = r.y + sag(r.id);
            text(r.count ?? '·', Math.round(17 + 5 * r.pulse), middle - 10,
                r.hot || r.pulse ? this.accent : this.text, true);
            if (r.w >= 40 && r.name) text(r.name, 9, middle + 9, this.dim, false, r.naming ? 3 : 2);
            // unnamed: a small picture of what is inside tells the pods apart
            else if (r.w >= 40 && r.takes) glyph(this, s, r.takes, (column - 13) / 2 + 2, middle + 4, this.dim);
        }
    }

    // how wide a hovered pod must be to show this name whole; 0 if it already does
    roomFor(name) {
        if (!name || !words(this, name, 9, 52, {lines: 2}).is_ellipsized()) return 0;
        const one = words(this, name, 9, 1000).get_pixel_size()[0];
        return Math.min(200, Math.max(96, one + 20));
    }

    // like the sheet above: written for black goo, turned over for white
    paint(accent, light) {
        const tone = hex => color(light ? flipped(hex) : hex);
        this.goo = tone('#000');
        this.text = tone('#fff');
        this.dim = tone('#b4b4b9');
        this.accent = tone(accent);
        /** What Venom's pods look like, each a window of its own. */
        this.card = {body: this.goo, edge: null, round: 18};
        return this;
    }
});

// Overlay children don't contribute to the edge window's minimum size.
// Lay the grid out once at its final width and reveal it through the lip.
export const Panel = GObject.registerClass(class Panel extends Gtk.Fixed {
    vfunc_snapshot(s) {
        if (!this.clip) return;
        s.push_clip(rect(...this.clip));
        super.vfunc_snapshot(s);
        s.pop();
    }
});
