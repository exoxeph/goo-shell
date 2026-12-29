// The symbiote's strength lives in Parasite's settings; its folder sits beside this one. Without Parasite (or with one
// from before the setting) it is subtle.
import Gio from 'gi://Gio';

const POWER = {off: 0, subtle: 0.6, full: 1};
const HURRY = {calm: 1, normal: 1.4, fast: 2, light: 2};

export class Strength {
    /** `dir`: this extension's folder. `gate`: a switch in the same settings that also turns it off. */
    constructor(dir, gate, onChange = null) {
        this._gate = gate;
        try {
            const folder = dir.get_parent().get_child('parasite@local').get_child('schemas');
            const schema = Gio.SettingsSchemaSource.new_from_directory(folder.get_path(),
                Gio.SettingsSchemaSource.get_default(), false).lookup('org.gnome.shell.extensions.parasite', false);
            if (schema?.has_key('strength') && (!gate || schema.has_key(gate)))
                this._settings = new Gio.Settings({settings_schema: this._schema = schema});
        } catch {
            // not installed: the default stands
        }
        if (this._settings && onChange) {
            this._ids = ['strength', 'speed', 'style', gate].filter(key => key && this._schema.has_key(key))
                .map(key => this._settings.connect(`changed::${key}`, () => onChange()));
        }
    }

    get power() {
        if (this._gate && this._settings && !this._settings.get_boolean(this._gate))
            return 0;
        return POWER[this._settings?.get_string('strength') ?? 'subtle'] ?? 0.6;
    }

    /** The speed setting: how much quicker than Isle's own springs. */
    get hurry() {
        return HURRY[this.speed];
    }

    /** Whether Venom draws it, not Lite. */
    get venom() {
        return !!this._settings && this._schema.has_key('style') && this._settings.get_string('style') === 'venom' && this.speed !== 'light';
    }

    get speed() {
        return this._settings && this._schema.has_key('speed') ? this._settings.get_string('speed') : 'normal';
    }

    destroy() {
        for (const id of this._ids ?? [])
            this._settings.disconnect(id);
        this._ids = [];
        this._settings = null;
    }
}
