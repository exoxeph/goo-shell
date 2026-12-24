// Pictures in notes and cards: copied into notes/attachments/ and linked in Markdown.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import {localFile} from './store.js';

const TYPES = {'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp'};
const LIMIT = 20 * 1024 * 1024;

/** The link from a note (or board) file to a picture in notes/attachments/. */
export function pictureLink(notePath, name) {
    const folders = notePath.split('/').slice(0, -1);
    const target = ['notes', 'attachments'];
    let same = 0;
    while (same < folders.length && folders[same] === target[same]) same++;
    return [...folders.slice(same).map(() => '..'), ...target.slice(same), name].join('/');
}

/**
 * True when the clipboard holds a picture and no text; `done(link)` follows once it is saved.
 * Text is always left to the ordinary paste.
 */
export function pastePicture(root, notePath, done) {
    const clipboard = St.Clipboard.get_default();
    const types = clipboard.get_mimetypes(St.ClipboardType.CLIPBOARD);
    const type = Object.keys(TYPES).find(t => types.includes(t));
    if (!type || types.some(t => t.startsWith('text/plain') || ['UTF8_STRING', 'STRING', 'TEXT'].includes(t)))
        return false;
    clipboard.get_content(St.ClipboardType.CLIPBOARD, type, (_, bytes) => {
        try {
            const data = bytes?.get_data();
            if (!data?.length || data.length > LIMIT) return;
            const name = `picture-${GLib.DateTime.new_now_local().format('%F-%H%M%S')}-${GLib.random_int_range(1000, 10000)}.${TYPES[type]}`;
            const stream = localFile(root, `notes/attachments/${name}`, true).create(Gio.FileCreateFlags.PRIVATE, null);
            stream.write_all(data, null);
            stream.close(null);
            done(pictureLink(notePath, name));
        } catch (error) {
            console.warn(`deskwidgets: the picture was not pasted: ${error.message}`);
        }
    });
    return true;
}
