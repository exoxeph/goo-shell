// What the lock screen, the login screen and the welcome after logging in share: the clock column, the weather,
// the padlock, the notch's small pieces and the name pill. All of it sits on the black symbiote (goo.js).
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import {botFace} from './bot/face.js';
import {NOTCH} from './goo.js';
import {UNSET, forecast, sky, weatherPlace} from './sky.js';
import {ink} from './tone.js';

const VERTICAL = 'orientation' in St.BoxLayout.prototype
    ? {orientation: Clutter.Orientation.VERTICAL} : {vertical: true};

const FONT = 'font-family: Inter; ';
const QUERY = 'current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day';
// the window panes in the picture, as fractions of the screen
const PANE = {x: 0.105, y: 0.085, width: 0.81, height: 0.72};
const DROPS = 80;
export const ASKING = {width: 236, height: 86};

export const grow = ([x1, y1, x2, y2], dx, dy) => [x1 - dx, y1 - dy, x2 + dx, y2 + dy];

export function rectOf(actor) {
    if (!actor?.mapped)
        return null;
    const [x, y] = actor.get_transformed_position();
    const [w, h] = actor.get_transformed_size();
    return Number.isFinite(x) && Number.isFinite(y) && w > 1 && h > 1 ? [x, y, x + w, y + h] : null;
}

// stands out on black and on white
const MASCOT = 'lavender';

// the desktop's accent colour, written by the wallpaper picker; the clock's minutes and the weather use it
function accent() {
    try {
        const saved = new TextDecoder().decode(GLib.file_get_contents(
            GLib.build_filenamev([GLib.get_user_config_dir(), 'goo-accent']))[1]).trim();
        return /^#[0-9a-f]{6}$/i.test(saved) ? saved : '#8fd8f2';
    } catch {
        return '#8fd8f2';
    }
}

export const scaleFactor = () => St.ThemeContext.get_for_stage(global.stage).scale_factor;

/** Open-Meteo every 15 minutes (20 s while it has never answered); `listener(current)` on each answer. */
export class Weather {
    constructor(listener, tag) {
        this._listener = listener;
        this._tag = tag;
        this.current = null;
        this._fetched = 0;
        this._cancel = new Gio.Cancellable();
    }

    tick() {
        if (GLib.get_monotonic_time() - this._fetched > (this.current ? 15 * 60 : 20) * 1e6)
            this._fetch();
    }

    async _fetch() {
        this._fetched = GLib.get_monotonic_time();
        const place = weatherPlace();
        if (!place)
            return;
        try {
            const {current} = await forecast(place, QUERY, this._cancel);
            if (this._cancel.is_cancelled())
                return;
            this.current = {...current, place: place.name};
            this._listener(this.current);
        } catch (e) {
            console.log(`${this._tag}: no weather: ${e.message}`);
        }
    }

    destroy() {
        this._cancel.cancel();
    }
}

const label = (text, style) => new St.Label({text, style: ink(style), x_align: Clutter.ActorAlign.CENTER});

