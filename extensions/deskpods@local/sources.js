import Gio from 'gi://Gio';
import GioUnix from 'gi://GioUnix';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';
import Gdk from 'gi://Gdk?version=4.0';
import GdkPixbuf from 'gi://GdkPixbuf';
import {handler, isApp, isFile} from './store.js';

for (const name of ['enumerate_children_async', 'query_info_async', 'read_async'])
    Gio._promisify(Gio.File.prototype, name);
Gio._promisify(Gio.FileEnumerator.prototype, 'next_files_async');
Gio._promisify(GdkPixbuf.Pixbuf, 'new_from_stream_at_scale_async', 'new_from_stream_finish');

const limit = 500;
const attrs = 'standard::name,standard::display-name,standard::content-type,standard::type,' +
    'standard::icon,standard::size,standard::is-hidden,time::modified,thumbnail::path,thumbnail::is-valid,access::can-execute';
const file = uri => Gio.File.new_for_uri(uri);
const infoFor = (uri, cancel) => file(uri).query_info_async(attrs, 0, GLib.PRIORITY_LOW, cancel);

function describe(uri, info) {
    const directory = info.get_file_type() === Gio.FileType.DIRECTORY;
    return {uri, name: info.get_display_name(), icon: info.get_icon(),
        type: directory ? 'inode/directory' : info.get_content_type() || '',
        size: directory ? null : info.get_size(),
        modified: info.get_attribute_uint64('time::modified'),
        thumbnail: info.get_attribute_boolean('thumbnail::is-valid') &&
            info.get_attribute_byte_string('thumbnail::path'),
        exists: true, missing: info.get_file_type() === Gio.FileType.SYMBOLIC_LINK};
}

export async function thumbnail(path, cancel) {
    const stream = await Gio.File.new_for_path(path).read_async(GLib.PRIORITY_LOW, cancel);
    try {
        const pixbuf = await GdkPixbuf.Pixbuf.new_from_stream_at_scale_async(stream, 104, 104, true, cancel);
        return Gdk.Texture.new_for_pixbuf(pixbuf);
    } finally {
        stream.close(null);
    }
}

function matches(item, filter) {
    if (filter === 'All') return true;
    if (filter === 'Documents')
        return /^(text\/|application\/(pdf|.*document|.*office|.*sheet|.*presentation))/.test(item.type);
    return item.type.startsWith(({Images: 'image', Audio: 'audio', Video: 'video'})[filter] + '/');
}

async function folder(pod, cancel) {
    const dir = file(pod.uri);
    const list = await dir.enumerate_children_async(attrs, 0, GLib.PRIORITY_LOW, cancel);
    const items = [];
    const sort = (a, b) => (pod.sort === 'newest' && b.modified - a.modified) ||
        a.name.localeCompare(b.name);
    let count = 0;
    try {
        for (;;) {
            const batch = await list.next_files_async(128, GLib.PRIORITY_LOW, cancel);
            if (!batch.length) break;
            for (const info of batch) {
                if (info.get_is_hidden()) continue;
                const item = describe(dir.get_child(info.get_name()).get_uri(), info);
                if (matches(item, pod.filter)) {
                    items.push(item);
                    count++;
                }
            }
            // Keep the best 500 across the entire directory, regardless of enumeration order.
            if (items.length > limit) items.sort(sort).length = limit;
        }
    } finally {
        list.close(null);
    }
    return {count, items: items.sort(sort)};
}

async function reference(uri, cancel) {
    if (isApp(uri)) {
        const app = GioUnix.DesktopAppInfo.new(uri.slice(4));
        const path = app?.get_filename();
        return {uri, name: app?.get_display_name() ?? uri.slice(4), icon: app?.get_icon(),
            dragUri: path && Gio.File.new_for_path(path).get_uri(), missing: !app};
    }
    try {
        const item = describe(uri, await infoFor(uri, cancel));
        const app = launcher(uri);
        if (app) Object.assign(item, {launcher: true, name: app.get_display_name(), icon: app.get_icon() ?? item.icon});
        return item;
    } catch {
        return {uri, name: file(uri).get_basename() || uri, missing: true};
    }
}

