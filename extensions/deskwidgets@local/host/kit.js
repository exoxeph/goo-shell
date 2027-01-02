// SPDX-License-Identifier: GPL-3.0-or-later
// What the faces of the widgets are built from in a look (looks/skins.js): words, figures, drawings and buttons in its colours.
// A drawing is painted again only when it is given something else to show.
import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import St from 'gi://St';
import {VERTICAL} from '../box.js';
import {isLight} from '../dashboard/tone.js';
import {channels, mix, tokens} from '../looks/tokens.js';
import {shaderEffect, effectPoint} from '../dashboard/shader.js';

const {CENTER, START} = Clutter.ActorAlign;
// how much higher than its size a line of type is by itself (GNOME has no line-height)
const LINE = 1.21;
const scale = () => St.ThemeContext.get_for_stage(global.stage).scale_factor;

// weight of large figures, height of a bar, corners of the card, and how far down its frame begins, for the title to lie on it
const SHAPES = {stealth: {heavy: 600, bar: 6, round: 22, top: 0}, smoke: {heavy: 300, bar: 3, round: 16, top: 0}, terminal: {heavy: 700, bar: 9, round: 7, top: 9}};

// a picture that goes over into what is right of it
const Fade = shaderEffect('CoverFade', {frame: 2}, `
    cogl_color_out *= 1.0 - smoothstep(0.35, 1.0, ${effectPoint('frame')}.x / frame.x);
`, '', () => false);

export class Kit {
    /** `glass`: looks/glass.js, for a card on the desktop. */
    constructor(skin, accent, glass = null) {
        this.skin = skin;
        this.glass = glass;
        Object.assign(this, SHAPES[skin]);
        this.setAccent(accent);
    }

    /** `light`: whether what it lies on is; the theme says so where nothing else does. */
    setAccent(accent, light = isLight()) {
        Object.assign(this, {accent, light});
        this.colors = tokens(this.skin, accent, light);
        // for what lies on a picture darkened below it, whatever the theme
        this.night = Object.assign(Object.create(Kit.prototype), {skin: this.skin, ...SHAPES[this.skin], colors: tokens(this.skin, accent, false)});
    }

    row(parent, style = '', more = {}) {
        const box = new St.BoxLayout({style, ...more});
        parent?.add_child(box);
        return box;
    }

    col(parent, style = '', more = {}) {
        return this.row(parent, style, {...VERTICAL, ...more});
    }

    /** What is added to it lies over each other. */
    stack(parent, more = {}) {
        const all = new St.Widget({layout_manager: new Clutter.BinLayout(), x_expand: true, y_expand: true, ...more});
        parent.add_child(all);
        return all;
    }

    /** Takes the room that is left, pushing what comes after it to the end. */
    spring(parent) {
        const down = parent.layout_manager.orientation === Clutter.Orientation.VERTICAL;
        parent.add_child(new St.Widget(down ? {y_expand: true} : {x_expand: true}));
    }

    /** `color`: one of the look's (hi, mid, low, accent) or any other. */
    text(parent, value, {size = 14, weight = 400, color = 'hi', style = '', wrap = false, ...more} = {}) {
        const label = new St.Label({text: value, y_align: CENTER, ...more,
            style: `font-size: ${size}px; font-weight: ${weight}; color: ${this.colors[color] ?? color}; ${style}`});
        label.clutter_text.ellipsize = wrap ? Pango.EllipsizeMode.NONE : Pango.EllipsizeMode.END;
        label.clutter_text.line_wrap = wrap;
        parent.add_child(label);
        return label;
    }

    /** Large type in a box only `line` high, its letters `track` of their size apart. */
    figure(parent, value, {size, line = size, track = 0, weight = this.heavy, ...more}) {
        const holder = new St.Widget({layout_manager: new Clutter.FixedLayout(), height: line * scale()});
        parent.add_child(holder);
        const label = this.text(holder, value, {size, weight, ...more, style: `letter-spacing: ${(size * track).toFixed(2)}px;`});
        label.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
        label.y = Math.round((line - LINE * size) / 2 * scale());
        return label;
    }

    icon(parent, icon_name, size, color = 'mid', more = {}) {
        const icon = new St.Icon({icon_name, icon_size: size, style: `color: ${this.colors[color] ?? color};`, ...more});
        parent.add_child(icon);
        return icon;
    }

