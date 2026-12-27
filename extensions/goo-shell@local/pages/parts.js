// Each add-on's own settings pages, loaded into this window as they are, so there is one place to look
// (and one search box). If one cannot be loaded, its button on the first page still opens it.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {folderOf} from '../tools/keys.js';
import {readText} from '../tools/text.js';

/** uuid, the name to open this page by, and its title here. */
export const PARTS = [
    ['deskwidgets@local', 'widgets', 'Widgets', 'view-grid-symbolic'],
    ['codepulse@local', 'github', 'GitHub', 'utilities-terminal-symbolic'],
    ['islehome@local', 'island', 'Island home', 'go-home-symbolic'],
];

/** The pages `uuid` would put in its own window. */
export async function pagesOf(uuid, window) {
    const path = folderOf(uuid);
    if (!path || !GLib.file_test(`${path}/prefs.js`, GLib.FileTest.EXISTS))
        return [];
    const metadata = JSON.parse(readText(`${path}/metadata.json`));
    const module = await import(Gio.File.new_for_path(`${path}/prefs.js`).get_uri());
    const prefs = new module.default({...metadata, dir: Gio.File.new_for_path(path), path});
    const pages = [];
    // the same window for everything except where its pages land; filling is done in one go
    window.add = page => pages.push(page);
    try {
        prefs.fillPreferencesWindow(window);
    } finally {
        delete window.add;
    }
    return pages;
}
