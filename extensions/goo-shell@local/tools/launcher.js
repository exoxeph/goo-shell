// Goo Shell's commands in Vicinae, the launcher on Super: one small script each, in our own folder.
// Each only asks the shell to run one fixed command. Without Vicinae nothing is written.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {COMMANDS} from '../actions.js';

const MARK = '# goo-shell: written by Goo Shell, removed when it is switched off';
const CALL = 'gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell/Extensions/GooShell ' +
    '--method org.gnome.Shell.Extensions.GooShell.Run';

const base = () => `${GLib.get_user_data_dir()}/vicinae`;

export const scriptFor = (id, title) => `#!/bin/sh
${MARK}
# @vicinae.schemaVersion 1
# @vicinae.title ${title}
# @vicinae.mode silent
# @vicinae.packageName Goo Shell
exec ${CALL} ${id} >/dev/null
`;

export function write() {
    if (!GLib.file_test(base(), GLib.FileTest.IS_DIR))
        return false;
    const folder = `${base()}/scripts/goo-shell`;
    GLib.mkdir_with_parents(folder, 0o700);
    let changed = false;
    for (const [id, title, needs] of COMMANDS) {
        const path = `${folder}/${id}.sh`;
        if (needs && !GLib.find_program_in_path(needs)) {
            GLib.unlink(path);
            continue;
        }
        const text = scriptFor(id, title);
        const [, old] = GLib.file_test(path, GLib.FileTest.EXISTS) ? GLib.file_get_contents(path) : [false, null];
        if (!old || new TextDecoder().decode(old) !== text) {
            changed = true;
            GLib.file_set_contents(path, text);
            Gio.File.new_for_path(path).set_attribute_uint32('unix::mode', 0o700,
                Gio.FileQueryInfoFlags.NONE, null);
        }
    }
    // Vicinae only looks at its script folders when asked
    if (changed && GLib.find_program_in_path('vicinae'))
        Gio.Subprocess.new(['vicinae', 'cmd', 'launch', 'core:reload-scripts'], Gio.SubprocessFlags.STDERR_SILENCE);
    return true;
}

export function remove() {
    const folder = `${base()}/scripts/goo-shell`;
    for (const [id] of COMMANDS)
        GLib.unlink(`${folder}/${id}.sh`);
    GLib.rmdir(folder);
}