    /** A button with an icon; `main`: the one that matters. */
    button(parent, icon_name, title, run, {main = false, size = 18, side = 34} = {}) {
        const {accent, onAccent, up, mid, hi} = this.colors;
        const button = new St.Button({accessible_name: title, can_focus: true, y_align: CENTER, style_class: 'sk-button',
            child: new St.Icon({icon_name, icon_size: size})});
        const paint = () => {
            const on = button.hover || button.has_key_focus();
            button.style = `width: ${side}px; height: ${side}px; color: ${main ? onAccent : on ? hi : mid}; background-color: ${
                main ? on ? mix('#ffffff', accent, 0.18) : accent : on ? up : 'transparent'};`;
        };
        for (const signal of ['notify::hover', 'key-focus-in', 'key-focus-out'])
            button.connect(signal, paint);
        button.connect('clicked', run);
        paint();
        parent.add_child(button);
        return button;
    }

    /** `paint(cr, width, height)` in the same units as sizes in styles. */
    draw(parent, more, paint) {
        const area = new St.DrawingArea(more);
        area.connect('repaint', () => {
            const cr = area.get_context(), [width, height] = area.get_surface_size(), s = scale();
            try {
                cr.scale(s, s);
                paint(cr, width / s, height / s);
            } finally {
                cr.$dispose();
            }
        });
        parent?.add_child(area);
        return area;
    }

    // a drawing of one value; gives the function that sets it
    _live(parent, more, paint) {
        let shown, told;
        const area = this.draw(parent, more, (cr, width, height) => shown !== undefined && paint(cr, width, height, shown));
        return value => {
            const now = JSON.stringify(value);
            if (now === told)
                return;
            [shown, told] = [value, now];
            area.queue_repaint();
        };
    }

    /** A bar filled to a share (0 to 1) of its width, in Terminal made of blocks. Gives the function that sets it. */
    meter(parent) {
        const {accent, up} = this.colors, blocks = this.skin === 'terminal';
        return this._live(parent, {height: this.bar * scale(), x_expand: true, y_align: CENTER}, (cr, width, h, share) => {
            if (blocks) {
                const all = Math.floor((width + 2) / 8), full = Math.round(all * Math.min(1, share));
                for (let i = 0; i < all; i++) {
                    cr.rectangle(i * 8, 0, 6, h);
                    cr.setSourceRGBA(...channels(i < full ? accent : up));
                    cr.fill();
                }
                return;
            }
            for (const [color, w] of [[up, width], [accent, Math.max(h, width * Math.min(1, share))]]) {
                if (color === accent && !(share > 0))
                    continue;
                rounded(cr, 0, 0, w, h, h / 2);
                cr.setSourceRGBA(...channels(color));
                cr.fill();
            }
        });
    }

    /** What the card is and one thing about it: a line above what follows, in Terminal on the frame. Gives both labels. */
    head(parent, name, says = '', {size = 16, style = '', ...more} = {}) {
        if (this.skin !== 'terminal') {
            const line = this.row(parent, style);
            const left = this.text(line, name, {size, weight: 600, x_expand: true});
            return {left, right: this.text(line, says, {color: 'mid', ...more})};
        }
        this._title?.destroy();
        const line = this._title = this.row(this.sheet, 'padding: 0 12px;', {x_expand: true, y_expand: true, y_align: START});
        line.connect('destroy', () => line === this._title && (this._title = null));
        const label = (value, look) => {
            const text = this.text(line, value, look);
            text.style += `background-color: ${this.colors.solid}; border-radius: 5px; padding: 0 7px;`;
            return text;
        };
        const left = label(name.toLowerCase(), {weight: 700, color: 'accent'});
        this.spring(line);
        const right = label(says, {color: 'mid', ...more, size: 14});
        // nothing to say leaves no hole in the frame
        right.bind_property_full('text', right, 'visible', 2, (_, text) => [true, !!text], null);
        return {left, right};
    }

    /** A picture over all of `parent`, darkened below for words to lie on. */
    cover(parent, file) {
        for (const style of [`background-image: url("${file.get_uri()}"); background-size: cover;`,
            'background-gradient-direction: vertical; background-gradient-start: rgba(10,11,14,0); background-gradient-end: rgba(10,11,14,0.97);'])
            parent.add_child(new St.Widget({x_expand: true, y_expand: true, style: `border-radius: ${this.round - 1}px; ${style}`}));
    }

    /** A picture at the left of `parent`, `width` wide, that goes over into the card. */
    beside(parent, file, width) {
        const {round} = this, picture = new St.Widget({x_align: START, x_expand: true, y_expand: true, width: width * scale(),
            style: `background-image: url("${file.get_uri()}"); background-size: cover; border-radius: ${round - 1}px 0 0 ${round - 1}px;`});
        const fade = new Fade();
        picture.add_effect(fade);
        picture.connect('notify::allocation', () => fade.setUniforms({frame: [picture.width, picture.height]}));
        parent.add_child(picture);
    }

