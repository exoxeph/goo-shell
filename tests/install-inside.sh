#!/bin/sh
# Runs inside a throwaway container as a new user, under dbus-run-session: install, update, uninstall.
# The release files are in /dist. tests/install-test.sh starts it.
set -u
check() { if eval "$2" >/dev/null 2>&1; then echo "PASS $1"; else echo "FAIL $1"; fail=1; fi; }
fail=0
export GOO_URL=file:///dist
exts="$HOME/.local/share/gnome-shell/extensions"
run() { cat /dist/get.sh | sh -s -- "$@" 2>&1; }

# a person who already has settings of their own
dconf write /org/gnome/shell/enabled-extensions "['mine@example', 'zorin-dash@zorinos.com']"
dconf write /org/gnome/desktop/interface/color-scheme "'prefer-light'"
dconf write /org/gnome/desktop/background/picture-uri "'file:///mine.png'"
keys=/org/gnome/settings-daemon/plugins/media-keys
dconf write $keys/custom-keybindings "['$keys/custom-keybindings/custom0/']"
mkdir -p "$HOME/.config"; echo mine > "$HOME/.config/barstyle"
dconf dump / > /tmp/before.ini

setsid -w sh -c 'cat /dist/get.sh | sh' > /tmp/noterm.log 2>&1
check "without a terminal it stops and changes nothing" '[ ! -d "$exts" ] && [ "$(dconf dump /)" = "$(cat /tmp/before.ini)" ]'
command -v script >/dev/null && {
    printf 'n\n' | script -qec 'cat /dist/get.sh | sh' /dev/null > /tmp/no.log 2>&1
    check "answering no changes nothing" 'grep -q "Nothing was changed" /tmp/no.log && [ ! -d "$exts" ] && [ "$(dconf dump /)" = "$(cat /tmp/before.ini)" ]'
}

GOO_YES=1 run > /tmp/install.log; code=$?
sed 's/^/  | /' /tmp/install.log
check "install finishes" '[ '$code' = 0 ]'
check "goo add-ons are installed with their settings compiled" '[ -f "$exts/parasite@local/metadata.json" ] && [ -f "$exts/deskwidgets@local/schemas/gschemas.compiled" ]'
check "goo add-ons are switched on, and yours stays on" 'dconf read /org/gnome/shell/enabled-extensions | grep parasite@local | grep -q mine@example'
check "the look is applied" 'dconf read /org/gnome/desktop/interface/color-scheme | grep -q dark && ! grep -qx mine "$HOME/.config/barstyle"'
for u in openbar@neuromorph modernclock@gnome-port unlockDialogBackground@sun.wxg@gmail.com isle@zickrian.github.io; do
    if [ -d "$exts/$u" ]; then echo "  got $u for GNOME $(tr -d "\n " < "$exts/$u/metadata.json" | grep -o "\"shell-version\":\[[^]]*\]" | cut -d: -f2)"; else echo "  did not get $u"; fi
done

check "Isle is the tested version" 'grep -q "\"version-name\": *\"1.9.1\"" "$exts/isle@zickrian.github.io/metadata.json"'

dconf write /org/gnome/shell/enabled-extensions "$(dconf read /org/gnome/shell/enabled-extensions | sed "s/]$/, 'later@example']/")"
dconf write /org/gnome/desktop/interface/color-scheme "'default'"
GOO_YES=1 run > /tmp/update.log; code=$?
check "update finishes and says it is updating" '[ '$code' = 0 ] && grep -q "Updating goo-shell" /tmp/update.log'
check "update leaves your changed settings alone" 'dconf read /org/gnome/desktop/interface/color-scheme | grep -qx "'"'"'default'"'"'"'

