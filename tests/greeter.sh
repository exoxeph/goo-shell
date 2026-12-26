#!/bin/bash
# The login screen add-on in a hidden login screen. usage: tests/greeter.sh <results folder> [add-on folder]
set -eu
here=$(dirname "$(realpath "$0")"); out=$(realpath -m "$1"); addon=$(realpath "${2:-$here/../greeter/lockrice-greeter@local}")
mkdir -p "$out"; rm -f "$out"/*.png "$out"/log.txt
T=$(mktemp -d "${TMPDIR:-/tmp}/greeter.XXXXXX"); trap 'rm -rf "$T"' EXIT
mkdir -p "$T/data/gnome-shell/extensions" "$T/config/glib-2.0/settings" "$T/run"; chmod 700 "$T/run"
cp -r "$addon" "$T/data/gnome-shell/extensions/lockrice-greeter@local"
cp -r "$here/greeter@test" "$T/data/gnome-shell/extensions/"
printf "[org/gnome/shell]\nenabled-extensions=['lockrice-greeter@local','greeter@test']\ndisable-user-extensions=false\n" > "$T/config/glib-2.0/settings/keyfile"
# GDM_GREETER_TEST: GNOME's own switch for a login screen with no login behind it
env -i HOME="$T" USER="$USER" PATH=/usr/bin:/bin LANG="${LANG:-C.UTF-8}" XDG_RUNTIME_DIR="$T/run" XDG_CONFIG_HOME="$T/config" XDG_DATA_HOME="$T/data" \
    XDG_DATA_DIRS=/usr/local/share:/usr/share GSETTINGS_BACKEND=keyfile GDM_GREETER_TEST=1 SHOT_OUT="$out" \
    dbus-run-session -- timeout -k 5 50 gnome-shell --headless --wayland --no-x11 --mode=gdm --virtual-monitor 1920x1200 > "$out/shell.log" 2>&1 || true
cat "$out/log.txt" 2>/dev/null || { echo "no checks ran; see $out/shell.log"; exit 1; }
grep -E -A3 'JS ERROR|lockrice-greeter: .*(rror|not)' "$out/shell.log" | head -20 || true
grep -qx end "$out/log.txt" && ! grep -q '^FAIL' "$out/log.txt"
