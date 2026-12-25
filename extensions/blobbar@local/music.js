// Back, play/pause and forward inside a music app's window preview. Players are asked only when a preview opens.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';

const PREFIX = 'org.mpris.MediaPlayer2.';
const PATH = '/org/mpris/MediaPlayer2';
const PLAYER = 'org.mpris.MediaPlayer2.Player';

const plain = id => String(id ?? '').replace(/\.desktop$/, '').toLowerCase();

export class Music {
    constructor(menu, wanted) {
        this.menu = menu;
        this.wanted = wanted;
        this.bus = Gio.DBus.session;
        this.menu.connectObject('open-state-changed', () => this._sync(), this);
    }

    _call(name, iface, method, args = null) {
        return new Promise((done, fail) => this.bus.call(name, name === 'org.freedesktop.DBus' ? '/org/freedesktop/DBus' : PATH,
            iface, method, args, null, Gio.DBusCallFlags.NO_AUTO_START, 1500, this.cancel, (bus, res) => {
                try {
                    done(bus.call_finish(res).recursiveUnpack());
                } catch (e) {
                    fail(e);
                }
            }));
    }

    _sync() {
        const icon = this.menu.opened ? this.menu.currentAppIcon : null;
        if (icon && icon === this.icon)
            return;
        this._clear();
        this.icon = icon;
        if (!icon?.app || !this.wanted())
            return;
        this.cancel = new Gio.Cancellable();
        this._find(icon, this.cancel).catch(e => {
            if (!e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                console.log(`blobbar: music: ${e.message}`);
        });
    }

    async _find(icon, cancel) {
        const [names] = await this._call('org.freedesktop.DBus', 'org.freedesktop.DBus', 'ListNames');
        const id = plain(icon.app.id);
        const pids = new Set(icon.app.get_pids());
        let found = null;
        for (const name of names.filter(n => n.startsWith(PREFIX))) {
            // one player not answering must not hide another
            try {
                const [root] = await this._call(name, 'org.freedesktop.DBus.Properties', 'GetAll',
                    new GLib.Variant('(s)', ['org.mpris.MediaPlayer2']));
                let mine = plain(root.DesktopEntry) === id;
                if (!mine && !root.DesktopEntry) {
                    const [pid] = await this._call('org.freedesktop.DBus', 'org.freedesktop.DBus',
                        'GetConnectionUnixProcessID', new GLib.Variant('(s)', [name]));
                    mine = pids.has(pid);
                }
                if (!mine)
                    continue;
                const [state] = await this._call(name, 'org.freedesktop.DBus.Properties', 'GetAll',
                    new GLib.Variant('(s)', [PLAYER]));
                if (!found || (state.PlaybackStatus === 'Playing' && found.state.PlaybackStatus !== 'Playing'))
                    found = {name, state};
            } catch (e) {
                if (cancel.is_cancelled())
                    throw e;
            }
        }
        if (!found || cancel.is_cancelled() || this.menu.currentAppIcon !== icon || found.state.CanControl === false)
            return;
        this._show(found);
    }

    _show({name, state}) {
        const row = this.row = new St.BoxLayout({style_class: 'blobbar-music', reactive: true,
            x_expand: true, y_expand: true, x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.END});
        row.connect('destroy', () => (this.row = this.row === row ? null : this.row));
        const button = (icon_name, method, label) => {
            const it = new St.Button({style_class: 'blobbar-music-button', can_focus: true, accessible_name: label,
                child: new St.Icon({icon_name, icon_size: 16})});
            it.connect('clicked', () => this._call(name, PLAYER, method).catch(e => console.log(`blobbar: music: ${e.message}`)));
            row.add_child(it);
            return it;
        };
        const back = button('media-skip-backward-symbolic', 'Previous', 'Previous');
        const play = button('media-playback-start-symbolic', 'PlayPause', 'Play or pause');
        const next = button('media-skip-forward-symbolic', 'Next', 'Next');
        const paint = () => {
            play.child.icon_name = state.PlaybackStatus === 'Playing' ? 'media-playback-pause-symbolic' : 'media-playback-start-symbolic';
            back.visible = state.CanGoPrevious !== false;
            next.visible = state.CanGoNext !== false;
        };
        paint();
        this.watch = this.bus.signal_subscribe(name, 'org.freedesktop.DBus.Properties', 'PropertiesChanged', PATH, PLAYER,
            Gio.DBusSignalFlags.NONE, (_b, _s, _p, _i, _n, params) => {
                Object.assign(state, params.recursiveUnpack()[1]);
                if (this.row === row)
                    paint();
            });
        this.menu.menu.add_child(row);
    }

    _clear() {
        this.cancel?.cancel();
        this.cancel = null;
        if (this.watch)
            this.bus.signal_unsubscribe(this.watch);
        this.watch = 0;
        this.row?.destroy();
        this.row = null;
        this.icon = null;
    }

    destroy() {
        this._clear();
        try {
            this.menu.disconnectObject(this);
        } catch {
            // the taskbar already took it down
        }
    }
}