# 0.0.3 and before hid the clock and menus of Zorin's taskbar on one make of screen only
places=/org/gnome/shell/extensions/zorin-taskbar/panel-element-positions
new=$(dconf read $places)
check "the taskbar's layout is for any screen" 'echo "$new" | grep -q "{\"0\":" && ! echo "$new" | grep -q 0x'
old=$(echo "$new" | gjs -c 'const all = JSON.parse(new TextDecoder().decode(imports.gi.GLib.IOChannel.unix_new(0).read_to_end()[1]).trim().slice(1, -1)); print(`\x27${JSON.stringify({"SHP-0x00000000": all[0]})}\x27`)')
dconf write $places "$old"
GOO_YES=1 run > /tmp/update4.log
check "update repairs the one that was for one screen" '[ "$(dconf read $places)" = "$new" ]'
mine=$(echo "$old" | sed 's/^.{/&"DEL-1":[],/')
dconf write $places "$mine"
GOO_YES=1 run > /tmp/update5.log
check "and leaves one you changed alone" '[ "$(dconf read $places)" = "$mine" ]'

GOO_YES=1 run uninstall > /tmp/uninstall.log; code=$?
sed 's/^/  | /' /tmp/uninstall.log
check "uninstall finishes" '[ '$code' = 0 ]'
check "goo add-ons are gone" '[ ! -e "$exts/parasite@local" ] && [ ! -e "$exts/goo-shell@local" ]'
check "your add-ons and one added later are on; goo is not" 'e=$(dconf read /org/gnome/shell/enabled-extensions); echo "$e" | grep mine@example | grep later@example | grep -q zorin-dash && ! echo "$e" | grep -q "@local"'
check "settings are back" 'dconf read /org/gnome/desktop/interface/color-scheme | grep -q prefer-light && dconf read /org/gnome/desktop/background/picture-uri | grep -q mine.png'
check "your shortcuts are back" 'dconf read $keys/custom-keybindings | grep -q custom0 && ! dconf read $keys/custom-keybindings | grep -q isle-switch-ai'
check "your file is back and added files are gone" 'grep -qx mine "$HOME/.config/barstyle" && [ ! -e "$HOME/Pictures/lockscreen-cat.png" ]'
# someone who wants the add-ons but not the look: yes to continue, no to the look
if command -v script >/dev/null; then
    font="$HOME/.local/share/fonts/nerd-symbols"
    check "uninstall removed the font it added" '[ -z "$(find "$font" -type f 2>/dev/null)" ]'
    printf 'y\nn\n' | script -qec 'cat /dist/get.sh | sh' /dev/null > /tmp/nolook.log 2>&1
    on() { dconf read /org/gnome/shell/enabled-extensions; }
    check "without the look, goo is on but Open Bar and Modern Clock are not" 'on | grep -q parasite@local && ! on | grep -qE "openbar|modernclock|unlockDialog"'
    check "without the look, your colours stay and the font is there" 'dconf read /org/gnome/desktop/interface/color-scheme | grep -q prefer-light && [ -n "$(find "$font" -type f)" ]'
    # an older version switched Open Bar on for these people: one update takes it back, once
    dconf write /org/gnome/shell/enabled-extensions "$(on | sed "s/]$/, 'openbar@neuromorph']/")"
    rm -f "$HOME/.local/share/goo-shell/backup/openbar-checked"
    GOO_YES=1 run > /tmp/update2.log
    check "updating an old install without the look switches Open Bar off" '! on | grep -q openbar'
    dconf write /org/gnome/shell/enabled-extensions "$(on | sed "s/]$/, 'openbar@neuromorph']/")"
    GOO_YES=1 run > /tmp/update3.log
    check "switching it on yourself afterwards is respected" 'on | grep -q openbar'
    GOO_YES=1 run uninstall > /tmp/uninstall2.log
    check "uninstall after that removes the font and goo" '[ -z "$(find "$font" -type f 2>/dev/null)" ] && ! on | grep -q "@local"'
fi
echo "--- settings that differ from before"
dconf dump / > /tmp/after.ini
if command -v diff >/dev/null; then diff /tmp/before.ini /tmp/after.ini; else grep -vxF -f /tmp/before.ini /tmp/after.ini; fi
[ $fail = 0 ] && echo "ALL PASS" || echo "SOME FAILED"
