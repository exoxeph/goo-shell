import Gio from 'gi://Gio';

// Shell 46 exposes the connector → index lookup only in this direction.
export function connectors(cancel, ready) {
    Gio.DBus.session.call('org.gnome.Mutter.DisplayConfig', '/org/gnome/Mutter/DisplayConfig',
        'org.gnome.Mutter.DisplayConfig', 'GetCurrentState', null, null, Gio.DBusCallFlags.NONE,
        3000, cancel, (bus, result) => {
            try {
                const [, monitors] = bus.call_finish(result).deepUnpack();
                const manager = global.backend.get_monitor_manager();
                const names = [];
                for (const [[name]] of monitors) {
                    const index = manager.get_monitor_for_connector(name);
                    if (index >= 0)
                        names[index] = name;
                }
                if (!cancel.is_cancelled())
                    ready(names);
            } catch (e) {
                if (!cancel.is_cancelled())
                    console.debug('Dashboard display names', e.message);
            }
        });
}
