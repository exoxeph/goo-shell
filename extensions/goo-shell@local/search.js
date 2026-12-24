#!/usr/bin/env -S gjs -m
// One list of your notes, board cards and GitHub projects, shown in Vicinae. Everything is read from
// this computer; nothing is sent anywhere and no index is built.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {entries} from './searchlist.js';

const [root, ...folders] = ARGV;
const found = entries(root, folders);
const vicinae = Gio.Subprocess.new(['vicinae', 'dmenu', '--placeholder', 'Notes, cards, projects',
    '--section-title', 'Goo Shell ({count})', '--format', 'index', '--no-quick-look', '--no-metadata'],
    Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_PIPE);
const [, out] = vicinae.communicate_utf8(found.map(e => e.line).join('\n') + '\n', null);
const chosen = /^\d+\s*$/.test(out ?? '') ? found[Number(out)] : null;
if (chosen?.url) {
    Gio.AppInfo.launch_default_for_uri(chosen.url, null);
} else if (chosen) {
    Gio.DBus.session.call_sync('org.gnome.Shell', '/org/gnome/Shell/Extensions/GooShell',
        'org.gnome.Shell.Extensions.GooShell', 'Open',
        new GLib.Variant('(sss)', [chosen.kind, chosen.name, chosen.item]), null, Gio.DBusCallFlags.NONE, 5000, null);
}
