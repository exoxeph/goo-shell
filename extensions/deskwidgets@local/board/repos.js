import Gio from 'gi://Gio';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {children} from '../notes/search.js';
import {expand} from '../notes/store.js';

export async function discover(cancel) {
    const ext = Main.extensionManager.lookup('codepulse@local');
    const local = ext?.stateObj?._local;
    if (local?.scannedAt && Array.isArray(local.repos))
        return local.repos.map(({name, path}) => ({name, path, web: local.info?.get(path)?.origin?.web}));
    let roots = ['~/Projects', '~/Desktop'];
    try {
        const source = Gio.SettingsSchemaSource.new_from_directory(ext.path + '/schemas',
            Gio.SettingsSchemaSource.get_default(), false);
        const schema = source.lookup('org.gnome.shell.extensions.codepulse', true);
        if (schema?.has_key('repo-folders'))
            roots = new Gio.Settings({settings_schema: schema}).get_strv('repo-folders');
    } catch {
        // Codepulse is optional.
    }
    const names = [];
    async function scan(dir, depth) {
        if (cancel.is_cancelled())
            return;
        const git = dir.get_child('.git');
        if (git.query_exists(cancel)) {
            if (git.query_file_type(Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, cancel) === Gio.FileType.DIRECTORY)
                names.push({name: dir.get_basename(), path: dir.get_path()});
            return;
        }
        if (depth >= 3)
            return;
        try {
            for await (const info of children(dir, cancel)) {
                const name = info.get_name();
                if (info.get_file_type() === Gio.FileType.DIRECTORY && !name.startsWith('.') &&
                    name !== 'node_modules')
                    await scan(dir.get_child(name), depth + 1);
            }
        } catch {
            // Missing or unreadable folder.
        }
    }
    for (const root of roots.filter(Boolean))
        await scan(Gio.File.new_for_path(expand(root)), 0);
    return names.sort((a, b) => a.name.localeCompare(b.name));
}
