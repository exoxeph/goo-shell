// Read-only readers for pending updates. Nothing here installs, refreshes package lists or asks for a password:
//  - system:  PackageKit GetUpdates over D-Bus (a query with no polkit action; hints interactive=false),
//             falling back to `apt list --upgradable` (reads apt's cache, no lock, no root);
//             plus `dpkg-query -W` to learn each package's source package (for "· N packages" grouping).
//  - snap:    `snap refresh --list` (asks snapd what would refresh; changes nothing).
//  - flatpak: `flatpak remote-ls --updates` (lists, user + system installations; changes nothing installed).
import GObject from 'gi://GObject';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {parseAptList, parseDpkgSources, parseFlatpakList, parsePkPackage, parseSnapList} from './summary.js';

Gio._promisify(Gio.Subprocess.prototype, 'communicate_utf8_async');
Gio._promisify(Gio.DBusConnection.prototype, 'call');

const PK_NAME = 'org.freedesktop.PackageKit';
const PK_TX = 'org.freedesktop.PackageKit.Transaction';

class Cancelled extends Error {}

// Runs argv with LC_ALL=C, killing it after `seconds` or when `cancellable` fires.
async function run(argv, cancellable, seconds) {
    if (!GLib.find_program_in_path(argv[0]))
        return {missing: true, status: 127, out: '', err: ''};
    const launcher = new Gio.SubprocessLauncher({
        // as in wifi/pinger.js
        flags: Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE | Gio.SubprocessFlags.INHERIT_FDS,
    });
    launcher.setenv('LC_ALL', 'C', true);
    launcher.setenv('LANG', 'C', true);
    const proc = launcher.spawnv(argv);
    let timedOut = false;
    const timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, seconds, () => {
        timedOut = true;
        proc.force_exit();
        return GLib.SOURCE_REMOVE;
    });
    const cancelId = cancellable.connect(() => proc.force_exit());
    try {
        const [out, err] = await proc.communicate_utf8_async(null, null);
        await new Promise(done => proc.wait_async(null, () => done()));
        if (cancellable.is_cancelled())
            throw new Cancelled();
        if (timedOut)
            throw new Error(`${argv[0]} timed out`);
        return {status: proc.get_if_exited() ? proc.get_exit_status() : -1, out: out ?? '', err: err ?? ''};
    } finally {
        if (!timedOut)
            GLib.Source.remove(timer);
        GObject.signal_handler_disconnect(cancellable, cancelId);
    }
}

// PackageKit: CreateTransaction → SetHints → GetUpdates, collecting Package signals until Finished.
async function packageKit(cancellable, seconds = 90) {
    const bus = Gio.DBus.system;
    const [path] = (await bus.call(PK_NAME, '/org/freedesktop/PackageKit', PK_NAME, 'CreateTransaction',
        null, new GLib.VariantType('(o)'), Gio.DBusCallFlags.NONE, 10000, cancellable)).deepUnpack();
    const items = [];
    let sub = 0, timer = 0, cancelId = 0;
    try {
        const finished = new Promise((done, fail) => {
            let error = null;
            sub = bus.signal_subscribe(PK_NAME, PK_TX, null, path, null, Gio.DBusSignalFlags.NONE,
                (_c, _s, _p, _i, signal, params) => {
                    if (signal === 'Package') {
                        const [info, id, summary] = params.deepUnpack();
                        const item = parsePkPackage(info, id, summary);
                        if (item)
                            items.push(item);
                    } else if (signal === 'ErrorCode') {
                        error = `PackageKit error: ${params.deepUnpack()[1]}`;
                    } else if (signal === 'Finished' || signal === 'Destroy') {
                        const [exit] = signal === 'Finished' ? params.deepUnpack() : [0];
                        // PK_EXIT_ENUM_SUCCESS = 1
                        if (error || (signal === 'Finished' && exit !== 1))
                            fail(new Error(error ?? `PackageKit exit ${exit}`));
                        else
                            done();
                    }
                });
            timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, seconds, () => {
                timer = 0;
                fail(new Error('PackageKit timed out'));
                return GLib.SOURCE_REMOVE;
            });
            cancelId = cancellable.connect(() => fail(new Cancelled()));
        });
        finished.catch(() => {}); // awaited below; this only stops an early rejection being reported as unhandled
        await bus.call(PK_NAME, path, PK_TX, 'SetHints',
            new GLib.Variant('(as)', [['interactive=false', 'background=true', 'locale=C']]),
            null, Gio.DBusCallFlags.NONE, 10000, cancellable);
        // filter 0 = PK_FILTER_ENUM_UNKNOWN bitfield → no filtering; GetUpdates only reads the existing cache.
        await bus.call(PK_NAME, path, PK_TX, 'GetUpdates', new GLib.Variant('(t)', [0]),
            null, Gio.DBusCallFlags.NONE, 10000, cancellable);
        await finished;
        return items;
    } finally {
        if (sub)
            bus.signal_unsubscribe(sub);
        if (timer)
            GLib.Source.remove(timer);
        if (cancelId)
            GObject.signal_handler_disconnect(cancellable, cancelId);
    }
}

