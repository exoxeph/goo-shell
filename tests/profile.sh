#!/bin/bash
# Saving, loading and undoing a setup, in a throwaway home with its own settings.
set -euo pipefail
HERE=$(dirname "$(realpath "$0")")
T=$(mktemp -d "${TMPDIR:-/tmp}/profile.XXXXXX"); trap 'rm -rf -- "${T:?}"' EXIT
mkdir -p "$T/data/gnome-shell/extensions" "$T/config"
cp -a "$HERE/../extensions/"{goo-shell,deskwidgets,codepulse,goocat}@local "$T/data/gnome-shell/extensions/"
for d in "$T/data/gnome-shell/extensions"/*; do glib-compile-schemas "$d/schemas"; done
out=$(env -i HOME="$T" PATH=/usr/bin:/bin XDG_DATA_HOME="$T/data" XDG_CONFIG_HOME="$T/config" \
    GSETTINGS_BACKEND=keyfile gjs -m "$HERE/profile.gjs" 2>&1) || true
echo "$out"
grep -qx 'PASS profile' <<<"$out"
