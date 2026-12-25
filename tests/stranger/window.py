import gi
gi.require_version('Gtk', '4.0')
from gi.repository import Gtk
app = Gtk.Application()
def start(a):
    w = Gtk.ApplicationWindow(application=a, title='Maximised window', default_width=700, default_height=500)
    w.set_child(Gtk.Label(label='An ordinary window'))
    w.present()
app.connect('activate', start)
app.run()
