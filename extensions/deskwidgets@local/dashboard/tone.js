// Dark or light, as chosen in Goo Shell settings; dark without them. Colours are written for the dark theme everywhere and go
// through ink() where code sets them; a stylesheet and the goo's shader turn over by themselves.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {flip, flipped, flippedSheet} from './flip.js';

let light = false;

export const isLight = () => light;

/** A colour, a style with colours in it, or [r, g, b, a] from 0 to 1, for the theme that is on. Ask while drawing, not while
 *  loading: the theme is known once the add-on starts. Not for photos, yarn or colours someone chose. */
export const ink = style => !light || !style ? style
    : Array.isArray(style) ? [...flip(style.slice(0, 3)), ...style.slice(3)] : flipped(style);

function chosen(dir) {
    try {
        const folder = dir.get_parent().get_child('goo-shell@local').get_child('schemas').get_path();
        const schema = Gio.SettingsSchemaSource.new_from_directory(folder, Gio.SettingsSchemaSource.get_default(), false)
            .lookup('org.gnome.shell.extensions.goo-shell', false);
        return schema?.has_key('tone') && new Gio.Settings({settings_schema: schema}).get_string('tone') === 'light';
    } catch {
        return false;       // Goo Shell itself is not installed
    }
}

// the add-on's stylesheet for the light theme, made from its own
function lightSheet({dir, uuid}) {
    const source = dir.get_child('stylesheet.css');
    if (!source.query_exists(null))
        return null;
    const folder = `${GLib.get_user_cache_dir()}/goo-shell`, file = Gio.File.new_for_path(`${folder}/${uuid}.css`);
    GLib.mkdir_with_parents(folder, 0o700);
    GLib.file_set_contents(file.get_path(), flippedSheet(new TextDecoder().decode(source.load_contents(null)[1])));
    return file;
}

// GNOME loads and unloads what it finds as the add-on's `stylesheet`
function dress(uuid, file) {
    const entry = Main.extensionManager.lookup(uuid), theme = St.ThemeContext.get_for_stage(global.stage).get_theme();
    if (!entry?.stylesheet || !file || entry.stylesheet.equal(file))
        return;
    theme.load_stylesheet(file);
    theme.unload_stylesheet(entry.stylesheet);
    entry.stylesheet = file;
}

/** The add-on in the chosen theme. Goo Shell starts it again when that changes. */
export const toned = AddOn => class extends AddOn {
    enable() {
        light = chosen(this.dir);
        if (light) {
            try {
                dress(this.uuid, lightSheet(this));
            } catch (error) {
                console.warn(`${this.uuid}: no light styles: ${error.message}`);
            }
        }
        return super.enable();
    }

    disable() {
        super.disable();
        dress(this.uuid, this.dir.get_child('stylesheet.css'));
    }
};
