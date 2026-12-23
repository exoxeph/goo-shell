// What the lock screen, the login screen and the welcome after logging in share: the clock column, the weather,
// the padlock, the notch's small pieces and the name pill. All of it sits on the black symbiote (goo.js).
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup';
import St from 'gi://St';
import {botFace} from './bot/face.js';

const VERTICAL = 'orientation' in St.BoxLayout.prototype
    ? {orientation: Clutter.Orientation.VERTICAL} : {vertical: true};

const FONT = 'font-family: Inter; ';
const UNSET = 'Set your city in GNOME Weather';
const forecastUrl = place => `https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day`;

// The city chosen in GNOME Weather (the login screen gets a copy from greeter/install.sh). GNOME keeps its
// coordinates in radians; null when no city has been set.
export function weatherPlace() {
    try {
        const settings = new Gio.Settings({schema_id: 'org.gnome.shell.weather'});
        const [, [name, , , own, parent]] = settings.get_value('locations').recursiveUnpack()[0];
        const [lat, lon] = (own.length ? own : parent)[0];
        const deg = r => Math.round(r * 18000 / Math.PI) / 100;
        return {name, lat: deg(lat), lon: deg(lon)};
    } catch {
        return null;
    }
}
// light enough to stand out on black
export const MASCOT = 'lavender';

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

function sky(code, day) {
    if (code === 0)
        return ['Clear', day ? 'weather-clear-symbolic' : 'weather-clear-night-symbolic'];
    if (code <= 2)
        return ['Partly cloudy', day ? 'weather-few-clouds-symbolic' : 'weather-few-clouds-night-symbolic'];
    if (code === 3)
        return ['Cloudy', 'weather-overcast-symbolic'];
    if (code <= 48)
        return ['Fog', 'weather-fog-symbolic'];
    if (code >= 95)
        return ['Thunderstorm', 'weather-storm-symbolic'];
    if ((code >= 71 && code <= 77) || code === 85 || code === 86)
        return ['Snow', 'weather-snow-symbolic'];
    return ['Rain', 'weather-showers-symbolic'];
}

/** Open-Meteo every 15 minutes (20 s while it has never answered); `listener(current)` on each answer. */
export class Weather {
    constructor(listener, tag) {
        this._session = new Soup.Session({timeout: 10});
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

    _fetch() {
        this._fetched = GLib.get_monotonic_time();
        const place = weatherPlace();
        if (!place)
            return;
        const message = Soup.Message.new('GET', forecastUrl(place));
        this._session.send_and_read_async(message, GLib.PRIORITY_DEFAULT, this._cancel, (session, result) => {
            try {
                const current = JSON.parse(new TextDecoder().decode(session.send_and_read_finish(result).get_data())).current;
                this.current = {...current, place: place.name};
                this._listener(this.current);
            } catch (e) {
                console.log(`${this._tag}: no weather: ${e.message}`);
            }
        });
    }

    destroy() {
        this._cancel.cancel();
        this._session = null;
    }
}

const label = (text, style) => new St.Label({text, style, x_align: Clutter.ActorAlign.CENTER});

/** The clock, date, weather and mascot, stacked and centred. Sized by its content; the caller places it. */
export class Column {
    constructor(dir, {weather = true} = {}) {
        const s = scaleFactor();
        this.actor = new St.BoxLayout({...VERTICAL, style: 'spacing: 14px;'});
        this._date = label('', `${FONT}font-size: 15pt; font-weight: 600; color: #cfe9ff;`);
        // hours over minutes, set close together by hand: big type carries a lot of empty line above and below
        this._time = new St.Widget({x_align: Clutter.ActorAlign.CENTER});
        this._hours = new St.Label({style: `${FONT}font-size: 92pt; font-weight: 800; color: #f4fbff;`});
        this._minutes = new St.Label({style: `${FONT}font-size: 92pt; font-weight: 800; color: ${accent()};`});
        this._time.add_child(this._hours);
        this._time.add_child(this._minutes);
        this.actor.add_child(this._date);
        this.actor.add_child(this._time);
        if (weather) {
            const row = new St.BoxLayout({x_align: Clutter.ActorAlign.CENTER, style: 'spacing: 12px;'});
            this._icon = new St.Icon({icon_name: 'weather-overcast-symbolic', icon_size: 34, style: `color: ${accent()};`,
                y_align: Clutter.ActorAlign.CENTER});
            const words = new St.BoxLayout({...VERTICAL, y_align: Clutter.ActorAlign.CENTER});
            const place = weatherPlace();
            this._temp = new St.Label({text: place?.name ?? 'Weather', style: `${FONT}font-size: 15pt; font-weight: 700; color: #ffffff;`});
            this._detail = new St.Label({text: place ? 'Checking the sky…' : UNSET, style: `${FONT}font-size: 9.5pt; color: rgba(233,248,255,0.62);`});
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
        this._s = s;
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
        const age = (GLib.get_monotonic_time() - this._shownAt) / 1e6;
        if (age > 2 && this.face.bot.form === 'success')
            this.face.bot.setForm('listening');
        if (captions)
            this.caption.text = age < 3 ? captions[0] : age < 11 ? captions[1] : captions[2];
    }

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

    /** Places it centred on `monitor`, its middle at `share` of the height; returns its box on the stage. */
    place(monitor, share = 0.47) {
        // GNOME sizes it; it is only moved here, by what it measured last
        const [width, height] = this.actor.get_size();
        const x = Math.round(monitor.x + (monitor.width - width) / 2);
        const y = Math.round(monitor.y + Math.max(80 * this._s, monitor.height * share - height / 2));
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
    return new St.Icon({icon_name: 'system-lock-screen-symbolic', icon_size: 13, style: 'color: #ffffff;'});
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
        cr.setSourceRGBA(...(open ? [0.45, 0.9, 0.55, 1] : [1, 1, 1, 0.55]));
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
        icon_size: 18, style: 'color: #ffffff;', x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER}));
    return box;
}

/** The password page's notch: the padlock and the mascot watching. Returns [actor, face]. */
export function askingCard(dir) {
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
        style: 'spacing: 10px; padding: 7px 22px 7px 10px; border-radius: 999px; background-color: #000000;',
    });
    pill.add_child(new St.Icon({icon_name: 'avatar-default-symbolic', icon_size: 18,
        style: 'color: #ffffff; padding: 7px; border-radius: 999px; background-color: #2c2c2e;'}));
    const who = new St.BoxLayout({...VERTICAL, y_align: Clutter.ActorAlign.CENTER});
    pill.nameLabel = new St.Label({text: name, style: `${FONT}font-size: 11pt; font-weight: 700; color: #ffffff;`});
    who.add_child(pill.nameLabel);
    who.add_child(new St.Label({text: hint, style: `${FONT}font-size: 8.5pt; color: rgba(255,255,255,0.6);`}));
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
