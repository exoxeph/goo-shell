# Puts the desktop in a layout a stranger could have chosen, the way the distro's own settings do it.
import ast, json, sys
from pathlib import Path
from gi.repository import Gio, GLib
distro, layout, style = sys.argv[1:]
shell = Gio.Settings.new('org.gnome.shell')
on, off = list(shell.get_strv('enabled-extensions')), list(shell.get_strv('disabled-extensions'))

def preset(prefix):
    file = next(Path('/usr/lib/python3/dist-packages/zorin_appearance/Layouts').glob(prefix + '-*shell.py'))
    found = {}
    for n in ast.walk(ast.parse(file.read_text())):
        if not isinstance(n, ast.Assign):
            continue
        key = ast.unparse(n.targets[0])
        if key in ('self.enabled_extensions', 'self.disabled_extensions'):
            found[key] = ast.literal_eval(n.value)
        if key == 'self.settings':
            found[key] = [(ast.literal_eval(a), ast.literal_eval(b), GLib.Variant(*map(ast.literal_eval, c.args)))
                          for a, b, c in (row.elts for row in n.value.elts)]
    return [found['self.' + k] for k in ('enabled_extensions', 'disabled_extensions', 'settings')]

if distro == 'zorin' and layout != 'default':
    enable, disable, settings = preset({'full': '20', 'touch': '30', 'gnome': '40'}.get(layout, '10'))
    on = [u for u in on if u not in disable] + enable
    off = [u for u in off if u not in enable] + disable
    for schema, key, value in settings:
        if schema.startswith('org.gnome.shell.extensions.zorin-') or key == 'zorin-display-overview-on-startup':
            assert Gio.Settings.new(schema).set_value(key, value)
    panel = Gio.Settings.new('org.gnome.shell.extensions.zorin-taskbar')
    if layout in ('top', 'dock', 'full'):
        for key, value in [('panel-positions', 'TOP' if layout == 'top' else 'BOTTOM'), ('panel-lengths', -1 if layout == 'dock' else 100)]:
            assert panel.set_string(key, json.dumps({'MetaVendor-0x00': value}))
        assert panel.set_int('panel-margin', 8 if layout == 'dock' else 0)
if distro == 'ubuntu' and layout in ('bottom', 'floating', 'hide'):
    dock = Gio.Settings.new('org.gnome.shell.extensions.dash-to-dock')
    dock.set_string('dock-position', 'LEFT' if layout == 'hide' else 'BOTTOM')
    dock.set_boolean('extend-height', layout == 'bottom')
    dock.set_boolean('dock-fixed', layout != 'hide')
if style != 'native':
    Gio.Settings.new('org.gnome.desktop.interface').set_string('color-scheme', 'prefer-' + style)
shell.set_strv('disabled-extensions', list(dict.fromkeys(off)))
shell.set_strv('enabled-extensions', list(dict.fromkeys(on + ['stranger@test'])))
Gio.Settings.sync()
