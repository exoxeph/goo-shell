import os
import shlex
import shutil
import subprocess

from gi.repository import Gio, GLib, GObject, Nautilus


def paths_of(files):
    found = [f.get_location().get_path() for f in files]
    return [p for p in found if p]


def free_name(folder, stem, ext=""):
    target = os.path.join(folder, stem + ext)
    number = 2
    while os.path.lexists(target):
        target = os.path.join(folder, f"{stem} ({number}){ext}")
        number += 1
    return target


def split_name(path):
    name = os.path.basename(path)
    return (name, "") if os.path.isdir(path) else os.path.splitext(name)


def copy_text(text):
    # wl-copy stays running to serve the clipboard, so do not wait for it
    proc = subprocess.Popen(["wl-copy"], stdin=subprocess.PIPE)
    proc.stdin.write(text.encode())
    proc.stdin.close()


def notify(text):
    subprocess.Popen(["notify-send", "Files", text])


def open_code(paths):
    subprocess.Popen(["code", "--", *paths])


def open_admin(path):
    subprocess.Popen(["nautilus", "admin://" + path])


def open_terminal(folder):
    subprocess.Popen(["gnome-terminal", "--working-directory=" + folder])


def shortcut(paths):
    desktop = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DESKTOP)
    for path in paths:
        os.symlink(path, free_name(desktop, os.path.basename(path) + " - Shortcut"))


def copy_into(paths, folder):
    for path in paths:
        target = free_name(folder, *split_name(path))
        if os.path.isdir(path):
            shutil.copytree(path, target, symlinks=True)
        else:
            shutil.copy2(path, target)
    notify(f"Copied {len(paths)} item(s) to {folder}")


def duplicate(paths):
    for path in paths:
        stem, ext = split_name(path)
        target = free_name(os.path.dirname(path), stem + " - Copy", ext)
        if os.path.isdir(path):
            shutil.copytree(path, target, symlinks=True)
        else:
            shutil.copy2(path, target)


def send_bluetooth(paths):
    subprocess.Popen(["bluetooth-sendto", *paths])


def set_wallpaper(path):
    settings = Gio.Settings(schema_id="org.gnome.desktop.background")
    uri = Gio.File.new_for_path(path).get_uri()
    settings.set_string("picture-uri", uri)
    settings.set_string("picture-uri-dark", uri)


def make_executable(paths):
    for path in paths:
        os.chmod(path, os.stat(path).st_mode | 0o111)


def run_in_terminal(path):
    command = shlex.quote(path) + '; read -rp "Press Enter to close"'
    subprocess.Popen(["gnome-terminal", "--working-directory=" + os.path.dirname(path),
                      "--", "bash", "-c", command])


def copy_checksum(path):
    out = subprocess.run(["sha256sum", "--", path], capture_output=True, text=True, check=True)
    copy_text(out.stdout.split()[0])
    notify("SHA-256 copied")


def pin_to_taskbar(path):
    settings = Gio.Settings(schema_id="org.gnome.shell")
    apps = settings.get_strv("favorite-apps")
    name = os.path.basename(path)
    if name not in apps:
        settings.set_strv("favorite-apps", apps + [name])


class WinMenu(GObject.GObject, Nautilus.MenuProvider):
    def _item(self, name, label, action, *args):
        item = Nautilus.MenuItem(name="WinMenu::" + name, label=label)
        item.connect("activate", lambda _item: action(*args))
        return item

    def _submenu(self, name, label, children):
        item = Nautilus.MenuItem(name="WinMenu::" + name, label=label)
        menu = Nautilus.Menu()
        for child in children:
            menu.append_item(child)
        item.set_submenu(menu)
        return item

    def get_file_items(self, files):
        paths = paths_of(files)
        if not paths:
            return []
        one = paths[0] if len(paths) == 1 else None
        items = [
            self._item("copy_path", "Copy as path", copy_text, "\n".join(paths)),
            self._item("copy_name", "Copy name", copy_text,
                       "\n".join(os.path.basename(p) for p in paths)),
            self._item("code", "Open with VS Code", open_code, paths),
            self._item("duplicate", "Make a copy here", duplicate, paths),
        ]
        send = [self._item("send_desktop", "Desktop (create shortcut)", shortcut, paths)]
        for key, label, kind in (("docs", "Documents", GLib.UserDirectory.DIRECTORY_DOCUMENTS),
                                 ("down", "Downloads", GLib.UserDirectory.DIRECTORY_DOWNLOAD)):
            send.append(self._item("send_" + key, label, copy_into, paths,
                                   GLib.get_user_special_dir(kind)))
        if shutil.which("bluetooth-sendto") and not any(os.path.isdir(p) for p in paths):
            send.append(self._item("send_bt", "Bluetooth device", send_bluetooth, paths))
        items.append(self._submenu("send", "Send to", send))

        if one and os.path.isdir(one):
            items.append(self._item("terminal", "Open terminal here", open_terminal, one))
            items.append(self._item("admin", "Open as administrator", open_admin, one))
        elif one:
            if files[0].get_mime_type().startswith("image/"):
                items.append(self._item("wallpaper", "Set as desktop background", set_wallpaper, one))
            if os.access(one, os.X_OK):
                items.append(self._item("run", "Run in terminal", run_in_terminal, one))
            else:
                items.append(self._item("exec", "Make executable", make_executable, paths))
            if one.endswith(".desktop"):
                items.append(self._item("pin", "Pin to taskbar", pin_to_taskbar, one))
            items.append(self._item("sha", "Copy SHA-256", copy_checksum, one))
        return items

    def get_background_items(self, folder):
        paths = paths_of([folder])
        if not paths:
            return []
        return [
            self._item("bg_copy_path", "Copy folder path", copy_text, paths[0]),
            self._item("bg_code", "Open folder in VS Code", open_code, paths),
            self._item("bg_admin", "Open as administrator", open_admin, paths[0]),
        ]
