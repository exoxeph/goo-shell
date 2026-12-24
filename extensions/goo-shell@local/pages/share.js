// The "Save and load" page.
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import {clean} from '../share.js';
import {apply, canUndo, changes, collect, undo} from './profile.js';

const button = (label, clicked, style = []) => {
    const made = new Gtk.Button({label, valign: Gtk.Align.CENTER, css_classes: style});
    made.connect('clicked', clicked);
    return made;
};

/** host: {window, toast, states(), setAddon(uuid, on), names} */
export function sharePage(host) {
    const page = new Adw.PreferencesPage({name: 'share', title: 'Save and load', icon_name: 'document-save-symbolic'});
    const group = new Adw.PreferencesGroup({title: 'Your setup as one file',
        description: 'Add-on switches, widgets and where they sit, bar shape, shortcuts and colours. ' +
            'Never in it: tokens, notes, boards, folders, Wi-Fi names, your city or widget approvals.'});
    page.add(group);

    const save = new Adw.ActionRow({title: 'Save my setup'});
    const picture = new Adw.SwitchRow({title: 'Include my wallpaper',
        subtitle: 'Saved as a plain copy, without the photo’s name or location'});
    save.add_suffix(button('Save…', () => {
        const dialog = new Gtk.FileDialog({title: 'Save my setup', initial_name: 'my-goo-shell.json'});
        dialog.save(host.window, null, (source, result) => {
            let file;
            try {
                file = source.save_finish(result);
            } catch {
                return; // closed without choosing
            }
            host.states().then(states => {
                const data = collect(states, picture.active);
                file.replace_contents(new TextEncoder().encode(JSON.stringify(data, null, 1)), null, false,
                    Gio.FileCreateFlags.NONE, null);
                host.toast('Saved');
            }).catch(error => host.toast(error.message));
        });
    }, ['suggested-action']));
    group.add(save);
    group.add(picture);

    const load = new Adw.ActionRow({title: 'Load a setup', subtitle: 'You see what would change first'});
    const back = new Adw.ActionRow({title: 'Undo the last load', subtitle: 'Puts back what it replaced'});
    const refresh = () => (back.visible = canUndo());
    load.add_suffix(button('Load…', () => {
        const dialog = new Gtk.FileDialog({title: 'Load a setup'});
        dialog.open(host.window, null, (source, result) => {
            let file;
            try {
                file = source.open_finish(result);
            } catch {
                return;
            }
            preview(host, file, refresh).catch(error => host.toast(error.message));
        });
    }));
    group.add(load);
    back.add_suffix(button('Undo', () => host.states()
        .then(states => undo(states, host.setAddon))
        .then(() => host.toast('Put back'))
        .catch(error => host.toast(error.message))
        .finally(refresh)));
    group.add(back);
    refresh();
    return page;
}

/** Shows what a file would change, and applies it only on "Load". */
export async function preview(host, file, done = () => {}) {
    const size = file.query_info('standard::size', Gio.FileQueryInfoFlags.NONE, null).get_size();
    if (size > 40e6)
        throw Error('That file is too big to be a settings file');
    const [, bytes] = file.load_contents(null);
    const wanted = clean(new TextDecoder().decode(bytes));
    const states = await host.states();
    const list = changes(wanted, states, host.setAddon, host.names);
    const dialog = new Adw.MessageDialog({transient_for: host.window, modal: true,
        heading: list.length ? 'Load this setup?' : 'Nothing to change',
        body: list.length ? `Your setup now is kept, so you can undo.\n\n${list.map(c => `• ${c.text}`).join('\n')}`
            : 'It matches what you have.'});
    dialog.add_response('cancel', list.length ? 'Cancel' : 'Close');
    dialog.close_response = 'cancel';
    if (list.length) {
        dialog.add_response('load', 'Load');
        dialog.set_response_appearance('load', Adw.ResponseAppearance.SUGGESTED);
    }
    dialog.connect('response', (_, response) => {
        if (response === 'load') {
            apply(list, states, host.setAddon).then(() => host.toast('Loaded'))
                .catch(error => host.toast(error.message)).finally(done);
        }
    });
    dialog.present();
    return {dialog, list};
}
