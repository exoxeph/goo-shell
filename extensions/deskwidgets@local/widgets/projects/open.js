// SPDX-License-Identifier: GPL-3.0-or-later
// Opens the folder of a project: in your editor, in a terminal, or its page on GitHub. Of several editors the one you use most.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';

const EDITORS = ['code', 'com.microsoft.VSCode', 'com.visualstudio.code', 'code-insiders', 'codium', 'com.vscodium.codium', 'cursor', 'windsurf',
    'antigravity', 'dev.zed.Zed', 'zed', 'sublime_text', 'com.sublimetext.three', 'org.gnome.Builder'];
// each with how it is told the folder
const TERMINALS = {
    'com.mitchellh.ghostty': 'ghostty --working-directory=', 'org.gnome.Terminal': 'gnome-terminal --working-directory=',
    'org.gnome.Console': 'kgx --working-directory=', 'org.gnome.Ptyxis': 'ptyxis --new-window --working-directory=',
    'Alacritty': 'alacritty --working-directory=', 'kitty': 'kitty --directory=',
};

function favourite(ids) {
    const there = ids.map(id => Shell.AppSystem.get_default().lookup_app(`${id}.desktop`)).filter(Boolean);
    return Shell.AppUsage.get_default().get_most_used().find(app => there.includes(app)) ?? there[0] ?? null;
}

const context = () => global.create_app_launch_context(0, -1);

export function editor(path) {
    const folder = Gio.File.new_for_path(path), app = favourite(EDITORS);
    if (app)
        app.get_app_info().launch([folder], context());
    else
        Gio.AppInfo.launch_default_for_uri(folder.get_uri(), context());
}

const terminalApp = () => favourite(Object.keys(TERMINALS).filter(id => GLib.find_program_in_path(TERMINALS[id].split(' ')[0])));

export const hasTerminal = () => !!terminalApp();

export function terminal(path) {
    const app = terminalApp();
    // a % would be read as a field of the command
    const command = TERMINALS[app.get_id().replace(/\.desktop$/, '')] + GLib.shell_quote(path).replaceAll('%', '%%');
    Gio.AppInfo.create_from_commandline(command, app.get_name(), Gio.AppInfoCreateFlags.NONE).launch([], context());
}

export const page = url => Gio.AppInfo.launch_default_for_uri(url, context());