// a .desktop file on this computer
function launcher(uri) {
    const path = /^file:.*\.desktop$/i.test(uri) && file(uri).get_path();
    return path ? GioUnix.DesktopAppInfo.new_from_filename(path) : null;
}

async function references(uris, cancel) {
    const items = [];
    for (let i = 0; i < Math.min(uris.length, limit) && !cancel.is_cancelled(); i += 12) {
        const chunk = uris.slice(i, Math.min(i + 12, limit));
        items.push(...await Promise.all(chunk.map(uri => reference(uri, cancel))));
    }
    return {count: uris.length, items};
}

export class Source {
    constructor(pod, changed) {
        this.pod = pod;
        this.changed = changed;
        this.items = [];
        const refresh = () => {
            if (this.timer) GLib.Source.remove(this.timer);
            this.timer = GLib.timeout_add(0, 150, () => {
                this.timer = 0;
                this.load();
                return GLib.SOURCE_REMOVE;
            });
        };
        if (pod.kind === 'folder') {
            try {
                this.monitor = file(pod.uri).monitor_directory(0, null);
                this.monitor.connect('changed', refresh);
            } catch { /* still try to enumerate */ }
        } else if (pod.kind === 'recent') {
            this.manager = Gtk.RecentManager.get_default();
            this.signal = this.manager.connect('changed', refresh);
        }
        this.load();
    }

    async load() {
        this.cancel?.cancel();
        const cancel = this.cancel = new Gio.Cancellable();
        const p = this.pod;
        let data;
        try {
            if (p.kind === 'folder') {
                data = await folder(p, cancel);
            } else {
                const uris = this.manager ? this.manager.get_items().filter(r => !r.get_private_hint())
                    .sort((a, b) => b.get_modified().compare(a.get_modified()))
                    .map(r => r.get_uri()).filter(isFile) : p.items;
                data = await references(uris, cancel);
            }
        } catch (e) {
            data = {count: '—', items: [], error: e.message};
        }
        if (!cancel.is_cancelled()) {
            this.error = null;
            Object.assign(this, data);
            this.changed();
        }
    }

    dispose() {
        this.cancel?.cancel();
        this.monitor?.cancel();
        if (this.manager) this.manager.disconnect(this.signal);
        if (this.timer) GLib.Source.remove(this.timer);
    }
}

export async function open(uri) {
    const context = Gdk.Display.get_default().get_app_launch_context();
    if (isApp(uri)) {
        const app = GioUnix.DesktopAppInfo.new(uri.slice(4));
        if (!app) throw Error('Application unavailable');
        return app.launch([], context);
    }
    // Recheck at activation. Never build an application from a file, spawn it
    // or let a URI launcher decide whether it is executable.
    if (!isFile(uri)) throw Error('Unsupported location');
    const info = await infoFor(uri, null);
    // The same rule desktop icons use: a launcher runs only if you have allowed it.
    const start = launcher(uri);
    if (start) {
        const own = await file(uri).query_info_async('metadata::trusted,access::can-execute', 0, GLib.PRIORITY_DEFAULT, null);
        if (own.get_attribute_string('metadata::trusted') === 'true' && own.get_attribute_boolean('access::can-execute'))
            return start.launch([], context);
        throw Error('Not allowed to launch yet. In Files: Properties, then make it executable and trusted.');
    }
    const type = handler(uri, describe(uri, info).type, info.get_attribute_boolean('access::can-execute'));
    const app = type && Gio.AppInfo.get_default_for_type(type, !file(uri).is_native());
    if (!app) throw Error('No application for this file type');
    return app.launch([file(uri)], context);
}