    /** Where in a song it is, [share, playing]: a wave up to there, a line after it; `seek`: called with the share pressed. */
    wave(parent, seek, style) {
        const {accent, up, hi} = this.colors, HIGH = 14;
        const set = this._live(parent, {height: HIGH * scale(), x_expand: true, style, reactive: !!seek}, (cr, width, h, [share, playing]) => {
            const x = share * width, stroke = color => {
                cr.setSourceRGBA(...channels(color));
                cr.stroke();
            };
            cr.setLineWidth(3);
            cr.setLineCap(1);
            cr.moveTo(2, h / 2);
            for (let i = 2; i <= x; i += 2)
                cr.lineTo(i, h / 2 + (playing ? Math.sin(i / 5) * 3 : 0));
            stroke(accent);
            if (x + 9 < width - 2) {
                cr.moveTo(x + 9, h / 2);
                cr.lineTo(width - 2, h / 2);
                stroke(up);
            }
            rounded(cr, Math.min(x + 2, width - 4), 0, 3.5, h, 1.7);
            cr.setSourceRGBA(...channels(hi));
            cr.fill();
        });
        if (seek) {
            const area = parent.get_last_child();
            area.connect('button-release-event', (_, event) => {
                const [x] = event.get_coords();
                seek(Math.min(1, Math.max(0, (x - area.get_transformed_position()[0]) / area.width)));
                return Clutter.EVENT_STOP;
            });
        }
        return set;
    }

    /** A line over a tinted ground, from edge to edge; `edge`: down to that of the card. Gives the function that sets [values, least, most]. */
    spark(parent, height, edge = true) {
        const round = edge ? this.round - 1 : 0;
        const color = channels(this.colors.accent);
        return this._live(parent, {height: height * scale(), x_expand: true}, (cr, width, h, [values, least, most]) => {
            if (values.length < 2)
                return;
            // the tile's corners: a widget can not cut its children round
            if (round) {
                rounded(cr, 0, -round, width, h + round, round);
                cr.clip();
            }
            const at = (v, i) => [i / (values.length - 1) * width, h - 2 - Math.min(1, Math.max(0, (v - least) / (most - least || 1))) * (h - 5)];
            values.forEach((v, i) => cr.lineTo(...at(v, i)));
            const line = cr.copyPath();
            cr.lineTo(width, h);
            cr.lineTo(0, h);
            cr.setSourceRGBA(...color.slice(0, 3), 0.13);
            cr.fill();
            cr.appendPath(line);
            cr.setSourceRGBA(...color);
            cr.setLineWidth(2);
            cr.setLineJoin(1);
            cr.stroke();
        });
    }

    /** A ring filled to a share (0 to 1), clockwise from the top. Gives the function that sets it. */
    ring(parent, side, thick = 6) {
        const {accent, up} = this.colors;
        return this._live(parent, {width: side * scale(), height: side * scale(), x_align: CENTER, y_align: CENTER}, (cr, width, height, share) => {
            cr.setLineWidth(thick);
            cr.setLineCap(1);
            for (const [color, part] of [[up, 1], [accent, share]]) {
                if (!part)
                    continue;
                cr.newSubPath();
                cr.arc(width / 2, height / 2, (side - thick) / 2, -Math.PI / 2, Math.PI * (2 * part - 0.5));
                cr.setSourceRGBA(...channels(color));
                cr.stroke();
            }
        });
    }

    /** A button with words; `main`: the one that matters. Its `say()` changes them. */
    pill(parent, label, run, main = false) {
        const {accent, onAccent, up, hi} = this.colors, plain = this.skin === 'terminal';
        const button = new St.Button({can_focus: true, y_align: CENTER, style_class: plain ? 'sk-word' : 'sk-pill',
            style: plain ? `color: ${main ? accent : hi};` : `color: ${main ? onAccent : hi}; background-color: ${main ? accent : up};`});
        button.say = says => (button.label = plain ? `[${says.toLowerCase()}]` : says);
        button.say(label);
        button.connect('clicked', run);
        parent.add_child(button);
        return button;
    }

