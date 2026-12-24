#!/bin/bash
set -euo pipefail
cd "$(dirname "$(realpath "$0")")"
out=$(mktemp -d /tmp/pods-shots.XXXXXX)
echo "$out"
tmp=$(mktemp -d "$out/session.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
home=$tmp/home
ext=$home/data/gnome-shell/extensions
mkdir -p "$home/config/glib-2.0/settings" "$ext" "$tmp/run" "$home/Desktop" "$home/Downloads"
chmod 700 "$tmp/run"
cp -R ../extensions/deskpods@local pods@test "$ext/"
cp ../extensions/deskpods@local/folds.js "$ext/pods@test/"
printf "[org/gnome/shell]\nenabled-extensions=['deskpods@local','pods@test']\ndisable-user-extensions=false\n" \
    > "$home/config/glib-2.0/settings/keyfile"
printf '\n[org/gnome/desktop/interface]\nscaling-factor=uint32 %s\n' "${PODS_SCALE:-1}" >> "$home/config/glib-2.0/settings/keyfile"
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
touch "$log"
env -i HOME="$home" USER="$USER" PATH=/usr/bin:/bin TMPDIR="$tmp" XDG_RUNTIME_DIR="$tmp/run" \
    XDG_CONFIG_HOME="$home/config" XDG_DATA_HOME="$home/data" GSETTINGS_BACKEND=keyfile \
    SHOT_OUT="$out" GOO_PODS_DEBUG=1 PODS_FILM="${PODS_FILM:-}" PODS_FIRST="${PODS_FIRST:-}" dbus-run-session -- timeout -k 5 280 \
    gnome-shell --headless --wayland --no-x11 --mode=user --virtual-monitor "${PODS_SIZE:-1280x800}" \
    > "$out/shell.log" 2>&1 || echo 'FAIL shell exit or timeout' >> "$log"
if manifest > "$out/after" && cmp -s "$out/before" "$out/after"; then
    echo 'PASS files untouched' >> "$log"
else
    echo 'FAIL files changed' >> "$log"
fi
[ -n "${PODS_FIRST:-}" ] && { cat "$log"; ! grep -q '^FAIL' "$log"; exit; }
for check in desktop-type at-rest open drag-out outside-click collection-drop folded scrolled create-escape; do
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
