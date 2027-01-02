#!/bin/bash
set -euo pipefail
cd "$(dirname "$(realpath "$0")")"
out=$(mktemp -d /tmp/pods-shots.XXXXXX)
echo "$out"
tmp=$(mktemp -d "$out/session.XXXXXX")
trap 'chmod -R u+w "$tmp" 2>/dev/null; rm -rf "$tmp" 2>/dev/null || { sleep 2; rm -rf "$tmp"; }' EXIT
home=$tmp/home
ext=$home/data/gnome-shell/extensions
mkdir -p "$home/config/glib-2.0/settings" "$ext" "$tmp/run" "$home/Desktop" "$home/Downloads"
chmod 700 "$tmp/run"
cp -R ../extensions/deskpods@local pods@test "$ext/"
cp ../extensions/deskpods@local/{folds,slim-shape}.js "$ext/pods@test/"
if [ -n "${PODS_LOOK:-}${PODS_WEAR:-}" ]; then # stealth, smoke or terminal; ",right": at the other edge
    cp -R pods-look "$ext/deskwidgets@local"
    cp ../extensions/deskwidgets@local/looks/tokens.js "$ext/deskwidgets@local/"
fi
printf "[org/gnome/shell]\nenabled-extensions=['deskpods@local','deskwidgets@local','pods@test']\ndisable-user-extensions=false\n" \
    > "$home/config/glib-2.0/settings/keyfile"
# the test pointer starts at 0,0, in the hot corner
printf '\n[org/gnome/desktop/interface]\nenable-hot-corners=false\nscaling-factor=uint32 %s\n' "${PODS_SCALE:-1}" >> "$home/config/glib-2.0/settings/keyfile"
if [ -n "${PODS_TONE:-}" ]; then # light or dark, read from Goo Shell's settings: there, but not switched on
    cp -R ../extensions/goo-shell@local "$ext/"
    glib-compile-schemas "$ext/goo-shell@local/schemas"
    printf "\n[org/gnome/shell/extensions/goo-shell]\ntone='%s'\n" "$PODS_TONE" >> "$home/config/glib-2.0/settings/keyfile"
fi
printf 'XDG_DESKTOP_DIR="$HOME/Desktop"\nXDG_DOWNLOAD_DIR="$HOME/Downloads"\n' > "$home/config/user-dirs.dirs"
printf 'first reference\n' > "$home/Downloads/notes.txt"
printf 'second reference\n' > "$home/Downloads/other file.txt"
for name in agenda.txt report.pdf budget.ods archive.zip slides.odp photo.jpg poster.svg plans.md; do
    printf 'throwaway fixture %s\n' "$name" > "$home/Desktop/$name"
done
if [ -z "${PODS_FIRST:-}" ]; then
    mkdir -p "$home/config/goo-shell"
    printf '{"version":1,"pods":[{"id":"desktop","kind":"folder","name":"Desktop","uri":"file://%s/Desktop","sort":"newest","filter":"All"},{"id":"downloads","kind":"folder","name":"Downloads","uri":"file://%s/Downloads","sort":"newest","filter":"All"},{"id":"recent","kind":"recent","name":"Recent"}]}\n' "$home" "$home" \
        > "$home/config/goo-shell/pods.json"
else
    mkdir "$home/Desktop/Holiday"
    printf '[Desktop Entry]\nType=Application\nName=Fixture App\nExec=true\nIcon=applications-games\n' > "$home/Desktop/fixture.desktop"
fi
if [ -n "${PODS_EDIT:-}" ]; then # rename and trash, on fixtures made here
    mkdir "$home/Desktop/Holiday" "$home/Locked"
    printf 'inside\n' > "$home/Desktop/Holiday/inside.txt"
    printf 'taken\n' > "$home/Desktop/taken.txt"
    printf 'stuck\n' > "$home/Locked/stuck.txt"
    printf '[Desktop Entry]\nType=Application\nName=Fixture App\nExec=true\nIcon=applications-games\n' > "$home/Desktop/fixture.desktop"
    chmod 555 "$home/Locked"
    python3 -I - "$home" "$home/config/goo-shell/pods.json" <<'PY'
import json, os, sys
home = 'file://' + sys.argv[1]
desk = home + '/Desktop/'
kit = [desk + 'agenda.txt', home + '/Downloads/notes.txt', desk + 'Holiday/inside.txt', desk + 'Holiday',
       desk + 'fixture.desktop', 'app:org.gnome.Calculator.desktop', home + '/Locked/stuck.txt']
json.dump({'version': 1, 'pods': [
    {'id': 'kit', 'kind': 'collection', 'name': 'Kit', 'items': kit},
    {'id': 'desktop-documents', 'kind': 'collection', 'name': '', 'takes': 'documents',
     'items': [desk + 'plans.md', desk + 'report.pdf']},
    {'id': 'downloads', 'kind': 'folder', 'name': 'Downloads', 'uri': home + '/Downloads', 'sort': 'name', 'filter': 'All'},
    {'id': 'recent', 'kind': 'recent', 'name': 'Recent'}],
    'seen': [desk + n for n in os.listdir(sys.argv[1] + '/Desktop')]}, open(sys.argv[2], 'w'))
