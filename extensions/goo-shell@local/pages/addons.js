// Switching an add-on over D-Bus, and waiting until it has really happened: the call returns first, and
// settings written in between could be overwritten by the copy still running.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const call = (method, uuid) => new Promise((resolve, reject) => {
    Gio.DBus.session.call('org.gnome.Shell.Extensions', '/org/gnome/Shell/Extensions', 'org.gnome.Shell.Extensions',
        method, new GLib.Variant('(s)', [uuid]), null, Gio.DBusCallFlags.NONE, 10000, null, (bus, result) => {
            try {
                resolve(bus.call_finish(result).recursiveUnpack()[0]);
            } catch (error) {
                reject(error);
            }
        });
});
const pause = ms => new Promise(done => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
    done();
    return GLib.SOURCE_REMOVE;
}));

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
