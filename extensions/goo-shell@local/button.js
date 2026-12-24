// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as Updates from './updates.js';

const REST = 110;

// A terminal, so the person sees each step and answers its questions.
function terminal() {
    const found = ['ptyxis', 'kgx', 'gnome-terminal'].find(name => GLib.find_program_in_path(name));
    return found && [found, '--', 'sh', '-c',
        `${Updates.COMMAND}; echo; echo "Log out and back in to finish. Press Enter to close."; read _`];
}

/** The top bar icon that is there only while a newer release is waiting. */
export class UpdateButton {
    constructor(latest, installed, session) {
        this.latest = latest;
        this._cancel = new Gio.Cancellable();
        this._button = new PanelMenu.Button(0.5, `Goo Shell ${latest} is out`, false);
        const stack = new St.Widget({layout_manager: new Clutter.BinLayout(), y_align: Clutter.ActorAlign.CENTER});
        this._glow = new St.Widget({style_class: 'goo-update-glow', x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER});
        stack.add_child(this._glow);
        stack.add_child(new St.Icon({icon_name: 'software-update-available-symbolic',
            style_class: 'system-status-icon goo-update-icon'}));
        this._button.add_child(stack);

        const menu = this._button.menu;
        const line = (text, style) => {
            const item = new PopupMenu.PopupBaseMenuItem({reactive: false, can_focus: false});
            const label = new St.Label({text, style_class: style});
            label.clutter_text.line_wrap = true;
            item.add_child(label);
            menu.addMenuItem(item);
            return label;
        };
        line(`Goo Shell ${latest} is out`, 'goo-update-title');
        line(`You have ${installed}`, 'goo-update-small');
        const notes = line('Loading what’s new…', 'goo-update-notes');
        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        const command = terminal();
        if (command)
            menu.addAction('Update now', () => Gio.Subprocess.new(command, Gio.SubprocessFlags.NONE));
        menu.addAction('Copy update command', () =>
            St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, Updates.COMMAND));
        menu.addAction('Open release page', () => Gio.AppInfo.launch_default_for_uri(
            Updates.notesUrl(latest), global.create_app_launch_context(0, -1)));
        Updates.releaseNotes(latest, session, this._cancel)
            .then(text => (notes.text = text))
            .catch(() => {
                if (!this._cancel.is_cancelled())
                    notes.text = 'See the release page for what’s new.';
            });

        Main.panel.addToStatusArea('goo-shell-update', this._button, 0, 'right');
        this._pulse();
    }

    // Breathes for as long as the update waits: about 5% of one processor core at 60 frames a second.
    _pulse() {
        const breath = new Clutter.PropertyTransition({property_name: 'opacity', duration: 1100,
            progress_mode: Clutter.AnimationMode.EASE_IN_OUT_SINE, repeat_count: -1, auto_reverse: true});
        breath.set_from(REST);
        breath.set_to(255);
        this._glow.add_transition('breath', breath);
    }

    destroy() {
        this._cancel.cancel();
        this._glow.remove_all_transitions();
        this._button.destroy();
    }
}
