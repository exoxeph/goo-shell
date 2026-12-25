#!/bin/sh
# Usage: tools/install.sh [uuid ...] or tools/install.sh --enable-all
set -eu
here=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd -P)
dest="$HOME/.local/share/gnome-shell/extensions"
enable_all=false
if [ "${1-}" = --enable-all ]; then
    enable_all=true
    shift
    if [ "$#" -ne 0 ]; then
        echo "Use --enable-all alone to install all add-ons and enable them." >&2
        exit 2
    fi
fi
mkdir -p "$dest"
if [ "$#" -eq 0 ]; then
    for src in "$here"/extensions/*@*; do
        [ -d "$src" ] && set -- "$@" "${src##*/}"
    done
fi
for uuid in "$@"; do
    src="$here/extensions/$uuid"
    [ -f "$src/metadata.json" ] || { echo "no such add-on: $uuid" >&2; exit 1; }
    rm -rf "${dest:?}/$uuid"
    cp -a "$src" "$dest/$uuid"
    rm -rf "$dest/$uuid/tests"
    [ -d "$dest/$uuid/schemas" ] && glib-compile-schemas --strict "$dest/$uuid/schemas"
    echo "installed $uuid"
done
if "$enable_all"; then
    current=$(gsettings get org.gnome.shell enabled-extensions)
    # not the desk pods: they take the place of the desktop icons, so that is a choice in Goo Shell settings
    # Parse GVariant syntax, including typed empty arrays and escaped strings.
    updated=$(gjs -c '
        const {GLib} = imports.gi;
        const ids = GLib.Variant.parse(new GLib.VariantType("as"), ARGV.shift(), null, null).deepUnpack();
        const missing = ARGV.filter(id => id.endsWith("@local") && id !== "deskpods@local" && !ids.includes(id));
        if (missing.length)
            print(new GLib.Variant("as", ids.concat(missing)).print(true));
    ' "$current" "$@")
    if [ -n "$updated" ]; then
        gsettings set org.gnome.shell enabled-extensions "$updated"
    fi
fi

# What the goo needs that is not in this repo: say what is missing instead of failing quietly later
have_ext() { [ -d "$HOME/.local/share/gnome-shell/extensions/$1" ] || [ -d "/usr/share/gnome-shell/extensions/$1" ]; }
missing=0
need() { echo "  missing: $1"; echo "           $2"; missing=$((missing + 1)); }
echo
echo "Checking what the goo needs..."
. /etc/os-release 2>/dev/null || true
[ "${ID-}" = zorin ] || echo "  note: this is ${PRETTY_NAME:-not Zorin OS}. The bottom taskbar goo and its stats need Zorin's taskbar and stay off here."
case "$(gnome-shell --version 2>/dev/null)" in
    "GNOME Shell "4[6-9]* | "GNOME Shell "5[01]*) ;;
    *) need "GNOME Shell 46 to 51 (found: $(gnome-shell --version 2>/dev/null || echo none))" "GNOME will not load the add-ons on a version they have not been tested on" ;;
esac
have_ext isle@zickrian.github.io || need "Isle, the island everything pours out of" "https://github.com/zickrian/isle"
have_ext openbar@neuromorph || need "Open Bar (bar styling)" "https://github.com/neuromorph/openbar"
have_ext modernclock@gnome-port || need "Modern Clock (the desktop clock)" "https://github.com/Tony-Rain/modern-clock-gnome"
have_ext unlockDialogBackground@sun.wxg@gmail.com || need "Lock screen background" "https://github.com/sunwxg/gnome-shell-extension-unlockDialogBackground"
[ "${ID-}" != zorin ] || have_ext zorin-taskbar@zorinos.com || need "Zorin Taskbar (comes with Zorin OS)" "the taskbar goo pills draw on it"
{ [ -x "$HOME/.local/bin/isled" ] || command -v isled >/dev/null; } || need "isled, Isle's helper (music, timers)" "installed with Isle: https://github.com/zickrian/isle"
[ -x /usr/bin/node ] || need "Node.js at /usr/bin/node (only for the notes MCP server for Claude Code / Codex)" "sudo apt install nodejs"
{ [ -x "$HOME/.local/opt/vicinae/AppRun" ] || command -v vicinae >/dev/null; } || need "Vicinae (optional: the launcher the Super key opens)" "https://github.com/vicinaehq/vicinae"
if [ "$missing" -eq 0 ]; then echo "  everything is here"; else echo "  $missing missing: see config/THIRD-PARTY.md"; fi
echo
echo "On Wayland, log out and back in to load the changes."
echo "Then open Goo Shell settings with: gnome-extensions prefs goo-shell@local"
