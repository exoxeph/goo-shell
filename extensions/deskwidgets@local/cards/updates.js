// Updates card: counts pending System / Snap / Flatpak updates and shows the biggest ones.
// It only counts and shows. Installing is always done by your system's own updater.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import Shell from 'gi://Shell';
import St from 'gi://St';
import {VERTICAL} from '../box.js';
import {ink} from '../dashboard/tone.js';
import {Faced} from '../host/kit.js';
import {Checker, loadCache, saveCache} from '../updates/sources.js';
import {KINDS, KIND_LABELS, nextDue, summarize} from '../updates/summary.js';

const center = Clutter.ActorAlign.CENTER;
const box = (style_class, vertical = false) => new St.BoxLayout({style_class, ...(vertical && VERTICAL)});
const label = (style_class, text = '') => new St.Label({style_class, text, y_align: center});

const TICK_S = 60;            // refreshes "Checked N minutes ago" and starts a check when one is due
const FIRST_CHECK_S = 10;     // after start(): give the login / unlock a moment first
const AFTER_RESUME_S = 20;    // after waking from suspend: let the network come back
const UPDATERS = ['update-manager.desktop', 'org.gnome.Software.desktop'];

export class UpdatesCard {
    width = 430;              // logical px: the same size as the Wi-Fi doctor, so the cards form a set
    _result = null;
    _checking = false;
    _started = false;
    _sources = [];            // GLib source ids
    _sleepId = 0;

    constructor({size = 'large', test = true, dressed = null} = {}) {
        this._checker = new Checker(msg => console.debug(`updatescard: ${msg}`));
        if (dressed) {
            this._faced = new Faced({...dressed, size, open: () => this._openUpdater(), check: () => this.checkNow()});
            ({actor: this.actor, sheet: this.sheet} = this._faced);
        } else {
            this._build();
            this._fit(size);
        }
        this._render();
        loadCache().then(cached => {
            if (this._destroyed || this._result || !cached)
                return;
            this._result = cached;
            this._render();
        });
        if (test && GLib.getenv('SHOT_OUT'))
            this._installTestHook();
    }

    _fit(size) {
        this.actor.add_style_class_name('dw-' + size);
        const [header, tiles, section, list, , buttons, foot] = this.actor.get_children();
        if (size !== 'large') {
            this._compact = true;
            section.hide();
            list.hide();
            buttons.hide();
            foot.hide();
        }
        if (size === 'small') {
            this._small = true;
            tiles.hide();
            this._figure = label('dw-figure');
            this.actor.add_child(this._figure);
            this._pill.x_align = Clutter.ActorAlign.START;
            header.remove_child(this._pill);
            this.actor.add_child(this._pill);
        }
    }

    setAccent(accent) {
        if (this._faced)
            return this._faced.setAccent();
        this._caption.style = ink('color: ' + accent + ';');
    }