/** The clock, date, weather and mascot, stacked and centred. Sized by its content; the caller places it. */
export class Column {
    constructor(dir, {weather = true} = {}) {
        this.actor = new St.BoxLayout({...VERTICAL, style: 'spacing: 14px;'});
        this._date = label('', `${FONT}font-size: 15pt; font-weight: 600; color: #cfe9ff;`);
        // hours over minutes, set close together by hand: big type carries a lot of empty line above and below
        this._time = new St.Widget({x_align: Clutter.ActorAlign.CENTER});
        this._hours = new St.Label({style: ink(`${FONT}font-size: 92pt; font-weight: 800; color: #f4fbff;`)});
        this._minutes = new St.Label({style: ink(`${FONT}font-size: 92pt; font-weight: 800; color: ${accent()};`)});
        this._time.add_child(this._hours);
        this._time.add_child(this._minutes);
        this.actor.add_child(this._date);
        this.actor.add_child(this._time);
        if (weather) {
            const row = new St.BoxLayout({x_align: Clutter.ActorAlign.CENTER, style: 'spacing: 12px;'});
            this._icon = new St.Icon({icon_name: 'weather-overcast-symbolic', icon_size: 34, style: ink(`color: ${accent()};`),
                y_align: Clutter.ActorAlign.CENTER});
            const words = new St.BoxLayout({...VERTICAL, y_align: Clutter.ActorAlign.CENTER});
            const place = weatherPlace();
            this._temp = new St.Label({text: place?.name ?? 'Weather', style: ink(`${FONT}font-size: 15pt; font-weight: 700; color: #ffffff;`)});
            this._detail = new St.Label({text: place ? 'Checking the sky…' : UNSET, style: ink(`${FONT}font-size: 9.5pt; color: rgba(233,248,255,0.62);`)});
            words.add_child(this._temp);
            words.add_child(this._detail);
            row.add_child(this._icon);
            row.add_child(words);
            this.actor.add_child(row);
        }
        this.face = botFace(dir, 132, MASCOT);
        this.caption = label('', `${FONT}font-size: 11.5pt; font-weight: 700; color: #dfe3ff;`);
        this.actor.add_child(this.face);
        this.actor.add_child(this.caption);
        this._shownAt = GLib.get_monotonic_time();
        this.face.bot.setForm('success');
        this._s = scaleFactor();
    }

    /** The time now; the mascot overjoyed at first, then looking about, then dozing. */
    update(captions = ['So happy to see you!', 'I kept your seat warm.', 'z z z …']) {
        const now = GLib.DateTime.new_now_local();
        this._date.text = now.format('%A, %-d %B').toUpperCase();
        if (this._hours.text !== now.format('%I') || this._minutes.text !== now.format('%M')) {
            this._hours.text = now.format('%I');
            this._minutes.text = now.format('%M');
        }
        this._layTime();
        const age = this.age;
        if (age > 2 && this.face.bot.form === 'success')
            this.face.bot.setForm('listening');
        this.caption.text = age < 3 ? captions[0] : age < 11 ? captions[1] : captions[2];
    }

    /** Seconds since it came up. */
    get age() {
        return (GLib.get_monotonic_time() - this._shownAt) / 1e6;
    }

    wake() {
        this._shownAt = GLib.get_monotonic_time();
        this.face.bot.setForm('success');
    }

    _layTime() {
        const [, hw] = this._hours.get_preferred_width(-1);
        const [, mw] = this._minutes.get_preferred_width(-1);
        const [, lh] = this._hours.get_preferred_height(-1);
        const width = Math.max(hw, mw);
        // the digits fill about the middle 70% of their line
        const trim = Math.round(lh * 0.16);
        const step = Math.round(lh * 0.76);
        this._hours.set_position(Math.round((width - hw) / 2), -trim);
        this._minutes.set_position(Math.round((width - mw) / 2), step - trim);
        this._time.set_size(width, step + lh - 2 * trim);
    }

    weather(w) {
        if (!w || !this._icon)
            return;
        const [words, icon] = sky(w.weather_code, w.is_day);
        this._icon.icon_name = icon;
        this._temp.text = `${Math.round(w.temperature_2m)}°C  ${words}`;
        this._detail.text = `${w.place} · feels ${Math.round(w.apparent_temperature)}°C · ${w.relative_humidity_2m}% humid`;
    }

    /** Places it in the middle of `monitor`, a little high; returns its box on the stage. */
    place(monitor) {
        // GNOME sizes it; it is only moved here, by what it measured last
        const [width, height] = this.actor.get_size();
        const x = Math.round(monitor.x + (monitor.width - width) / 2);
        const y = Math.round(monitor.y + Math.max(80 * this._s, monitor.height * 0.47 - height / 2));
        if (this.actor.x !== x || this.actor.y !== y)
            this.actor.set_position(x, y);
        return width > 1 ? [x, y, x + width, y + height] : null;
    }
}

/** A box to show content in the notch: kept centred over `rect`, fading in what it is given. */
export class NotchContent {
    constructor() {
        this.actor = new St.Bin({x_align: Clutter.ActorAlign.START, y_align: Clutter.ActorAlign.START});
        this._box = new St.Widget({layout_manager: new Clutter.BinLayout()});
        this.actor.set_child(this._box);
    }

