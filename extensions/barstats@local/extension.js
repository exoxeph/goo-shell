import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import Pango from 'gi://Pango';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import {toned} from './tone.js';
import {Wears} from './wears.js';

const ITEMS = [ // key, icon, colour on a dark bar, on a light one, widest text it shows (sets a fixed width)
    ['cpu', '\uf2db', '#ffb366', '#8a4200', '100%'],
    ['temp', '\uf2c9', '#ff7a6b', '#a3211a', '100°C'],
    ['ram', '\uefc5', '#8fd3a7', '#11592f', '99.9 GB'],
    ['disk', '\uf0a0', '#86b8ff', '#0b4a96', '100%'],
    ['down', '\uf019', '#6fd6e0', '#005763', '99.9 MB/s'],
    ['up', '\uf093', '#c9a2ff', '#5b2ba0', '99.9 MB/s'],
];
const MONO = 'font-family: "JetBrains Mono", monospace;';
const DARK_TEXT = 'barstats-dark-text';
const DISK_EVERY = 60e6;     // µs

const read = path => {
    try {
        return new TextDecoder().decode(GLib.file_get_contents(path)[1]);
    } catch {
        return '';
    }
};

const rate = bytes => bytes >= 1048576
    ? `${(bytes / 1048576).toFixed(1)} MB/s`
    : `${Math.round(bytes / 1024)} KB/s`;