    _build() {
        this.actor = box('dw-card dw-up-card', true);
        this.actor.reactive = true;

        const header = box('dw-header');
        this._icon = new St.Icon({style_class: 'dw-icon', icon_name: 'view-refresh-symbolic', y_align: center});
        header.add_child(this._icon);
        const names = box('dw-names', true);
        names.x_expand = true;
        names.y_align = center;
        this._caption = label('dw-heading', 'UPDATES');
        names.add_child(this._caption);
        this._subtitle = label('dw-subtitle');
        names.add_child(this._subtitle);
        header.add_child(names);
        this._pill = label('dw-pill');
        header.add_child(this._pill);
        this.actor.add_child(header);

        const tiles = box('dw-row');
        tiles.layout_manager.homogeneous = true;
        this._values = {};
        for (const kind of KINDS) {
            const tile = box('dw-tile dw-up-tile', true);
            tile.x_expand = true;
            tile.add_child(label('dw-title', KIND_LABELS[kind].toUpperCase()));
            this._values[kind] = label('dw-value dw-up-value');
            tile.add_child(this._values[kind]);
            tiles.add_child(tile);
        }
        this.actor.add_child(tiles);

        this._section = label('dw-title dw-up-section', 'BIGGEST ONES');
        this.actor.add_child(this._section);
        this._list = box('dw-up-list', true);
        this.actor.add_child(this._list);
        this._message = label('dw-up-message');
        this._message.clutter_text.line_wrap = true;
        this._message.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
        this.actor.add_child(this._message);

        const buttons = box('dw-row dw-buttons dw-up-buttons');
        buttons.layout_manager.homogeneous = true;
        this._open = new St.Button({style_class: 'dw-button dw-primary dw-up-button', label: 'Open Software Updater',
            x_expand: true, can_focus: true});
        this._open.connect('clicked', () => this._openUpdater());
        this._checkButton = new St.Button({style_class: 'dw-button dw-up-button dw-up-secondary', label: 'Check now',
            x_expand: true, can_focus: true});
        this._checkButton.connect('clicked', () => this.checkNow());
        buttons.add_child(this._open);
        buttons.add_child(this._checkButton);
        this.actor.add_child(buttons);

        const foot = label('dw-up-foot', "It only counts and shows. Installing is always done by your system's own updater.");
        foot.x_align = center;
        foot.clutter_text.line_wrap = true;
        foot.clutter_text.line_alignment = Pango.Alignment.CENTER;
        foot.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
        this.actor.add_child(foot);
    }

    // ---- lifecycle (the host calls start/stop when the card is shown / covered / hidden) ----

    start() {
        if (this._started || this._destroyed)
            return;
        this._started = true;
        this._sources.push(GLib.timeout_add_seconds(GLib.PRIORITY_LOW, TICK_S, () => {
            this._tick();
            return GLib.SOURCE_CONTINUE;
        }));
        this._later(FIRST_CHECK_S);
        this._sleepId = Gio.DBus.system.signal_subscribe('org.freedesktop.login1', 'org.freedesktop.login1.Manager',
            'PrepareForSleep', '/org/freedesktop/login1', null, Gio.DBusSignalFlags.NONE,
            (_c, _s, _p, _i, _n, params) => {
                const [sleeping] = params.deepUnpack();
                if (!sleeping)
                    this._later(AFTER_RESUME_S);
            });
        this._renderTime();
    }

    stop() {
        if (!this._started)
            return;
        this._started = false;
        for (const id of this._sources.splice(0))
            GLib.Source.remove(id);
        if (this._sleepId)
            Gio.DBus.system.signal_unsubscribe(this._sleepId);
        this._sleepId = 0;
        // a paused card does not keep processes running; the check is still due when it starts again
        this._checker.cancel();
    }

    // the deskwidgets@local host calls setActive(bool)
    setActive(active) {
        if (active)
            this.start();
        else
            this.stop();
    }

    destroy() {
        if (this._destroyed)
            return;
        this.stop();
        this._destroyed = true;
        if (globalThis.__updatesTest?.card === this)
            delete globalThis.__updatesTest;
        this.actor.destroy();
        this.actor = null;
    }

    // ---- checking ----