    show(child) {
        // Fade out whatever is still showing. A child already fading out is left alone: stopping its fade would run
        // its onStopped (which destroys it) and the next ease would then touch a destroyed actor. This happens when
        // two show() calls land within the 120 ms fade, e.g. on a busy desktop just after unlocking.
        for (const old of this._box.get_children()) {
            if (old._lockriceLeaving)
                continue;
            old._lockriceLeaving = true;
            old.remove_all_transitions();
            old.ease({opacity: 0, duration: 120, mode: Clutter.AnimationMode.EASE_OUT_QUAD, onStopped: () => old.destroy()});
        }
        if (!child)
            return;
        child.x_align = child.y_align = Clutter.ActorAlign.CENTER;
        child.x_expand = child.y_expand = true;
        child.opacity = 0;
        this._box.add_child(child);
        child.ease({opacity: 255, delay: 140, duration: 260, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
    }

    follow([x1, y1, x2, y2]) {
        this.actor.set_position(Math.round(x1), Math.round(y1));
        this._box.set_size(Math.round(x2 - x1), Math.round(y2 - y1));
    }
}

export function smallLock() {
    return new St.Icon({icon_name: 'system-lock-screen-symbolic', icon_size: 13, style: ink('color: #ffffff;')});
}

/** A padlock in a turning ring of dashes: white while locked, green once open. */
export function padlock(open) {
    const s = scaleFactor();
    const box = new St.Widget({layout_manager: new Clutter.BinLayout()});
    const size = 50 * s;
    const ring = new St.DrawingArea({width: size, height: size});
    let turn = 0;
    ring.connect('repaint', () => {
        const cr = ring.get_context();
        const [w, h] = ring.get_surface_size();
        cr.setLineWidth(2.5 * s);
        cr.setSourceRGBA(...ink(open ? [0.45, 0.9, 0.55, 1] : [1, 1, 1, 0.55]));
        const dashes = open ? 24 : 7;
        for (let i = 0; i < dashes; i++) {
            const at = turn + i * 2 * Math.PI / 24;
            cr.newSubPath();
            cr.arc(w / 2, h / 2, w / 2 - 3 * s, at, at + 0.13);
            cr.stroke();
        }
        cr.$dispose();
    });
    const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 33, () => {
        turn += 0.12;
        ring.queue_repaint();
        return GLib.SOURCE_CONTINUE;
    });
    ring.connect('destroy', () => GLib.source_remove(id));
    box.add_child(ring);
    box.add_child(new St.Icon({icon_name: open ? 'changes-allow-symbolic' : 'system-lock-screen-symbolic',
        icon_size: 18, style: ink('color: #ffffff;'), x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER}));
    return box;
}

/** The password page's notch: the padlock and the mascot watching. Returns [actor, face]. */
function askingCard(dir) {
    const box = new St.BoxLayout({style: 'spacing: 18px;'});
    const lock = padlock(false);
    lock.y_align = Clutter.ActorAlign.CENTER;
    box.add_child(lock);
    const face = botFace(dir, 64, MASCOT);
    face.bot.setForm('thinking');
    box.add_child(face);
    return [box, face];
}

/** The mascot, pleased, over a line of text. */
export function greetingCard(dir, text) {
    // room all round: clear of the notch's rounded bottom and its sides
    const box = new St.BoxLayout({...VERTICAL, style: 'spacing: 8px; padding: 6px 28px 26px 28px;'});
    const face = botFace(dir, 96, MASCOT);
    face.bot.setForm('success');
    const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1100, () => {
        face.bot.gesture('hop');
        return GLib.SOURCE_REMOVE;
    });
    face.connect('destroy', () => GLib.MainContext.default().find_source_by_id(id)?.destroy());
    box.add_child(face);
    box.add_child(label(text, `${FONT}font-size: 12pt; font-weight: 700; color: #ffffff;`));
    return box;
}