PY
fi
long='A very long holiday photograph file name from the summer.png'
[ -n "${PODS_FILM:-}" ] && printf 'x\n' > "$home/Desktop/$long" &&
    sed -i 's/"name":"Downloads"/"name":"Client invoices and receipts"/' "$home/config/goo-shell/pods.json"
manifest() {
    (cd "$home" && find Desktop Downloads ! -name late.png -printf '%y %p\n' | LC_ALL=C sort &&
        find Desktop Downloads -type f ! -name late.png -print0 | LC_ALL=C sort -z | xargs -0 -r sha256sum)
}
manifest > "$out/before"
# The Documents portal cannot mount its file-sharing filesystem in this
# throwaway session. Shadow it so GTK negotiates the actual URI-list offer.
mkdir -p "$home/data/dbus-1/services"
printf '[D-BUS Service]\nName=org.freedesktop.portal.Documents\nExec=/bin/false\n' \
    > "$home/data/dbus-1/services/org.freedesktop.portal.Documents.service"
log=$out/log.txt
# Settings from a file, except where Zorin's icons get switched on: their program writes the whole
# file back from memory and undoes the switch. dconf, as on a real desktop, keeps each setting apart.
backend=keyfile load=
if [ -n "${PODS_EDIT:-}" ]; then
    backend=dconf load='dconf load / < "$XDG_CONFIG_HOME/glib-2.0/settings/keyfile";'
fi
touch "$log"
env -i HOME="$home" USER="$USER" PATH=/usr/bin:/bin TMPDIR="$tmp" XDG_RUNTIME_DIR="$tmp/run" \
    XDG_CONFIG_HOME="$home/config" XDG_DATA_HOME="$home/data" GSETTINGS_BACKEND="$backend" \
    SHOT_OUT="$out" GOO_PODS_DEBUG=1 PODS_FILM="${PODS_FILM:-}" PODS_FIRST="${PODS_FIRST:-}" PODS_EDIT="${PODS_EDIT:-}" PODS_LOOK="${PODS_LOOK:-}" PODS_TONE="${PODS_TONE:-}" PODS_WEAR="${PODS_WEAR:-}" dbus-run-session -- bash -c "$load"' exec timeout -k 5 280 "$@"' pods \
    gnome-shell --headless --wayland --no-x11 --mode=user --virtual-monitor "${PODS_SIZE:-1280x800}" \
    > "$out/shell.log" 2>&1 || echo 'FAIL shell exit or timeout' >> "$log"
if [ -n "${PODS_EDIT:-}" ]; then
    # exactly these changes and no others, and the trashed bytes are in the throwaway Trash
    was() { grep -hF "  $1" "$out/before" | cut -c1-64; }
    manifest > "$out/after"
    sed -e 's#Desktop/agenda\.txt#Desktop/minutes.png#; s#Desktop/Holiday#Desktop/Voyage#; s#Downloads/notes\.txt#Downloads/words.txt#' \
        -e '/Desktop\/plans\.md$/d' "$out/before" | LC_ALL=C sort > "$out/expected"
    LC_ALL=C sort "$out/after" | cmp - "$out/expected" && echo 'PASS only the asked changes on disk' >> "$log" ||
        { echo 'FAIL files on disk'; diff "$out/expected" <(LC_ALL=C sort "$out/after"); } >> "$log"
    trash=$home/data/Trash
    if [ "$(ls "$trash/files")" = plans.md ] && [ "$(sha256sum < "$trash/files/plans.md" | cut -c1-64)" = "$(was Desktop/plans.md)" ] &&
        grep -q "^Path=.*/Desktop/plans.md$" "$trash/info/plans.md.trashinfo" && [ "$(cat "$home/Locked/stuck.txt")" = stuck ]; then
        echo 'PASS trashed file is whole, in the throwaway Trash' >> "$log"
    else
        echo 'FAIL throwaway Trash' >> "$log"; ls -lR "$trash" >> "$log" 2>&1 || true
    fi
    grep -q '^PASS edit done$' "$log" || echo 'FAIL edit did not finish' >> "$log"
    cat "$log"; ! grep -q '^FAIL' "$log"; exit
fi
if manifest > "$out/after" && cmp -s "$out/before" "$out/after"; then
    echo 'PASS files untouched' >> "$log"
else
    echo 'FAIL files changed' >> "$log"
fi
[ -n "${PODS_FIRST:-}${PODS_WEAR:-}" ] && { cat "$log"; ! grep -q '^FAIL' "$log"; exit; }
for check in desktop-type at-rest open drag-out outside-click click-after-drag collection-drop folded scrolled create-escape; do
    grep -Eq "^(PASS|FAIL) $check$" "$log" || echo "FAIL $check (no result)" >> "$log"
done
for shot in closed hover mid-opening open folded scrolled create-menu; do
    if test -s "$out/$shot.png"; then
        echo "PASS $shot.png" >> "$log"
    else
        echo "FAIL missing $shot.png" >> "$log"
    fi
done
cat "$log"
! grep -q '^FAIL' "$log"
