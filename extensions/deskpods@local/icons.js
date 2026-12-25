// Desktop icons or desk pods: one goes on and is running before the other goes off, so an
// interrupted or failed switch leaves both, never neither. Everything is asked of GNOME's own
// extension switches; no extension's files are touched.
// Used by the pods and by Goo Shell's settings. Pure apart from connect(), so node can test it.

export const PODS = 'deskpods@local';
export const ICONS = ['zorin-desktop-icons@zorinos.com', 'gtk4-ding@smedius.gitlab.com', 'ding@rastersoft.com'];
const ACTIVE = 1, ERROR = 3, OUT_OF_DATE = 4, UNINSTALLED = 99;

/** all: GNOME's list of extensions by id. off: its switched-off list, latest last. */
export function look(all, off = []) {
    const known = ICONS.filter(id => all[id] && ![OUT_OF_DATE, UNINSTALLED].includes(all[id].state));
    const running = known.filter(id => all[id].state === ACTIVE);
    const last = off.findLast(id => known.includes(id));
    const pods = all[PODS];
    return {
        // the ones you had: running, else the last switched off, else the first installed
        icons: running[0] ?? last ?? known[0] ?? null,
        name: id => all[id]?.name ?? id,
        on: known.filter(id => all[id].state === ACTIVE || all[id].enabled),
        iconsOn: running.length > 0,
        podsInstalled: !!pods && pods.state !== UNINSTALLED,
        podsOn: pods?.state === ACTIVE,
        wasOn: id => !!all[id]?.enabled,
    };
}

/** want: 'icons' or 'pods'. gnome: {list(), off(), set(id, on), pause(ms)}. */
export async function switchTo(want, gnome, tries = 50) {
    const now = look(await gnome.list(), gnome.off());
    const target = want === 'pods' ? now.podsInstalled && PODS : now.icons;
    if (!target)
        throw Error(want === 'pods' ? 'Desk Pods is not installed' : 'No desktop icons extension is installed');
    const others = want === 'pods' ? now.on : [PODS];
    if (!await gnome.set(target, true))
        throw Error(`GNOME would not switch on ${now.name(target)}`);
    let state;
    for (let i = 0; i < tries; i++) {
        state = (await gnome.list())[target]?.state;
        if (state === ACTIVE || state === ERROR) break;
        await gnome.pause(200);
    }
    if (state !== ACTIVE) {
        // as it was: the other side has not been touched
        if (!now.wasOn(target)) await gnome.set(target, false);
        throw Error(`${now.name(target)} did not start, so nothing was changed`);
    }
    // last: switched off from inside the pods, this ends the program that is asking
    for (const id of others) await gnome.set(id, false);
}

/** GNOME's extension switches over D-Bus. */
export function connect(Gio, GLib) {
    const call = (method, args) => new Promise((resolve, reject) => {
        Gio.DBus.session.call('org.gnome.Shell.Extensions', '/org/gnome/Shell/Extensions',
            'org.gnome.Shell.Extensions', method, args, null, Gio.DBusCallFlags.NONE, 10000, null, (bus, result) => {
                try {
                    resolve(bus.call_finish(result).recursiveUnpack()[0]);
                } catch (e) { reject(e); }
            });
    });
    return {
        list: () => call('ListExtensions', null),
        off: () => new Gio.Settings({schema_id: 'org.gnome.shell'}).get_strv('disabled-extensions'),
        set: (id, on) => call(on ? 'EnableExtension' : 'DisableExtension', new GLib.Variant('(s)', [id])),
        pause: ms => new Promise(done => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            done();
            return GLib.SOURCE_REMOVE;
        })),
    };
}