/** The name pill at the bottom: who, and what to press. */
export function namePill(name, hint) {
    const pill = new St.BoxLayout({
        style: ink('spacing: 10px; padding: 7px 22px 7px 10px; border-radius: 999px; background-color: #000000;'),
    });
    pill.add_child(new St.Icon({icon_name: 'avatar-default-symbolic', icon_size: 18,
        style: ink('color: #ffffff; padding: 7px; border-radius: 999px; background-color: #2c2c2e;')}));
    const who = new St.BoxLayout({...VERTICAL, y_align: Clutter.ActorAlign.CENTER});
    pill.nameLabel = new St.Label({text: name, style: ink(`${FONT}font-size: 11pt; font-weight: 700; color: #ffffff;`)});
    who.add_child(pill.nameLabel);
    who.add_child(new St.Label({text: hint, style: ink(`${FONT}font-size: 8.5pt; color: rgba(255,255,255,0.6);`)}));
    pill.add_child(who);
    return pill;
}

/** Puts `pill` centred near the bottom of `monitor`. */
export function placePill(pill, monitor) {
    const [, width] = pill.get_preferred_width(-1);
    const [, height] = pill.get_preferred_height(width);
    pill.set_position(Math.round(monitor.x + (monitor.width - width) / 2),
        Math.round(monitor.y + monitor.height - height - 34 * scaleFactor()));
}

/** Rain over the window in the picture. `put(actor)` places it; it falls only once it is on the screen. */
export function rain(monitor, put) {
    const width = Math.round(monitor.width * PANE.width);
    const height = Math.round(monitor.height * PANE.height);
    const actor = new St.Widget({
        x: Math.round(monitor.x + monitor.width * PANE.x),
        y: Math.round(monitor.y + monitor.height * PANE.y),
        width, height, clip_to_allocation: true,
    });
    put(actor);
    for (let i = 0; i < DROPS; i++) {
        const length = 14 + Math.random() * 22;
        const drop = new St.Widget({
            style: 'background-color: rgba(190,215,255,0.45);',
            width: 2, height: length,
            x: Math.random() * width, y: -length - Math.random() * height,
            rotation_angle_z: 18,
        });
        actor.add_child(drop);
        const fall = new Clutter.PropertyTransition({property_name: 'translation-y'});
        fall.set_from(0);
        fall.set_to(2 * height + 60);
        fall.set_duration(Math.round(1400 + Math.random() * 1400));
        fall.set_repeat_count(-1);
        drop.add_transition('fall', fall);
    }
}

/** Turns to the password box (`asking`) or back to the clock. Returns the mascot that watches the typing, or null. */
export function turn(asking, dir, {scene, notch, column, pill}) {
    const size = asking ? ASKING : NOTCH;
    scene.setNotch(size.width, size.height);
    const [card, face] = asking ? askingCard(dir) : [smallLock(), null];
    notch.show(card);
    if (!asking)
        column.wake();
    column.actor.ease({opacity: asking ? 0 : 255, duration: 260, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
    pill.ease({
        translation_y: asking ? 90 * scaleFactor() : 0, opacity: asking ? 0 : 255,
        duration: 350, mode: Clutter.AnimationMode.EASE_OUT_QUAD,
    });
    return face;
}

/** What the symbiote holds: the clock, or the password box (`prompt`) once it is asked for; null: nothing to measure. */
export function held(column, prompt) {
    const s = scaleFactor();
    return prompt ? grow(prompt, 48 * s, 34 * s) : column && grow(column, 44 * s, 30 * s);
}

/** Curious while you wait, its eyes following the typing: only the password's length is read. */
export function watchTyping(face, prompt) {
    const length = prompt._entry?.clutter_text?.text.length ?? 0;
    face.look = length ? {x: Math.min(1, length / 14) * 1.6 - 0.8, y: 0.8} : null;
    face.bot.setForm(length ? 'listening' : 'thinking');
}

/** Sad at a wrong password. */
export function mourn(face) {
    face?.bot.setForm('error');
    face?.bot.gesture('shake');
}
