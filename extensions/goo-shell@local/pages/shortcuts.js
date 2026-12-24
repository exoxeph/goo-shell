// The "Shortcuts" page: see them all, press new keys, take one off, put the default back.
import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import {clashes, pretty} from '../actions.js';
import {settingsFor, shortcuts} from '../tools/keys.js';

function store(row, accels) {
    const settings = settingsFor(row.schema);
    if (settings.get_value(row.key).get_type_string() === 'as')
        settings.set_strv(row.key, accels);
    else
        settings.set_string(row.key, accels[0] ?? '');
}

// Press the keys you want. Backspace takes the shortcut off; Esc leaves it as it was.
function record(window, row, done) {
    const dialog = new Adw.MessageDialog({transient_for: window, modal: true, heading: row.title,
        body: 'Press the new keys. Backspace takes the shortcut off, Esc leaves it.'});
    dialog.add_response('cancel', 'Cancel');
    dialog.close_response = 'cancel';
    const controller = new Gtk.EventControllerKey();
    controller.set_propagation_phase(Gtk.PropagationPhase.CAPTURE);
    controller.connect('key-pressed', (_, keyval, _code, state) => {
        const mods = state & Gtk.accelerator_get_default_mod_mask();
        if (!mods && keyval === Gdk.KEY_Escape) {
            dialog.close();
        } else if (!mods && keyval === Gdk.KEY_BackSpace) {
            store(row, []);
            done();
            dialog.close();
        } else {
            const key = Gdk.keyval_to_lower(keyval);
            const plain = !(mods & ~Gdk.ModifierType.SHIFT_MASK);
            const alone = plain && !(keyval >= Gdk.KEY_F1 && keyval <= Gdk.KEY_F35) && keyval !== Gdk.KEY_Print;
            if (!alone && Gtk.accelerator_valid(key, mods)) {
                store(row, [Gtk.accelerator_name(key, mods)]);
                done();
                dialog.close();
            }
        }
        return true;
    });
    dialog.add_controller(controller);
    dialog.present();
    // so keys GNOME already uses reach the dialog too
    dialog.get_surface()?.inhibit_system_shortcuts?.(null);
}

export function shortcutsPage(window) {
    const page = new Adw.PreferencesPage({name: 'shortcuts', title: 'Shortcuts', icon_name: 'input-keyboard-symbolic'});
    let groups = [];
    const fill = () => {
        for (const group of groups)
            page.remove(group);
        groups = [];
        const rows = shortcuts();
        const twice = clashes(rows);
        const byName = new Map();
        for (const row of rows) {
            let group = byName.get(row.group);
            if (!group) {
                group = new Adw.PreferencesGroup({title: row.group});
                byName.set(row.group, group);
                groups.push(group);
                page.add(group);
            }
            const keys = row.keys.map(pretty);
            const shared = keys.find(k => twice.has(k));
            const line = new Adw.ActionRow({title: GLib.markup_escape_text(row.title, -1),
                subtitle: shared ? GLib.markup_escape_text(`${shared} is also used by ${twice.get(shared).filter(t => t !== row.title).join(', ')}`, -1) : ''});
            if (shared)
                line.add_css_class('error');
            line.add_suffix(new Gtk.Label({label: keys.join('  or  ') || 'none', css_classes: ['dim-label']}));
            if (row.schema) {
                const change = new Gtk.Button({label: 'Change', valign: Gtk.Align.CENTER});
                change.connect('clicked', () => record(window, row, fill));
                const reset = new Gtk.Button({icon_name: 'edit-undo-symbolic', valign: Gtk.Align.CENTER,
                    tooltip_text: 'Back to the default', css_classes: ['flat']});
                reset.connect('clicked', () => {
                    settingsFor(row.schema).reset(row.key);
                    fill();
                });
                line.add_suffix(change);
                line.add_suffix(reset);
            }
            group.add(line);
        }
    };
    fill();
    return page;
}
