// The light theme, chosen with the `tone` setting. Dark is what everything is drawn for.
import Gio from 'gi://Gio';
import {isLight} from '../tone.js';
import {allLight, isDark, restore, setDark} from './desktop.js';
import {Others} from './others.js';
import {restartOurs} from './restart.js';

export class Light {
    constructor(settings) {
        this._settings = settings;
        this._look = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        this._ids = [
            [settings, settings.connect('changed::tone', () => this._follow())],
            [this._look, this._look.connect('changed::color-scheme', () => this._darkened())],
        ];
        this._others = isLight() ? new Others() : null;
        this._follow();
        this._darkened();       // it may have gone dark while we were off, as on the lock screen
    }

    get _wanted() {
        return this._settings.get_string('tone') === 'light';
    }

    _follow() {
        const saved = this._settings.get_string('tone-before');
        if (this._wanted && !saved) {
            this._settings.set_string('tone-before', JSON.stringify(allLight()));
        } else if (!this._wanted && saved) {
            this._settings.set_string('tone-before', '');
            restore(JSON.parse(saved));
        }
        if (this._wanted !== isLight())
            restartOurs();
    }

    // GNOME's own Dark Style switch: white goo cannot hold its white text, so the goo goes dark with it
    _darkened() {
        if (!this._wanted || !isDark())
            return;
        const before = JSON.parse(this._settings.get_string('tone-before') || '{}');
        this._settings.set_string('tone-before', JSON.stringify({...before, 'org.gnome.desktop.interface color-scheme': 'prefer-dark'}));
        this._settings.set_string('tone', 'dark');
        setDark(true);
    }

    destroy() {
        this._ids.forEach(([source, id]) => source.disconnect(id));
        this._others?.destroy();
        this._others = null;
    }
}