export async function aptList(cancellable) {
    const r = await run(['apt', 'list', '--upgradable'], cancellable, 60);
    if (r.missing || r.status !== 0)
        throw new Error(`apt list failed (${r.status})`);
    return parseAptList(r.out);
}

// Adds each package's source package name (read-only dpkg database query). Best effort.
async function addSources(items, cancellable) {
    const names = [...new Set(items.map(i => i.name))];
    if (!names.length)
        return items;
    try {
        const r = await run(['dpkg-query', '-W', '-f=${binary:Package}\t${source:Package}\n', ...names],
            cancellable, 20);
        const map = parseDpkgSources(r.out);
        return items.map(i => ({...i, source: map.get(i.name) ?? i.name}));
    } catch (e) {
        if (e instanceof Cancelled)
            throw e;
        return items;
    }
}

async function system(cancellable, log) {
    let items, via;
    try {
        items = await packageKit(cancellable);
        via = 'packagekit';
    } catch (e) {
        if (e instanceof Cancelled || cancellable.is_cancelled())
            throw new Cancelled();
        log?.(`PackageKit unavailable (${e.message}); using apt list`);
        items = await aptList(cancellable);
        via = 'apt';
    }
    return {items: await addSources(items, cancellable), via};
}

async function snap(cancellable) {
    const r = await run(['snap', 'refresh', '--list'], cancellable, 60);
    if (r.missing)
        return [];
    if (r.status !== 0)
        throw new Error((r.err || r.out).trim().split('\n')[0] || `snap exit ${r.status}`);
    return parseSnapList(r.out);
}

async function flatpak(cancellable) {
    const r = await run(['flatpak', 'remote-ls', '--updates', '--columns=application,name'], cancellable, 60);
    if (r.missing)
        return [];
    if (r.status !== 0)
        throw new Error((r.err || r.out).trim().split('\n')[0] || `flatpak exit ${r.status}`);
    return parseFlatpakList(r.out);
}

// One check at a time. `check()` resolves to a result, or null if it was cancelled.
export class Checker {
    _cancellable = null;

    constructor(log = null) {
        this._log = log;
    }

    get busy() {
        return !!this._cancellable;
    }

    async check() {
        if (this._cancellable)
            return null;
        const cancellable = this._cancellable = new Gio.Cancellable();
        const result = {system: null, snap: null, flatpak: null, errors: {}, checkedAt: 0, via: null};
        try {
            // Sequential on purpose: one process at a time keeps it light.
            for (const [kind, reader] of [['system', system], ['snap', snap], ['flatpak', flatpak]]) {
                try {
                    const value = await reader(cancellable, this._log);
                    if (kind === 'system') {
                        result.system = value.items;
                        result.via = value.via;
                    } else {
                        result[kind] = value;
                    }
                } catch (e) {
                    if (e instanceof Cancelled || cancellable.is_cancelled())
                        return null;
                    result.errors[kind] = e.message;
                    this._log?.(`${kind}: ${e.message}`);
                }
            }
            result.checkedAt = Date.now();
            return result;
        } finally {
            if (this._cancellable === cancellable)
                this._cancellable = null;
        }
    }

    cancel() {
        this._cancellable?.cancel();
        this._cancellable = null;
    }
}

// Small JSON cache so the card shows the last result immediately at login.
const CACHE_DIR = GLib.build_filenamev([GLib.get_user_cache_dir(), 'deskwidgets']);
const CACHE = GLib.build_filenamev([CACHE_DIR, 'updates.json']);

Gio._promisify(Gio.File.prototype, 'load_contents_async');
Gio._promisify(Gio.File.prototype, 'replace_contents_bytes_async', 'replace_contents_finish');

export async function loadCache() {
    try {
        const [bytes] = await Gio.File.new_for_path(CACHE).load_contents_async(null);
        const value = JSON.parse(new TextDecoder().decode(bytes));
        return value && Number.isFinite(value.checkedAt) ? value : null;
    } catch {
        return null;
    }
}

export async function saveCache(result) {
    try {
        GLib.mkdir_with_parents(CACHE_DIR, 0o700);
        const bytes = new TextEncoder().encode(JSON.stringify(result));
        await Gio.File.new_for_path(CACHE).replace_contents_bytes_async(new GLib.Bytes(bytes), null, false,
            Gio.FileCreateFlags.REPLACE_DESTINATION, null);
    } catch (e) {
        console.warn(`updatescard: cache not saved: ${e.message}`);
    }
}
