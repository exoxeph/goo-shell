// SPDX-License-Identifier: GPL-3.0-or-later
// Cover downloads, title fallback and player choice follow Isle's media daemon
// (https://github.com/zickrian/isle, Copyright (C) 2026 zickrian, GPL-3.0-or-later).
import Gio from 'gi://Gio';
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';
import {starter, row, text, action} from '../../host/starter.js';
import {ink} from '../../dashboard/tone.js';
import {Signals} from '../../signals.js';
import {Spectrum, levels} from './spectrum.js';

const prefix = 'org.mpris.MediaPlayer2.';
const iface = prefix + 'Player';
const path = '/org/mpris/MediaPlayer2';
const MAX_BYTES = 8 * 1024 * 1024;
const KEPT = 50;

// A player that sends its cover as a web link (Spotify does) gets it saved here first.
const cacheDir = () => GLib.build_filenamev([GLib.get_user_cache_dir(), 'goo-shell', 'art']);
const cached = url => Gio.File.new_for_path(GLib.build_filenamev(
    [cacheDir(), GLib.compute_checksum_for_string(GLib.ChecksumType.SHA1, url, -1)]));

function prune() {
    const dir = Gio.File.new_for_path(cacheDir());
    const list = dir.enumerate_children('standard::name,time::modified', 0, null);
    const files = [];
    for (let info; (info = list.next_file(null));)
        files.push([info.get_attribute_uint64('time::modified'), info.get_name()]);
    for (const [, name] of files.sort((a, b) => b[0] - a[0]).slice(KEPT))
        dir.get_child(name).delete(null);
}

/** The file name, for something with no title tag (a video in a file player). */
function fileTitle(url) {
    if (!url?.startsWith('file://'))
        return '';
    const name = Gio.File.new_for_uri(url).get_basename() ?? '';
    return name.replace(/\.[^.]+$/, '');
}

