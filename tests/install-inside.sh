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

check "Isle is the tested version" 'grep -q "\"version-name\": *\"1.8.6\"" "$exts/isle@zickrian.github.io/metadata.json"'

dconf write /org/gnome/shell/enabled-extensions "$(dconf read /org/gnome/shell/enabled-extensions | sed "s/]$/, 'later@example']/")"
dconf write /org/gnome/desktop/interface/color-scheme "'default'"
GOO_YES=1 run > /tmp/update.log; code=$?
check "update finishes and says it is updating" '[ '$code' = 0 ] && grep -q "Updating goo-shell" /tmp/update.log'
check "update leaves your changed settings alone" 'dconf read /org/gnome/desktop/interface/color-scheme | grep -qx "'"'"'default'"'"'"'

GOO_YES=1 run uninstall > /tmp/uninstall.log; code=$?
sed 's/^/  | /' /tmp/uninstall.log
check "uninstall finishes" '[ '$code' = 0 ]'
check "goo add-ons are gone" '[ ! -e "$exts/parasite@local" ] && [ ! -e "$exts/goo-shell@local" ]'
check "your add-ons and one added later are on; goo is not" 'e=$(dconf read /org/gnome/shell/enabled-extensions); echo "$e" | grep mine@example | grep later@example | grep -q zorin-dash && ! echo "$e" | grep -q "@local"'
check "settings are back" 'dconf read /org/gnome/desktop/interface/color-scheme | grep -q prefer-light && dconf read /org/gnome/desktop/background/picture-uri | grep -q mine.png'
check "your shortcuts are back" 'dconf read $keys/custom-keybindings | grep -q custom0 && ! dconf read $keys/custom-keybindings | grep -q isle-switch-ai'
check "your file is back and added files are gone" 'grep -qx mine "$HOME/.config/barstyle" && [ ! -e "$HOME/Pictures/lockscreen-cat.png" ]'
echo "--- settings that differ from before"
dconf dump / > /tmp/after.ini
if command -v diff >/dev/null; then diff /tmp/before.ini /tmp/after.ini; else grep -vxF -f /tmp/before.ini /tmp/after.ini; fi
[ $fail = 0 ] && echo "ALL PASS" || echo "SOME FAILED"
