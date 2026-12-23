#!/bin/bash
# Films one showcase scene on the headless test shell (tests/shell-shot.sh), with demo data only.
# usage: tools/showcase/capture.sh <scene> <demo folder> <runs folder>
#   scenes: lock barstyles island menus switcher dialogs windows overview taskbar widgets code dashboard looks
# Frames land in <runs folder>/<scene>/ (about 3 MB each); tools/showcase/edit.py turns them into GIFs.
# Another job may use the headless shell too: everything runs under a lock, one scene at a time.
set -euo pipefail
scene=$1 demo=$(realpath "$2") runs=$(realpath -m "$3")
repo=$(cd "$(dirname "$0")/../.." && pwd)
lock=${HEADLESS_LOCK:-${TMPDIR:-/tmp}/goo-headless.lock}
out=$runs/$scene
rm -rf "$out"; mkdir -p "$out"
# the shell starts with a clean environment: leave the demo folder where showcase.js looks for it
echo "$demo" > "$out/showcase-demo"
# a staged copy of the add-ons; the Code widget's test fixtures name a real account: rename it for filming
stage=$(mktemp -d); trap 'rm -rf "$stage"' EXIT
cp -a "$repo"/extensions/*@local "$stage/"
sed -i 's/muddyblack/goo-demo/g; s/Muddyblack/Goo Demo/g' "$stage/codepulse@local/fixtures.js"
# no saved weather city: nothing real on the lock screen or in Isle Home (both weather keys)
keys="org/gnome/Weather:locations=@av [];org/gnome/shell/weather:locations=@av []"
# the wallpaper picker shows only Zorin's own wallpapers (credited photos that ship with Zorin), starting from one of
# them, with no colours or bar styles saved for any
if [ "$scene" = looks ]; then
    uri="'file:///usr/share/backgrounds/Night-Desert-by-Daniel-Olah.jpg'"
    keys="$keys;org/gnome/desktop/background:picture-uri=$uri;org/gnome/desktop/background:picture-uri-dark=$uri"
    keys="$keys;org/gnome/shell/extensions/deskwidgets:wallpaper-dirs=['/usr/share/backgrounds']"
    keys="$keys;org/gnome/shell/extensions/deskwidgets:wallpaper-looks='{\"default\": {\"bar\": \"grouped\"}}'"
fi
STAGE=$stage SHOT_SCENARIO=showcase-$scene SHOT_TIMEOUT=${SHOT_TIMEOUT:-700} \
    KEYFILE_SET="$keys" \
    flock "$lock" "$repo/tests/shell-shot.sh" "$out" | grep -v '^start\|^end\|^display\|^shot ' || true
if pgrep -f "gnome-shell --headless" >/dev/null; then echo "WARNING: a headless shell is still running"; fi
echo "$scene: $(ls "$out"/*.png 2>/dev/null | wc -l) frames"
