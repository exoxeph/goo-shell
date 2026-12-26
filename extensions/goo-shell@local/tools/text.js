// Reading a small text file, for the shell, the settings window and the search alike.
import GLib from 'gi://GLib';

/** null when it is not there, or cannot be read. `strict`: also when it is not proper text. */
export function readText(path, strict = false) {
    try {
        return new TextDecoder('utf-8', {fatal: strict}).decode(GLib.file_get_contents(path)[1]);
    } catch {
        return null;
    }
}
