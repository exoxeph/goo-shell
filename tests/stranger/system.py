# The two system services a container lacks and GNOME Shell needs to start and to lock: just enough of each.
import os
from gi.repository import Gio, GLib
methods = {'GetSession': ('s', 'o'), 'GetSessionByPID': ('u', 'o'), 'GetUser': ('u', 'o'), 'ListSessions': ('', 'a(susso)'),
           'Inhibit': ('ssss', 'h'), **{'Can' + w: ('', 's') for w in ('Suspend', 'PowerOff', 'Reboot', 'Hibernate', 'RebootToBootLoaderMenu')}}
args = lambda sig, way: ''.join(f'<arg type="{t}" direction="{way}"/>' for t in ([sig] if sig.startswith('a') else sig))
login = '<node><interface name="org.freedesktop.login1.Manager">' + ''.join(
    f'<method name="{n}">{args(i, "in")}{args(o, "out")}</method>' for n, (i, o) in methods.items()) + \
    '<signal name="PrepareForSleep"><arg type="b"/></signal><property name="PreparingForSleep" type="b" access="read"/></interface></node>'
props = {'Id': ('s', 'c1'), 'Active': ('b', True), 'State': ('s', 'active'), 'Type': ('s', 'wayland'), 'Class': ('s', 'user'),
         'Remote': ('b', False), 'LockedHint': ('b', False), 'IdleHint': ('b', False), 'Name': ('s', 'stranger')}
session = '<node><interface name="org.freedesktop.login1.Session"><method name="SetLockedHint"><arg type="b" direction="in"/></method>' \
    '<method name="SetIdleHint"><arg type="b" direction="in"/></method><method name="Activate"/><signal name="Lock"/><signal name="Unlock"/>' + \
    ''.join(f'<property name="{n}" type="{t}" access="read"/>' for n, (t, _) in props.items()) + '</interface></node>'
gdm = '<node><interface name="org.gnome.DisplayManager.Manager"><property name="Version" type="s" access="read"/></interface></node>'
PATH = '/org/freedesktop/login1/session/c1'
held = []

def call(bus, sender, path, iface, name, params, invocation):
    if name.startswith('Can'):
        invocation.return_value(GLib.Variant('(s)', ('no',)))
    elif name == 'Inhibit':
        r, w = os.pipe()
        held.append(r)
        invocation.return_value_with_unix_fd_list(GLib.Variant('(h)', (0,)), Gio.UnixFDList.new_from_array([w]))
    elif name == 'ListSessions':
        invocation.return_value(GLib.Variant('(a(susso))', ([('c1', 4242, 'stranger', 'seat0', PATH)],)))
    elif name.startswith('Get'):
        invocation.return_value(GLib.Variant('(o)', (PATH,)))
    else:
        invocation.return_value(None)

def offer(bus, xml, path, method, get):
    bus.register_object(path, Gio.DBusNodeInfo.new_for_xml(xml).interfaces[0], method, get, None)

bus = Gio.bus_get_sync(Gio.BusType.SYSTEM)
offer(bus, gdm, '/org/gnome/DisplayManager/Manager', None, lambda *a: GLib.Variant('s', '46.0'))
offer(bus, login, '/org/freedesktop/login1', call, lambda *a: GLib.Variant('b', False))
for path in (PATH, '/org/freedesktop/login1/session/auto'):
    offer(bus, session, path, call, lambda b, s, p, i, name: GLib.Variant(*props[name]))
for name in ('org.gnome.DisplayManager', 'org.freedesktop.login1'):
    Gio.bus_own_name_on_connection(bus, name, 0, None, None)
GLib.MainLoop().run()