    _later(seconds) {
        const id = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, seconds, () => {
            this._sources = this._sources.filter(s => s !== id);
            this._tick();
            return GLib.SOURCE_REMOVE;
        });
        this._sources.push(id);
    }

    _tick() {
        if (this._destroyed)
            return;
        this._renderTime();
        // wall clock, so time spent suspended counts too
        if (this._started && !this._injected && Date.now() >= nextDue(this._result))
            this.checkNow();
    }

    async checkNow() {
        if (this._destroyed || this._checker.busy)
            return;
        this._injected = false;
        this._checking = true;
        this._render();
        let result = null;
        try {
            result = await this._checker.check();
        } catch (e) {
            console.warn(`updatescard: check failed: ${e.message}`);
        }
        if (this._destroyed)
            return;
        this._checking = false;
        if (result && !this._injected) {
            this._result = result;
            saveCache(result);
        }
        this._render();
    }

    _openUpdater() {
        const apps = Shell.AppSystem.get_default();
        for (const id of UPDATERS) {
            const app = apps.lookup_app(id);
            if (!app)
                continue;
            try {
                if (id === 'org.gnome.Software.desktop')
                    Gio.Subprocess.new(['gnome-software', '--mode=updates'], Gio.SubprocessFlags.NONE);
                else
                    app.activate();
                return;
            } catch (e) {
                console.warn(`updatescard: could not open ${id}: ${e.message}`);
            }
        }
    }

    // ---- drawing ----

    _render() {
        if (this._destroyed)
            return;
        const s = summarize(this._result, Date.now(), {checking: this._checking});
        if (this._faced)
            return this._faced.tell({...s, known: !!this._result, checking: this._checking});
        if (this._figure)
            this._figure.text = !this._result || s.allFailed ? '—' : String(s.total).padStart(2, '0');
        this._pill.text = s.pill.text;
        this._pill.style_class = 'dw-pill ' + s.pill.style;
        this._renderSubtitle(s);
        this._icon.style_class = 'dw-icon ' + s.pill.style;
        for (const kind of KINDS) {
            const n = s.counts[kind];
            this._values[kind].text = n === null ? '—' : String(n);
            this._values[kind].style_class = n === null || n === 0 && !this._result
                ? 'dw-value dw-up-value dw-up-dim' : 'dw-value dw-up-value';
        }
        this._list.destroy_all_children();
        for (const row of s.rows)
            this._list.add_child(this._row(row));
        this._section.visible = this._list.visible = !this._compact && s.rows.length > 0;
        this._message.visible = !!s.message && !this._small;
        this._message.text = s.message ?? '';
        this._message.style_class = 'dw-up-message ' + s.pill.style;
        this._checkButton.label = this._checking ? 'Checking…' : 'Check now';
        this._checkButton.reactive = !this._checking;
    }

    _renderSubtitle(summary) {
        const security = this._small && summary.security;
        this._subtitle.style_class = security ? 'dw-subtitle dw-security' : 'dw-subtitle';
        if (security)
            this._subtitle.text = security === 1 ? '1 security update' : security + ' security updates';
        else
            this._subtitle.text = this._small ? summary.subtitle.replace(/^Checked /, '') : summary.subtitle;
    }

    _renderTime() {
        if (!this._checking && !this._destroyed && this._faced)
            this._render();
        else if (!this._checking && !this._destroyed)
            this._renderSubtitle(summarize(this._result, Date.now()));
    }

    _row(row) {
        const line = box('dw-up-row');
        line.add_child(label('dw-up-name', row.label));
        const extra = [];
        if (row.count > 1)
            extra.push(`${row.count} packages`);
        if (row.kind !== 'system')
            extra.push(row.kind);
        if (extra.length)
            line.add_child(label('dw-up-count', `· ${extra.join(' · ')}`));
        const spacer = new St.Widget({x_expand: true});
        line.add_child(spacer);
        if (row.security)
            line.add_child(label('dw-up-sec', 'security'));
        return line;
    }

    // ---- headless test hook (only when SHOT_OUT is set) ----

    _installTestHook() {
        const card = this;
        globalThis.__updatesTest = {
            card,
            async inject(name) {
                const {FIXTURES} = await import('../updates/fixtures.js');
                card._checker.cancel();
                card._checking = false;
                card._injected = true;
                card._result = FIXTURES[name](Date.now());
                card._render();
            },
            real: () => card.checkNow(),
            state: () => ({
                started: card._started, checking: card._checking, injected: !!card._injected,
                sources: card._sources.length, sleep: card._sleepId !== 0,
                pill: card._pill?.text, subtitle: card._subtitle?.text,
                counts: KINDS.map(k => card._values[k]?.text).join('/'),
                rows: card._list?.get_children().map(r => r.get_children().map(c => c.text ?? '').join(' ').trim()),
                via: card._result?.via, errors: card._result?.errors,
                size: card.actor ? `${card.actor.width}x${card.actor.height}` : null,
            }),
        };
    }
}
