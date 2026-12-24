// What the search lists. Used by search.js outside the shell, so only Gio and GLib.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {githubProject} from './actions.js';

const read = path => {
    try {
        const [, bytes] = GLib.file_get_contents(path);
        return new TextDecoder().decode(bytes);
    } catch {
        return null;
    }
};

// Names inside a folder, links left out.
function list(path, type) {
    const names = [];
    try {
        const files = Gio.File.new_for_path(path).enumerate_children('standard::name,standard::type',
            Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null);
        for (let info; (info = files.next_file(null));) {
            if (info.get_file_type() === type)
                names.push(info.get_name());
        }
        files.close(null);
    } catch {
        // not there, or not readable: nothing to list
    }
    return names.sort();
}

const clean = text => text.replace(/[\t\n\r]/g, ' ').trim().slice(0, 120);
const title = text => clean(text.replace(/<!--.*?-->/g, '').replace(/!\[[^\]]*\]\([^)]*\)/g, 'picture')
    .replace(/^#+\s*/, ''));

/** [{line, kind, name, item} | {line, url}] */
export function entries(root, folders) {
    const found = [];
    const note = path => {
        const text = read(`${root}/${path}`);
        const first = text?.split('\n').find(l => title(l));
        if (first)
            found.push({line: `Note · ${title(first)}`, kind: 'note', name: path, item: ''});
    };
    if (read(`${root}/inbox.md`))
        note('inbox.md');
    for (const file of list(`${root}/notes`, Gio.FileType.REGULAR).reverse()) {
        if (file.endsWith('.md'))
            note(`notes/${file}`);
    }
    for (const file of list(`${root}/boards`, Gio.FileType.REGULAR)) {
        if (!file.endsWith('.md'))
            continue;
        const name = file.slice(0, -3);
        let column = '';
        for (const line of (read(`${root}/boards/${file}`) ?? '').split('\n')) {
            const heading = line.match(/^## (.+?)(\s*\(\d+\))?\s*$/);
            const card = line.match(/^- \[.\] (.+)$/);
            if (heading)
                column = heading[1];
            else if (card && column && column !== 'Archive' && title(card[1]))
                found.push({line: `Card · ${title(card[1])} — ${name}, ${column}`, kind: 'card', name, item: title(card[1])});
        }
    }
    const seen = new Set();
    // As deep as Code Pulse looks: three folders down, stopping at the first repo.
    const walk = (dir, depth) => {
        const config = read(`${dir}/.git/config`);
        if (config !== null) {
            const project = githubProject(config);
            if (project && !seen.has(project)) {
                seen.add(project);
                found.push({line: `GitHub · ${project}`, url: `https://github.com/${project}`});
            }
        } else if (depth < 3) {
            for (const name of list(dir, Gio.FileType.DIRECTORY)) {
                if (!name.startsWith('.') && name !== 'node_modules')
                    walk(`${dir}/${name}`, depth + 1);
            }
        }
    };
    for (const folder of folders)
        walk(folder, 0);
    return found;
}
