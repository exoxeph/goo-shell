#!/bin/bash
# Runs a throwaway headless GNOME Shell with this user's add-ons, skins and settings plus the test driver.
# SHADERS=<folder> keeps what the graphics driver prepared for the next run, as a real desktop does.
# SECOND=<width>x<height> puts a second screen to the right of the first.
# SCALE=1 or 1.5: the same desktop, just as large, on a screen of 100% or 150% instead of the laptop's 200%.
# usage: shell-shot.sh <output folder>      (needs: gnome-shell, dbus-run-session)
set -euo pipefail
OUT=$(realpath -m "$1"); mkdir -p "$OUT"; rm -f "$OUT"/*.png "$OUT"/log.txt "$OUT"/shell.log
HERE=$(dirname "$(realpath "$0")")
T=$(mktemp -d "${TMPDIR:-/tmp}/shellshot.XXXXXX"); trap 'rm -rf "$T"' EXIT
H="$T/home"; mkdir -p "$H/.local/share/gnome-shell/extensions" "$H/.config/glib-2.0/settings" "$T/run" "$H/Pictures" "$H/Desktop"
chmod 700 "$T/run"
if [ "${SHOT_SCENARIO:-}" = github ]; then
  cp -a "$HERE/shot@test" "${STAGE:-$HERE/../extensions}/"{codepulse,deskwidgets}@local "$H/.local/share/gnome-shell/extensions/"
  # GOO_GITHUB=<json with token, login, repo>: the real GitHub, writing to that throwaway repo only (github-live.js)
  [ -z "${GOO_GITHUB:-}" ] || install -m 600 "$GOO_GITHUB" "$H/github.json"
elif [[ "${SHOT_SCENARIO:-}" =~ ^(tools|clicks)$ ]]; then
  cp -a "$HERE/shot@test" "${STAGE:-$HERE/../extensions}/"{goo-shell,deskwidgets,islehome,codepulse}@local \
    ~/.local/share/gnome-shell/extensions/isle@zickrian.github.io "$H/.local/share/gnome-shell/extensions/"
  mkdir -p "$H/.local/share/vicinae" "$H/.local/share/dbus-1/services"
  # Isle's own helper, started by this throwaway bus and keeping its data in the throwaway home
  printf '[D-BUS Service]\nName=io.github.zickrian.isle.Daemon\nExec=%s/.local/bin/isled\n' "$HOME" \
    > "$H/.local/share/dbus-1/services/io.github.zickrian.isle.Daemon.service"
else
cp -a ~/.local/share/gnome-shell/extensions/. "$H/.local/share/gnome-shell/extensions/"
cp -a "$HERE/shot@test" "$H/.local/share/gnome-shell/extensions/"
# STAGE=<folder>: test the add-ons in that folder instead of the live ones
if [ -n "${STAGE:-}" ]; then
  for d in "$STAGE"/*@*/; do rm -rf "$H/.local/share/gnome-shell/extensions/$(basename "$d")"; cp -a "$d" "$H/.local/share/gnome-shell/extensions/"; done
fi
[ -d ~/.local/share/skins ] && cp -a ~/.local/share/skins "$H/.local/share/"
[ -d ~/.local/share/fonts ] && cp -a ~/.local/share/fonts "$H/.local/share/"
[ -d ~/.config/rice ] && cp -a ~/.config/rice "$H/.config/"
cp -a ~/Pictures/lockscreen-cat.png "$H/Pictures/" 2>/dev/null || true
cp -a ~/.config/background "$H/.config/" 2>/dev/null || true
cp -a ~/.config/barstyle "$H/.config/" 2>/dev/null || true
[ -z "${BARSTYLE:-}" ] || echo "$BARSTYLE" > "$H/.config/barstyle"      # spread, grouped, capsule or bezel
fi
# the laptop runs at 200%: the same for the virtual monitor (its id comes from Mutter's GetCurrentState)
width=3840 height=2400
case "${SHOT_SCENARIO:-}" in
    widget-views|widget-film) width=2400 height=1500 ;;
