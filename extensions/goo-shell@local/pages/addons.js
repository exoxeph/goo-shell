// Add-ons over D-Bus: what they are doing, and switching them.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const NAME = 'org.gnome.Shell.Extensions', PATH = '/org/gnome/Shell/Extensions';

/** Asks GNOME Shell something about an add-on. */
export const call = (method, uuid, cancel = null) => new Promise((resolve, reject) => {
    const args = method === 'OpenExtensionPrefs'
        ? new GLib.Variant('(ssa{sv})', [uuid, '', {}]) : new GLib.Variant('(s)', [uuid]);
    Gio.DBus.session.call(NAME, PATH, NAME, method, args, null, Gio.DBusCallFlags.NONE, -1, cancel, (bus, result) => {
        try {
            resolve(bus.call_finish(result).recursiveUnpack()[0]);
        } catch (error) {
            reject(error);
        }
    });
});

/** `work(uuid)` whenever an add-on is switched on or off, until the returned function is called. */
export function onAddonChange(work) {
    const id = Gio.DBus.session.signal_subscribe(NAME, NAME, 'ExtensionStateChanged', PATH, null, Gio.DBusSignalFlags.NONE,
        (_bus, _sender, _path, _iface, _name, params) => work(params.get_child_value(0).unpack()));
    return () => Gio.DBus.session.signal_unsubscribe(id);
}

const pause = ms => new Promise(done => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
    done();
    return GLib.SOURCE_REMOVE;
}));

/** Switches one and waits until it has really happened: the call returns first, and settings written in between could
 * be overwritten by the copy still running. */
export async function setAddon(uuid, on) {
    if (!await call(on ? 'EnableExtension' : 'DisableExtension', uuid))
        throw Error(`Could not switch ${uuid.split('@')[0]}`);
    // 1 is running; 2 off, 3 failed, 6 not started yet
    for (let i = 0; i < 50; i++) {
        const {state} = await call('GetExtensionInfo', uuid);
        if (on ? state === 1 : state !== 1 && state !== 7 && state !== 8)
            return pause(200);
        if (on && state === 3)
            break;
        await pause(100);
    }
    throw Error(`${uuid.split('@')[0]} did not ${on ? 'start' : 'stop'}`);
}
