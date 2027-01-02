// Isle's mascot as a widget, looking as Isle's settings have it (bot-shape, bot-color).
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import {Bot, paletteFor} from './bot.js';

function isleLook(extensionDir) {
    try {
        const schemas = extensionDir.get_parent().get_child('isle@zickrian.github.io').get_child('schemas').get_path();
        const source = Gio.SettingsSchemaSource.new_from_directory(schemas, Gio.SettingsSchemaSource.get_default(), false);
        const settings = new Gio.Settings({settings_schema: source.lookup('org.gnome.shell.extensions.isle', true)});
        return {shape: settings.get_string('bot-shape'), color: settings.get_string('bot-color')};
    } catch {
        return {shape: 'witch-hat', color: 'ink'};
    }
}

/** `size` CSS px square. Returns the actor, with `bot` (setForm, gesture, blink), `look` ({x, y} or null) and `still`: it holds its pose. */
export function botFace(extensionDir, size, colorOverride = null) {
    const {shape, color: isleColor} = isleLook(extensionDir);
    const color = colorOverride ?? isleColor;
    const pixels = size * St.ThemeContext.get_for_stage(global.stage).scale_factor;
    const area = new St.DrawingArea({width: pixels, height: pixels, x_align: Clutter.ActorAlign.CENTER,
        y_align: Clutter.ActorAlign.CENTER});
    area.bot = new Bot({shape, palette: paletteFor(color, 'match', shape)});
    area.look = null;
    const start = GLib.get_monotonic_time();
    area.connect('repaint', () => {
        const cr = area.get_context();
        const [w] = area.get_surface_size();
        // room round it for the hop and the hat
        cr.translate(w * 0.08, w * 0.1);
        area.bot.paint(cr, w * 0.84);
        cr.$dispose();
    });
    const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 33, () => {
        if (area.still)
            return GLib.SOURCE_CONTINUE;
        area.bot.step((GLib.get_monotonic_time() - start) / 1e6, area.look);
        area.queue_repaint();
        return GLib.SOURCE_CONTINUE;
    });
    area.connect('destroy', () => GLib.source_remove(id));
    return area;
}