export function create(context) {
    let playing = false;
    const card = starter(context, ctx => {
        const {body, header, clear, empty, preview, small, large, end, guard, after, kit, face} = ctx;
        const players = new Map();
        const cancel = new Gio.Cancellable();
        const session = new Soup.Session({timeout: 10});
        const asked = new Set();
        let order = 0;
        // across the whole card; the large one has height to spare
        const count = small ? 24 : 56;
        const tall = small ? 22 : large ? face ? 74 : 124 : 30;
        let bars = [], song = {};
        // the newest levels; each bar glides there, so twenty readings a second look continuous
        const sound = new Spectrum(line => {
            const heard = line === null ? Array(count).fill(0) : levels(line, count);
            if (!heard)
                return;
            bars.forEach((bar, i) => bar.ease({scale_y: Math.max(0.1, heard[i] ?? 0), duration: 70,
                mode: Clutter.AnimationMode.LINEAR}));
        });
        end(() => sound.stop());
        function visualiser(parent) {
            const strip = row(parent, false, 'dw-bars');
            strip.x_expand = true;
            strip.x_align = Clutter.ActorAlign.CENTER;
            const color = kit?.night.colors.accent ?? header.style?.match(/color: *([^;]+)/)?.[1] ?? ink('#ffffff');
            bars = Array.from({length: count}, () => {
                const bar = new St.Widget({style_class: 'dw-bar-level', y_expand: false,
                    y_align: Clutter.ActorAlign.END, height: tall * St.ThemeContext.get_for_stage(global.stage).scale_factor});
                bar.style = 'background-color: ' + color + ';';
                bar.set_pivot_point(0.5, 1);
                bar.scale_y = 0.1;
                strip.add_child(bar);
                return bar;
            });
        }
        function download(url) {
            const message = !asked.has(url) && Soup.Message.new('GET', url);
            if (!message)
                return;
            asked.add(url);
            session.send_and_read_async(message, GLib.PRIORITY_LOW, cancel, guard((_, result) => {
                try {
                    const bytes = session.send_and_read_finish(result);
                    if (message.status_code !== 200 || !bytes.get_size() || bytes.get_size() > MAX_BYTES)
                        return;
                    GLib.mkdir_with_parents(cacheDir(), 0o700);
                    cached(url).replace_contents(bytes.get_data(), null, false, Gio.FileCreateFlags.PRIVATE, null);
                    prune();
                    render();
                } catch {
                    // No network: the note icon stays.
                }
            }));
        }
        function coverFile(url) {
            if (url?.startsWith('file://'))
                return Gio.File.new_for_uri(url);
            if (!/^https?:\/\//.test(url ?? ''))
                return null;
            const file = cached(url);
            if (file.query_exists(null))
                return file;
            download(url);
            return null;
        }
        function render() {
            const list = [...players.values()].filter(p => p.proxy?.g_name_owner);
            const state = p => p.proxy.get_cached_property('PlaybackStatus')?.unpack();
            // The one that started playing last; when nothing plays, the one that played last.
            for (const p of list) {
                if (state(p) === 'Playing' && !p.playing)
                    p.played = ++order;
                p.playing = state(p) === 'Playing';
            }
            list.sort((a, b) => (b.played ?? 0) - (a.played ?? 0));
            const current = list.find(p => p.playing) ?? list.find(p => state(p) === 'Paused');
            playing = !!current?.playing;
            // listen only while something plays
            if (!current?.playing || preview)
                sound.stop();
            if (!current) {
                [bars, song] = [[], {}];
                return empty('No music playing');
            }
            clear();
            const {proxy} = current;
            const metadata = proxy.get_cached_property('Metadata')?.recursiveUnpack() ?? {};
            const title = metadata['xesam:title']?.trim() || fileTitle(metadata['xesam:url']) || 'Unknown track';
            const artist = metadata['xesam:artist']?.join(', ');
            const cover = coverFile(metadata['mpris:artUrl']);
            const can = name => proxy.get_cached_property(name)?.unpack();
            const call = (method, args = null) => preview || proxy.call(method, args, Gio.DBusCallFlags.NONE, 3000, cancel, null);
            const buttons = [
                ['Previous', 'media-skip-backward-symbolic', can('CanGoPrevious') === true],
                ['PlayPause', 'media-playback-' + (current.playing ? 'pause' : 'start') + '-symbolic', true],
                ['Next', 'media-skip-forward-symbolic', can('CanGoNext') !== false],
            ].filter(b => b[2]).map(([method, icon]) => [method, icon, () => call(method)]);
            if (face)
                return look({proxy, metadata, title, artist, cover, buttons, call, can});
            const main = row(body);
            const art = new St.Icon({icon_size: small ? 44 : large ? 144 : 96,
                style_class: 'dw-cover', icon_name: 'audio-x-generic-symbolic'});
            if (cover)
                art.gicon = Gio.FileIcon.new(cover);
            main.add_child(art);
            const info = row(main, true);
            text(info, title, 'dw-strong');
            if (!small && artist)
                text(info, artist);
            if (large && metadata['xesam:album'])
                text(info, metadata['xesam:album']);
            const controls = row(small ? body : info);
            for (const [method, icon, run] of buttons)
                action(controls, method, run, icon).reactive = !preview;
            // a row of its own: next to three buttons it runs off a small card
            visualiser(body);
            if (current.playing && !preview)
                sound.start();
        }
        // a face shows where the song is: asked once, then counted on, for as long as it plays
        function look({proxy, metadata, title, artist, cover, buttons, call, can}) {
            const mine = song = {}, length = (metadata['mpris:length'] ?? 0) / 1e6, id = metadata['mpris:trackid'];
            const now = () => GLib.get_monotonic_time() / 1e6;
            let from = null, bound = 0;
            const at = () => Math.min(length, from + (playing ? now() - bound : 0));
            const show = face(ctx, {title, artist, album: metadata['xesam:album'], cover, buttons, length, playing,
                seek: can('CanSeek') && id ? share => call('SetPosition', new GLib.Variant('(ox)', [id, Math.round(share * length * 1e6)])) : null,
                visualiser: large ? visualiser : null});
            if (large && playing && !preview)
                sound.start();
            if (!length)
                return;
            const tick = () => {
                if (mine !== song || from === null)
                    return;
                show(at());
                if (playing)
                    after(1000 - at() % 1 * 1000, tick);
            };
            const heard = us => {
                const first = from === null;
                [from, bound] = [us / 1e6, now()];
                if (first)
                    tick();
                else
                    show(at());
            };
            song.heard = heard;
            Gio.DBus.session.call(proxy.g_name, path, 'org.freedesktop.DBus.Properties', 'Get', new GLib.Variant('(ss)', [iface, 'Position']),
                null, Gio.DBusCallFlags.NONE, 3000, cancel, guard((bus, result) => {
                    try {
                        const [value] = bus.call_finish(result).recursiveUnpack();
                        if (mine === song && typeof value === 'number')
                            heard(value);
                    } catch { /* it does not say */ }
                }));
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
                        record.signals.on(record.proxy, 'g-signal', guard((_, sender, signal, args) =>
                            signal === 'Seeked' && record.playing && song.heard?.(args.deepUnpack()[0])));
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
            session.abort();
            for (const player of players.values())
                player.signals.clear();
        });
        bus.call('org.freedesktop.DBus', '/org/freedesktop/DBus', 'org.freedesktop.DBus', 'ListNames',
            null, null, Gio.DBusCallFlags.NONE, 3000, cancel, guard((source, result) => {
                for (const name of source.call_finish(result).deepUnpack()[0])
                    track(name, true);
            }));
    });
    return {...card, feel: () => playing ? 'playing' : null};
}
