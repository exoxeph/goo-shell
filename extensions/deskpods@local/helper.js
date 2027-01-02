import GioUnix from 'gi://GioUnix';
import Gtk from 'gi://Gtk?version=4.0';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {decode, defaults, encode, extras} from './store.js';
import {sortDesktop} from './sort.js';
import {welcome} from './menu.js';
import {said} from './said.js';
import {Edge} from './window.js';

const base = GLib.get_user_config_dir();
const dir = base + '/goo-shell';
const config = Gio.File.new_for_path(dir + '/pods.json');
const read = path => new TextDecoder().decode(GLib.file_get_contents(path)[1]);
const special = (key, fallback) => Gio.File.new_for_path(
    GLib.get_user_special_dir(key) || GLib.get_home_dir() + '/' + fallback);
const desktop = special(GLib.UserDirectory.DIRECTORY_DESKTOP, 'Desktop');

let extra = {};
function save(pods) {
    const bytes = new TextEncoder().encode(encode(pods, extra));
    GLib.mkdir_with_parents(dir, 0o700);
    config.replace_contents(bytes, null, true,
        Gio.FileCreateFlags.PRIVATE | Gio.FileCreateFlags.REPLACE_DESTINATION, null);
}

// names and types only: nothing on the desktop is opened or read
function onDesktop() {
    const out = [];
    try {
        const list = desktop.enumerate_children('standard::name,standard::type,standard::is-hidden', 0, null);
        for (let info; (info = list.next_file(null));) {
            if (info.get_is_hidden()) continue;
            out.push({uri: desktop.get_child(info.get_name()).get_uri(), name: info.get_name(),
                directory: info.get_file_type() === Gio.FileType.DIRECTORY});
        }
        list.close(null);
    } catch { /* no desktop folder */ }
    return out;
}

function load() {
    if (config.query_exists(null)) {
        const text = read(config.get_path());
        extra = extras(text);
        return decode(text);
    }
    // $HOME as the Desktop means "no desktop folder": sorting it would list everything you own
    const real = desktop.get_path() !== GLib.get_home_dir();
    let pods = defaults(desktop.get_uri(),
        special(GLib.UserDirectory.DIRECTORY_DOWNLOAD, 'Downloads').get_uri());
    const found = real ? onDesktop() : [];
    if (found.length) {
        const sorted = sortDesktop(pods.filter(p => p.id !== 'desktop'), [], found, desktop.get_uri());
        extra = {seen: sorted.seen, review: true};
        pods = sorted.pods;
    }
    save(pods);
    return pods;
}

let accent = '#8fd8f2';
try {
    const hex = read(base + '/goo-accent').trim();
    if (/^#[0-9a-f]{6}$/i.test(hex)) accent = hex;
} catch { /* optional */ }

const pods = load();
const app = new Gtk.Application({flags: Gio.ApplicationFlags.NON_UNIQUE});
app.connect('activate', () => {
    // what the desktop has to know, a line each
    const tell = ARGV[2] === 'venom' ? what => print(JSON.stringify(what)) : null;
    const edge = new Edge(app, ARGV[0].split('x').map(Number), pods, save, accent, ARGV[1] === 'light', tell, said(ARGV[3] ?? '')?.dress);
    // A renamed, trashed or restored file: the pods and the sorted list change together,
    // or the next look at the desktop would sort it as something new.
    edge.follow = change => {
        const before = extra.seen;
        const next = change(edge.pods, before);
        if (next.seen) extra.seen = next.seen;
        if (edge.commit(next.pods)) return true;
        if (before) extra.seen = before;
        return false;
    };
    const input = new Gio.DataInputStream({base_stream: new GioUnix.InputStream({fd: 0})});
    function listen() {
        input.read_line_async(0, null, (stream, res) => {
            const [line] = stream.read_line_finish_utf8(res);
            if (line === null) return app.quit();
            const {close, size, dress, pod} = said(line) ?? {};
            if (close) edge.dismiss();
            else if (size) edge.resize(...size);
            else if (pod) edge.fences?.hear(pod);
            else if (dress !== undefined) edge.wear(dress);
            listen();
        });
    }
    listen();

    // sorted pods follow the desktop: new things join the matching pod
    if (extra.seen) {
        let timer = 0;
        const resort = () => {
            // a rename or trash is under way: it settles its own references first
            if (edge.working) {
                timer = GLib.timeout_add(0, 300, resort);
                return GLib.SOURCE_REMOVE;
            }
            timer = 0;
            const sorted = sortDesktop(edge.pods, extra.seen, onDesktop(), desktop.get_uri());
            if (sorted.changed) {
                extra.seen = sorted.seen;
                edge.commit(sorted.pods);
                edge.draw();
            }
            return GLib.SOURCE_REMOVE;
        };
        try {
            edge.watch = desktop.monitor_directory(Gio.FileMonitorFlags.WATCH_MOVES, null);
            edge.watch.connect('changed', () => {
                if (timer) GLib.Source.remove(timer);
                timer = GLib.timeout_add(0, 300, resort);
            });
        } catch (e) {
            // the system has no more watchers to give: sorted now, and again at the next start
            console.warn('Desk Pods cannot follow the desktop. ' + e.message);
        }
        resort();
    }
    if (extra.review) {
        GLib.timeout_add(0, 900, () => {
            welcome(edge, () => {
                delete extra.review;
                edge.commit(edge.pods);
            });
            return GLib.SOURCE_REMOVE;
        });
    }
});
app.run([]);