export default toned(class BarStats extends Extension {
    _listeners = new Set();

    watchStats(callback) {
        this._listeners.add(callback);
        callback(this._stats);
        return () => this._listeners.delete(callback);
    }

    enable() {
        if (this._on)           // GNOME can tell it twice to start, or to stop, when its rounds of restarts overlap
            return;
        this._on = true;
        this._wears = new Wears(now => {
            const had = this._dress;
            this._dress = now;
            // the rest of a look is not about us, and new labels make the bar move
            if (this._box && JSON.stringify([now.skin, now.colors]) !== JSON.stringify([had?.skin, had?.colors]))
                this._attach();
        });
        // Zorin may start after us, including on unlock. Leave no timer running without it.
        this._changed = Main.extensionManager.connect('extension-state-changed', (_, extension) => {
            if (extension.uuid === 'zorin-taskbar@zorinos.com')
                this._sync();
        });
        this._sync();
    }

    disable() {
        if (!this._on)
            return;
        this._on = false;
        this._wears.destroy();
        this._wears = this._dress = null;
        this._listeners.clear();
        this._stats = this._disk = null;
        Main.extensionManager.disconnect(this._changed);
        this._stop();
    }

    _sync() {
        if (!global.zorinTaskbar)
            return this._stop();
        if (this._timer)
            return;
        this._prev = null;
        this._box = null;
        this._temp = null;
        for (let i = 0; i < 20; i++) {
            // Intel, then AMD: the first reading is the whole processor's
            if (['coretemp', 'k10temp', 'zenpower'].includes(read(`/sys/class/hwmon/hwmon${i}/name`).trim()))
                this._temp = `/sys/class/hwmon/hwmon${i}/temp1_input`;
        }
        this._taskbar = global.zorinTaskbar;
        this._hook = this._taskbar.connect('panels-created', () => this._attach());
        this._attach();
        this._timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 2, () => {
            if (!this._box)
                this._attach();
            this._update();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _stop() {
        if (!this._timer)
            return;
        GLib.source_remove(this._timer);
        this._timer = 0;
        if (this._hook)
            this._taskbar.disconnect(this._hook);
        this._taskbar = null;
        this._labels = null;
        this._box?.destroy();
        this._box = null;
        Main.panel.remove_style_class_name(DARK_TEXT);
    }

    _attach() {
        const panels = global.zorinTaskbar?.panels;
        const target = (panels?.find(p => p.isPrimary) ?? panels?.[0])?.panel?._rightBox;
        if (!target)
            return;
        this._box?.destroy();
        this._box = new St.BoxLayout({style: 'spacing: 14px; padding: 0 10px;'});
        this._box.connect('destroy', actor => {
            if (this._box === actor)
                this._box = null;
        });
        this._labels = {};
        this._icons = [];
        const {skin, colors} = this._dress ?? {}, plain = !!colors && skin === 'terminal';
        for (const [key, icon, dark, light, widest] of ITEMS) {
            const item = new St.BoxLayout({style: 'spacing: 5px;'});
            const label = new St.Label({text: plain ? key : icon, y_align: Clutter.ActorAlign.CENTER});
            this._icons.push({label, dark, light});
            item.add_child(label);
            // Every number keeps one width: equal-width digits ("tnum") and a width fixed to the widest text it can
            // show. Otherwise each update (9% -> 10%, 1 KB/s -> 12 KB/s) resized the taskbar's pill, and blobbar's
            // goo re-animated to the new size every 2 s, keeping the whole screen redrawing (~15% idle CPU).
            // no colour of its own in Original: it follows the bar's text, light or dark
            const style = `font-size: 13px; font-feature-settings: "tnum"; ${colors ? `color: ${colors.hi};` : ''} ${plain ? MONO : ''}`;
            this._labels[key] = new St.Label({text: '…', y_align: Clutter.ActorAlign.CENTER, style});
            const probe = new St.Label({text: widest, style});
            this._labels[key].clutter_text.x_align = Clutter.ActorAlign.END;
            this._labels[key]._widest = probe;
            this._labels[key].clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
            this._labels[key].connect('notify::mapped', label => {
                if (!label.mapped || !label._widest)
                    return;
                // measured beside the label, so it inherits the taskbar's own font
                label.get_parent().add_child(label._widest);
                const [, width] = label._widest.get_preferred_width(-1);
                label._widest.destroy();
                label._widest = null;
                label.set_width(Math.ceil(width));
            });
            item.add_child(this._labels[key]);
            this._box.add_child(item);
        }
        target.add_child(this._box);
        this._tone = null;
        this._box.connect('style-changed', () => this._colour());
        this._colour();
        this._update();
    }

    // The bar's own text colour tells a light bar from a dark one. On a light bar the icons get their deep colours,
    // and the system icons beside them, which Isle makes white for its own black bar, go back to the bar's colour.
    _colour() {
        if (!this._box?.get_stage())
            return;
        const {red, green, blue} = this._box.get_theme_node().get_foreground_color(), {skin, colors, light: day} = this._dress ?? {};
        const light = colors ? day : red * 0.3 + green * 0.59 + blue * 0.11 < 110;
        if (light === this._tone)
            return;
        this._tone = light;
        for (const icon of this._icons)
            icon.label.style = colors && skin === 'terminal' ? `${MONO} font-size: 13px; color: ${colors.low};`
                : `font-family: "Symbols Nerd Font Mono"; font-size: 17px; color: ${colors?.accent ?? (light ? icon.light : icon.dark)};`;
        if (light && Main.panel.contains(this._box))
            Main.panel.add_style_class_name(DARK_TEXT);
        else
            Main.panel.remove_style_class_name(DARK_TEXT);
    }

    _sample() {
        const cpu = read('/proc/stat').split('\n')[0].trim().split(/\s+/).slice(1, 9).map(Number);
        let down = 0, up = 0;
        for (const line of read('/proc/net/dev').split('\n').slice(2)) {
            const [name, data] = line.split(':');
            // real hardware only, so VPN and Docker traffic is not counted twice
            if (!data || !GLib.file_test(`/sys/class/net/${name.trim()}/device`, GLib.FileTest.EXISTS))
                continue;
            const f = data.trim().split(/\s+/).map(Number);
            down += f[0];
            up += f[8];
        }
        return {total: cpu.reduce((a, b) => a + b, 0), idle: cpu[3] + cpu[4], down, up, time: GLib.get_monotonic_time()};
    }

    // With the taskbar at the top, Isle's island sits over its middle. On a narrow screen the readings it would
    // cover are left out, from the left.
    _clearIsland() {
        const island = Main.layoutManager.uiGroup.get_children().find(a => a.name === 'isleIsland');
        const items = this._box.get_children();
        const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const gap = 14 * scale;
        const [x, y] = this._box.get_transformed_position();
        const [width, height] = this._box.get_transformed_size();
        if (!this._box.mapped || !Number.isFinite(x))
            return;
        let limit = -Infinity;
        if (island?.mapped) {
            const [ix, iy] = island.get_transformed_position();
            const [iw, ih] = island.get_transformed_size();
            if (ih > 2 * height)
                return; // opened: it covers things on purpose, and closes again
            const full = items.reduce((sum, item) => sum + item.get_preferred_width(-1)[1] + gap, 0);
            // what sits left of the readings (the workspace dots) needs its room too
            const siblings = this._box.get_parent().get_children();
            const before = siblings.slice(0, siblings.indexOf(this._box)).filter(a => a.visible)
                .reduce((sum, a) => sum + a.get_preferred_width(-1)[1] + gap, 0);
            if (iy < y + height && iy + ih > y && x + width > ix + iw && x + width - full - before < ix + iw)
                limit = ix + iw + before;
        }
        let edge = x + width - 10 * scale;
        for (const item of [...items].reverse()) {
            edge -= item.get_preferred_width(-1)[1];
            item.visible = edge >= limit;
            edge -= gap;
        }
    }

    _update() {
        if (!this._box)
            return;
        this._clearIsland();
        const now = this._sample();
        const prev = this._prev;
        this._prev = now;
        if (prev && now.total > prev.total) {
            const seconds = (now.time - prev.time) / 1e6;
            this._labels.cpu.text = `${Math.round(100 * (1 - (now.idle - prev.idle) / (now.total - prev.total)))}%`;
            this._labels.down.text = rate((now.down - prev.down) / seconds);
            this._labels.up.text = rate((now.up - prev.up) / seconds);
        }
        if (this._temp)
            this._labels.temp.text = (heat => heat ? `${Math.round(heat / 1000)}°C` : '—')(Number(read(this._temp)));
        const mem = read('/proc/meminfo');
        const kb = key => Number(mem.match(new RegExp(`${key}:\\s+(\\d+)`))?.[1] ?? 0);
        const total = kb('MemTotal');
        const used = total - kb('MemAvailable');
        this._labels.ram.text = (used / 1048576).toFixed(1) + ' GB';
        // more work than all the others together, for what hardly changes
        if (!this._disk || now.time - this._disk.time > DISK_EVERY) {
            const fs = Gio.File.new_for_path('/').query_filesystem_info('filesystem::size,filesystem::free', null);
            const [size, free] = ['size', 'free'].map(what => fs.get_attribute_uint64(`filesystem::${what}`));
            this._disk = {time: now.time, text: `${Math.round(100 * (1 - free / size))}%`};
        }
        this._labels.disk.text = this._disk.text;
        // Share one sample and Shell's existing UPower proxy with desktop cards.
        const power = Main.panel.statusArea.quickSettings?._system?._systemItem?.powerToggle?._proxy;
        this._stats = {
            cpu: prev ? this._labels.cpu.text : '—',
            ram: this._labels.ram.text,
            percent: total ? Math.round(100 * used / total) + '%' : '—',
            temperature: this._temp ? this._labels.temp.text : '—',
            battery: power?.IsPresent ? Math.round(power.Percentage) + '%' : 'No battery',
            disk: this._labels.disk.text,
        };
        for (const callback of this._listeners)
            callback(this._stats);
    }
});