esac
if [ -n "${SCALE:-}" ]; then
    read -r width height < <(awk -v s="$SCALE" -v w=$width -v h=$height 'BEGIN { print w / 2 * s, h / 2 * s }')
    [[ $SCALE != *.* ]] || KEYFILE_SET="org/gnome/mutter:experimental-features=['scale-monitor-framebuffer'];${KEYFILE_SET:-}"
fi
second=
[ -z "${SECOND:-}" ] || second="<logicalmonitor><x>$width</x><y>0</y><scale>${SCALE:-2}</scale><monitor><monitorspec><connector>Meta-1</connector><vendor>MetaVendor</vendor>
<product>MetaVirtualMonitor</product><serial>0x01</serial></monitorspec><mode><width>${SECOND%x*}</width><height>${SECOND#*x}</height><rate>60.000</rate></mode></monitor></logicalmonitor>"
cat > "$H/.config/monitors.xml" <<XML
<monitors version="2"><configuration><logicalmonitor><x>0</x><y>0</y><scale>${SCALE:-2}</scale><primary>yes</primary>
<monitor><monitorspec><connector>Meta-0</connector><vendor>MetaVendor</vendor><product>MetaVirtualMonitor</product><serial>0x00</serial></monitorspec>
<mode><width>$width</width><height>$height</height><rate>60.000</rate></mode></monitor></logicalmonitor>$second</configuration></monitors>
XML
# the real settings, as a keyfile, plus the driver switched on
if [ "${SHOT_SCENARIO:-}" = github ]; then
  printf "[org/gnome/shell]\nenabled-extensions=['deskwidgets@local','codepulse@local']\n[org/gnome/shell/extensions/deskwidgets]\ncoach-seen=true\nwidget-state=''\nwifi-enabled=false\nupdates-enabled=false\n" > "$H/.config/glib-2.0/settings/keyfile"
elif [[ "${SHOT_SCENARIO:-}" =~ ^(tools|clicks)$ ]]; then
  printf "[org/gnome/shell]\nenabled-extensions=['deskwidgets@local','isle@zickrian.github.io','islehome@local','codepulse@local','goo-shell@local']\n[org/gnome/shell/extensions/deskwidgets]\ncoach-seen=true\nwidget-state=''\nwifi-enabled=false\nupdates-enabled=false\n[org/gnome/shell/extensions/goo-shell]\ncheck-updates=false\ncheatsheet-seen=true\nseen-version='99.0.0'\n" > "$H/.config/glib-2.0/settings/keyfile"
else
dconf dump / > "$H/.config/glib-2.0/settings/keyfile"
fi
# how the settings are when this person logs in
goo=org/gnome/shell/extensions/goo-shell
case "${SHOT_SCENARIO:-}" in
  guidenew) KEYFILE_SET="$goo:first-run=true;$goo:cheatsheet-seen=false;$goo:seen-version='';${KEYFILE_SET:-}" ;;
  guidenews) KEYFILE_SET="$goo:seen-version='0.0.2';${KEYFILE_SET:-}"; EXTRA_UUIDS= DISABLE_UUIDS=goocat@local ;;     # as after an update: never had the cat
  sacs-edit|sacs-loose|sacs-other|sacs-first) GOO_PODS_DEBUG=1 EXTRA_UUIDS="${EXTRA_UUIDS:-} deskpods@local" ;;     # it says where its buttons are
  look-l*|previews|sacs-*|dressed-desk-*|lite-looks|wet-looks) EXTRA_UUIDS="${EXTRA_UUIDS:-} deskpods@local" ;;
