// The one door in from outside (the launcher's commands): fixed command ids, and opening a note, card or
// project that already exists. Nothing here writes to GitHub or runs text it was given.
import Gio from 'gi://Gio';

const IFACE = `<node><interface name="org.gnome.Shell.Extensions.GooShell">
  <method name="Run"><arg type="s" direction="in"/><arg type="b" direction="out"/></method>
  <method name="Open"><arg type="s" direction="in"/><arg type="s" direction="in"/><arg type="s" direction="in"/>
    <arg type="b" direction="out"/></method>
</interface></node>`;

export class Bus {
    constructor(run, open) {
        const answer = work => {
            try {
                return !!work();
            } catch (e) {
                console.warn(`goo-shell: ${e.message}`);
                return false;
            }
        };
        this._object = Gio.DBusExportedObject.wrapJSObject(IFACE, {
            Run: id => answer(() => run(id)),
            Open: (kind, name, item) => answer(() => open(kind, name, item)),
        });
        this._object.export(Gio.DBus.session, '/org/gnome/Shell/Extensions/GooShell');
    }

    destroy() {
        this._object.unexport();
    }
}
