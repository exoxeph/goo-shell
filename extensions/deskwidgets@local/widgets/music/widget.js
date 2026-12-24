// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
import St from 'gi://St';
import {starter, row, text, action} from '../../host/starter.js';
import {Signals} from '../../signals.js';

const prefix = 'org.mpris.MediaPlayer2.';
const iface = prefix + 'Player';
const path = '/org/mpris/MediaPlayer2';

export function create(context) {
    return starter(context, ({actor, body, clear, empty, preview, small, large, end, guard}) => {
        const players = new Map();
        const cancel = new Gio.Cancellable();
        function render() {
            const list = [...players.values()].filter(p => p.proxy?.g_name_owner);
            const state = p => p.proxy.get_cached_property('PlaybackStatus')?.unpack();
            const current = list.find(p => state(p) === 'Playing') ?? list.find(p => state(p) === 'Paused');
            actor._dwDormant = !current && !preview;
            if (!current) {
                actor.visible = preview;
                return empty('No music playing');
            }
            actor.show();
            clear();
            const {proxy} = current;
            const metadata = proxy.get_cached_property('Metadata')?.recursiveUnpack() ?? {};
            const uri = metadata['mpris:artUrl'];
            const main = row(body);
            const art = new St.Icon({icon_size: small ? 44 : large ? 144 : 96,
                style_class: 'dw-cover', icon_name: 'audio-x-generic-symbolic'});
            if (typeof uri === 'string' && uri.startsWith('file://'))
                art.gicon = Gio.FileIcon.new(Gio.File.new_for_uri(uri));
            main.add_child(art);
            const info = row(main, true);
            text(info, metadata['xesam:title'] || 'Unknown track', 'dw-strong');
            if (!small)
                text(info, metadata['xesam:artist']?.join(', ') || 'Unknown artist');
            if (large)
                text(info, metadata['xesam:album'] || 'Unknown album');
            const controls = row(small ? body : info);
            for (const [method, icon] of [['PlayPause', state(current) === 'Playing' ? 'pause' : 'start'], ['Next', 'skip-forward']]) {
                const button = action(controls, method, () => {
                    if (!preview)
                        proxy.call(method, null, Gio.DBusCallFlags.NONE, 3000, cancel, null);
                }, 'media-playback-' + icon + '-symbolic');
                if (method === 'Next')
                    button.child.icon_name = 'media-skip-forward-symbolic';
                button.reactive = !preview;
            }
        }
        function track(name, present) {
            if (!name.startsWith(prefix))
                return;
            players.get(name)?.signals.clear();
            players.delete(name);
            if (!present)
                return render();
            const record = {signals: new Signals()};
            players.set(name, record);
            Gio.DBusProxy.new(Gio.DBus.session, Gio.DBusProxyFlags.DO_NOT_AUTO_START, null,
                name, path, iface, cancel, guard((_, result) => {
                    if (players.get(name) !== record)
                        return;
                    try {
                        record.proxy = Gio.DBusProxy.new_finish(result);
                        record.signals.on(record.proxy, 'g-properties-changed', guard(render));
                        render();
                    } catch { players.delete(name); }
                }));
        }
        render();
        const bus = Gio.DBus.session;
        const id = bus.signal_subscribe('org.freedesktop.DBus', 'org.freedesktop.DBus', 'NameOwnerChanged',
            '/org/freedesktop/DBus', null, Gio.DBusSignalFlags.NONE, guard((_, sender, object, group, signal, args) => {
                const [name, , owner] = args.deepUnpack();
                track(name, !!owner);
            }));
        end(() => {
            bus.signal_unsubscribe(id);
            cancel.cancel();
            for (const player of players.values())
                player.signals.clear();
        });
        bus.call('org.freedesktop.DBus', '/org/freedesktop/DBus', 'org.freedesktop.DBus', 'ListNames',
            null, null, Gio.DBusCallFlags.NONE, 3000, cancel, guard((source, result) => {
                for (const name of source.call_finish(result).deepUnpack()[0])
                    track(name, true);
            }));
    });
}