    /** Squares in columns of `rows`, each a share (0 to 1) of the accent; null leaves its place empty. Gives the function that sets them. */
    squares(parent, rows, gap = 4) {
        const {accent, up} = this.colors;
        return this._live(parent, {x_expand: true, y_expand: true}, (cr, width, height, values) => {
            const cols = Math.ceil(values.length / rows), w = (width + gap) / cols, h = (height + gap) / rows;
            values.forEach((v, i) => {
                if (v === null)
                    return;
                rounded(cr, Math.floor(i / rows) * w, i % rows * h, w - gap, h - gap, this.skin === 'terminal' ? 0 : 3);
                cr.setSourceRGBA(...channels(mix(accent, up, v)));
                cr.fill();
            });
        });
    }
}

function rounded(cr, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2), q = Math.PI / 2;
    cr.newSubPath();
    cr.arc(x + width - r, y + r, r, -q, 0);
    cr.arc(x + width - r, y + height - r, r, 0, q);
    cr.arc(x + r, y + height - r, r, q, 2 * q);
    cr.arc(x + r, y + r, r, 2 * q, 3 * q);
    cr.closePath();
}

/** The empty card a face is built in: `sheet` fills it, `body` lies in that. */
export function blank(kit) {
    const actor = new St.BoxLayout({...VERTICAL, reactive: true, style_class: 'dw-card'});
    const sheet = kit.sheet = new St.Widget({layout_manager: new Clutter.BinLayout(), x_expand: true, y_expand: true});
    const body = new St.BoxLayout({...VERTICAL, x_expand: true, y_expand: true});
    actor.add_child(sheet);
    if (kit.skin === 'terminal') {
        kit.frame = new St.Widget({x_expand: true, y_expand: true});
        sheet.add_child(kit.frame);
        body.style = `padding-top: ${kit.top}px;`;
    }
    sheet.add_child(body);
    return {actor, sheet, body};
}

/** A card whose face is told everything at once, as often as there is news: Wi-Fi, Updates. */
export class Faced {
    constructor({kit, face, size, ...more}) {
        Object.assign(this, blank(kit));
        this._build = () => {
            this.body.destroy_all_children();
            this._show = face({kit, body: this.body, small: size === 'small', large: size === 'large', ...more});
            if (this._news)
                this._show(this._news);
        };
        this._build();
    }

    /** What of it is news; the rest stays as it was told before. */
    tell(news) {
        this._show(this._news = {...this._news, ...news});
    }

    setAccent() {
        this._build();
    }
}

/** `card` on the tile of its look. `fixed`: {height} of a card that has a face; others are as high as what is in them.
 *  `bare`: words and figures straight on the wallpaper. */
export function wear(card, kit, {height} = {}, bare = false) {
    const {actor} = card;
    let editing = false, spot = null;
    actor.add_style_class_name(`sk-tile sk-${kit.skin}${height ? ' sk-faced' : ''}`);
    const paint = () => {
        const {body, shut, edge, accent, shadow, hi} = kit.colors, line = editing ? accent : edge;
        const ground = kit.skin === 'smoke' ? spot && kit.glass?.piece(...spot) || `background-color: ${shut};` : `background-color: ${body};`;
        const style = bare ? `background-color: transparent; border-color: ${editing ? accent : 'transparent'}; text-shadow: 0 2px 24px ${kit.light ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.5)'};`
            : `${ground} border-color: ${line};${shadow ? ` box-shadow: 0 10px 30px ${shadow};` : ''}`;
        if (height && kit.frame) {
            kit.frame.style = `margin-top: ${kit.top}px; border: 1px solid; border-radius: ${kit.round}px; ${style}`;
            actor.style = `background-color: transparent; color: ${hi};`;
        } else {
            actor.style = `${style} color: ${hi};`;
        }
    };
    // words straight on the wallpaper go by how bright it is there
    const under = () => bare && spot ? kit.glass?.bright(...spot, actor.width, height * scale()) ?? undefined : undefined;
    const setAccent = accent => {
        // a face is built in its colours: not again for the same ones
        if (accent === kit.accent && (under() ?? isLight()) === kit.light)
            return;
        kit.setAccent(accent, under());
        paint();
        card.instance?.setAccent?.(accent);
    };
    const repaint = () => (under() ?? kit.light) === kit.light ? paint() : setAccent(kit.accent);
    paint();
    return Object.assign(card, {skinned: true, height, bare, top: height ? kit.top : 0, sheet: card.instance?.sheet, repaint, setAccent, setEditing: value => {
        editing = value;
        paint();
    }, /** Lies at (x, y) on the desktop; nowhere on it without them. */ lay: kit.skin === 'smoke' && ((x, y) => {
        const now = x === undefined ? null : [x, y];
        if (String(now) !== String(spot)) {
            spot = now;
            repaint();
        }
    })});
}