esac
EXTRA_UUIDS="${EXTRA_UUIDS:-}" DISABLE_UUIDS="${DISABLE_UUIDS:-}" KEYFILE_SET="${KEYFILE_SET:-}" python3 -I - "$H/.config/glib-2.0/settings/keyfile" <<'PY'
import configparser, sys, ast
p = sys.argv[1]
c = configparser.RawConfigParser(strict=False, interpolation=None); c.optionxform = str
c.read(p)
s = 'org/gnome/shell'
lst = lambda k: ast.literal_eval(c.get(s, k).replace('@as ', '')) if c.has_option(s, k) else []
import os
off_now = os.environ.get('DISABLE_UUIDS', '').split()
on = [u for u in lst('enabled-extensions') if u not in off_now] + ['shot@test'] + [u for u in os.environ.get('EXTRA_UUIDS', '').split() if u]
c.set(s, 'enabled-extensions', str(on))
# a stale "switched off" entry beats the enabled list: drop any for extensions that should run
c.set(s, 'disabled-extensions', str([e for e in lst('disabled-extensions') if e not in on]))
c.set(s, 'disable-user-extensions', 'false')
# the taskbar remembers the real monitor's id; the virtual one is called differently (handoff note)
for sec in c.sections():
    for k, v in c.items(sec):
        if 'SHP-0x00000000' in v:
            c.set(sec, k, v.replace('SHP-0x00000000', 'MetaVendor-0x00'))
# the once-after-installing cheat sheet would sit on top of every other test
own = 'org/gnome/shell/extensions/goo-shell'
if not c.has_section(own):
    c.add_section(own)
c.set(own, 'cheatsheet-seen', 'true')
c.set(own, 'seen-version', "'99.0.0'")
# the test's own pictures are screenshots, which the cat keeps out of
cat = 'org/gnome/shell/extensions/goocat'
if not c.has_section(cat):
    c.add_section(cat)
c.set(cat, 'in-pictures', 'true')
# KEYFILE_SET="group:key=value;...": test-only setting changes
for item in [i for i in os.environ.get('KEYFILE_SET', '').split(';') if i.strip()]:
    group, rest = item.split(':', 1)
    key, value = rest.split('=', 1)
    if not c.has_section(group):
        c.add_section(group)
    c.set(group, key, value)
with open(p, 'w') as f: c.write(f, space_around_delimiters=False)
PY
# --mode=zorin: Zorin's own add-ons (taskbar, menu, desktop icons) only load in Zorin's session mode
REAL_HOME="$HOME"
if [[ "${SHOT_SCENARIO:-}" =~ ^(github|tools|clicks)$ ]]; then REAL_HOME="$H"; fi
env -i HOME="$H" USER="$USER" PATH=/usr/bin:/bin XDG_RUNTIME_DIR="$T/run" \
    XDG_CONFIG_HOME="$H/.config" XDG_DATA_HOME="$H/.local/share" XDG_DATA_DIRS=/usr/local/share:/usr/share \
    GSETTINGS_BACKEND=keyfile REAL_HOME="$REAL_HOME" SHOT_OUT="$OUT" SHOT_FACES="${SHOT_FACES:-}" SHOT_SCENARIO="${SHOT_SCENARIO:-lock}" GOO_PODS_DEBUG="${GOO_PODS_DEBUG:-}" CARD_BOARD="${CARD_BOARD:-}" WHO="${WHO:-}" JS_GC_PROFILE="${JS_GC_PROFILE:-10000}" MESA_SHADER_CACHE_DIR="${SHADERS:-$H/.cache}" \
    dbus-run-session -- timeout -k 5 ${SHOT_TIMEOUT:-180} gnome-shell --headless --wayland --no-x11 --mode=${SHOT_MODE:-zorin} \
    --virtual-monitor "${width}x${height}" ${SECOND:+--virtual-monitor "$SECOND"} > "$OUT/shell.log" 2>&1 || true
# timeout can kill dbus-run-session and leave the shell running on the iGPU: make sure it is gone
sleep 1; ! pgrep -af "gnome-shell --headless" || echo "WARNING: a headless shell is still running"
ls "$OUT"/*.png >/dev/null 2>&1 || { echo "no screenshots; see $OUT/shell.log"; exit 1; }
cat "$OUT/log.txt"
case "${SHOT_SCENARIO:-}" in github|tools) grep -qx "PASS $SHOT_SCENARIO" "$OUT/log.txt" ;; esac
