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
        echo "Use --enable-all alone to install all add-ons and enable every local one." >&2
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
    rsync -a --delete --exclude tests "$src/" "$dest/$uuid/"
    [ -d "$dest/$uuid/schemas" ] && glib-compile-schemas --strict "$dest/$uuid/schemas"
    echo "installed $uuid"
done
if "$enable_all"; then
    current=$(gsettings get org.gnome.shell enabled-extensions)
    # Parse GVariant syntax, including typed empty arrays and escaped strings.
    updated=$(gjs -c '
        const {GLib} = imports.gi;
        const ids = GLib.Variant.parse(new GLib.VariantType("as"), ARGV.shift(), null, null).deepUnpack();
        const missing = ARGV.filter(id => id.endsWith("@local") && !ids.includes(id));
        if (missing.length)
            print(new GLib.Variant("as", ids.concat(missing)).print(true));
    ' "$current" "$@")
    if [ -n "$updated" ]; then
        gsettings set org.gnome.shell enabled-extensions "$updated"
    fi
fi
echo "On Wayland, log out and back in to load the changes."
echo "Then open Goo Shell settings with: gnome-extensions prefs goo-shell@local"
