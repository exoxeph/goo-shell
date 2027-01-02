#!/bin/sh
# Install, update and uninstall goo-shell, remembering what was there before. get.sh runs this.
#
#   tools/setup.sh install      asks before each step; running it again updates
#   tools/setup.sh uninstall    removes the add-ons and puts the old settings and files back
set -eu
here=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd -P)
data="${XDG_DATA_HOME:-${HOME:?}/.local/share}"
state="$data/goo-shell"
backup="$state/backup"
exts="$data/gnome-shell/extensions"
tab=$(printf '\t')
keys=/org/gnome/settings-daemon/plugins/media-keys

# ask "question" Y|N: Enter takes the default. GOO_YES=1 takes every default without asking.
ask() {
    if [ "$2" = Y ]; then hint='[Y/n]'; else hint='[y/N]'; fi
    answer=
    if [ -n "${GOO_YES-}" ]; then :
    elif [ -t 0 ]; then printf '%s %s ' "$1" "$hint"; read -r answer || answer=n
    else echo "No terminal to ask in. Run this in a terminal." >&2; exit 1
    fi
    case "${answer:-$2}" in [yY]*) return 0 ;; *) return 1 ;; esac
}
have_ext() { [ -d "$exts/$1" ] || [ -d "/usr/share/gnome-shell/extensions/$1" ]; }
# From a text console or over ssh nothing says which desktop this is, and GNOME then forgets the distro's own add-ons.
if [ -z "${XDG_CURRENT_DESKTOP-}" ]; then
    case "$(. /etc/os-release 2>/dev/null; echo "${ID-}")" in
        zorin) export XDG_CURRENT_DESKTOP=zorin:GNOME ;;
        ubuntu) export XDG_CURRENT_DESKTOP=ubuntu:GNOME ;;
        *) export XDG_CURRENT_DESKTOP=GNOME ;;
    esac
fi
shell_major() { gnome-shell --version 2>/dev/null | sed -n 's/^GNOME Shell \([0-9]*\).*/\1/p'; }
ours() { for d in "$here"/extensions/*@*; do echo "${d##*/}"; done; }

# every setting apply-config.sh writes, one key per line
look_keys() {
    for pair in shell-extensions:/org/gnome/shell/extensions/ interface:/org/gnome/desktop/interface/ \
        background:/org/gnome/desktop/background/ screensaver:/org/gnome/desktop/screensaver/; do
        awk -v root="${pair#*:}" '/^\[/{s=substr($0,2,length($0)-2); next}
            index($0,"="){print root (s=="/" ? "" : s "/") substr($0,1,index($0,"=")-1)}' "$here/config/dconf/${pair%%:*}.ini"
    done
    echo /org/gnome/shell/extensions/deskwidgets/notes-dir
    echo /org/gnome/shell/extensions/codepulse/repo-folders
    for k in binding command name; do echo "$keys/custom-keybindings/isle-switch-ai/$k"; done
}
# every file apply-config.sh writes, as a path under the home folder
look_files() {
    (cd "$here/config/home" && find . -type f)
    if [ -x "$HOME/.local/opt/vicinae/AppRun" ] || command -v vicinae >/dev/null; then (cd "$here/config/launcher" && find . -type f); fi
    (cd "$here/assets/fonts" && find . -type f | sed 's#^\./#./.local/share/fonts/#')
    echo ./Pictures/lockscreen-cat.png
}
# the add-on lists, taken once, before the first install
snapshot_lists() {
    [ ! -f "$backup/enabled" ] || return 0
    mkdir -p "$backup"
    dconf read /org/gnome/shell/disabled-extensions > "$backup/disabled"
    dconf read "$keys/custom-keybindings" > "$backup/keybindings"
    dconf read /org/gnome/shell/enabled-extensions > "$backup/enabled"
}
# settings and files, taken once, before the look is first applied
snapshot_look() {
    [ ! -f "$backup/settings" ] || return 0
    look_keys | while read -r k; do printf '%s\t%s\n' "$k" "$(dconf read "$k")"; done > "$backup/settings.new"
    : > "$backup/created"
    look_files | while read -r f; do
        f=${f#./}
        if [ -e "$HOME/$f" ]; then mkdir -p "$backup/files/$(dirname "$f")"; cp -a "$HOME/$f" "$backup/files/$f"
        else echo "$f" >> "$backup/created"; fi
    done
    mv "$backup/settings.new" "$backup/settings"
}
# What GNOME uses for the add-on list while it was never saved: Zorin's taskbar, menu and icons are only in there.
default_list() {
    gjs -c 'print(new imports.gi.Gio.Settings({schema_id: "org.gnome.shell"}).get_default_value("enabled-extensions").print(true))'
}
# put each id in $3 back into (or out of) the list at dconf key $1 as it was in $2; everything else stays
restore_list() {
    now=$(dconf read "$1"); now=${now:-@as []}
    old=$2 usual=
    if [ -z "$2" ] && [ "$1" = /org/gnome/shell/enabled-extensions ]; then usual=$(default_list); old=$usual; fi
    new=$(gjs -c '
        const {GLib} = imports.gi;
        const as = s => GLib.Variant.parse(new GLib.VariantType("as"), s || "@as []", null, null).deepUnpack();
        const [now, old] = ARGV.slice(0, 2).map(as);
        const touched = ARGV.slice(2);
        const out = now.filter(x => !touched.includes(x)).concat(old.filter(x => touched.includes(x)));
        print(new GLib.Variant("as", out).print(true));
    ' "$now" "$old" $3)
    # a list that was never set and is as it was again goes back to never set
    same=$(gjs -c '
        const {GLib} = imports.gi;
        const [a, b] = ARGV.map(s => GLib.Variant.parse(new GLib.VariantType("as"), s, null, null).deepUnpack().sort().join());
        print(a === b);
    ' "$new" "${usual:-@as []}")
    if [ -z "$2" ] && $same; then dconf reset "$1"; else dconf write "$1" "$new"; fi
}

# add-ons from extensions.gnome.org, installed with GNOME's own tool
from_ego() {
    get="$state/$1.shell-extension.zip"
    path=$(curl -fsSL "https://extensions.gnome.org/extension-info/?uuid=$1&shell_version=$(shell_major)" |
        gjs -c 'const {GLib, Gio} = imports.gi;
            const input = GLib.IOChannel.unix_new(0).read_to_end()[1];
            print(JSON.parse(new TextDecoder().decode(input)).download_url ?? "");') || path=
    [ -n "$path" ] && curl -fsSL "https://extensions.gnome.org$path" -o "$get" && gnome-extensions install --force "$get"
}
# Up to 0.0.3 the look hid the clock and menus of Zorin's taskbar on one make of screen only; on others they showed in both bars.
# Zorin also takes a layout by the number of the screen. One that was changed since stays.
repair_taskbar() {
    places=/org/gnome/shell/extensions/zorin-taskbar/panel-element-positions
    new=$(sed -n 's/^panel-element-positions=//p' "$here/config/dconf/shell-extensions.ini")
    shipped=$(gjs -c '
        const [now, next] = ARGV.map(s => JSON.parse(s.slice(1, -1) || "{}"));
        const [id, ...more] = Object.keys(now);
        print(id === "SHP-0x00000000" && !more.length && JSON.stringify(now[id]) === JSON.stringify(next[0]));
    ' "$(dconf read "$places")" "$new") || shipped=false
    if [ "$shipped" = true ]; then dconf write "$places" "$new"; fi
}
isle_url=${GOO_ISLE_URL:-https://raw.githubusercontent.com/zickrian/isle/main/get.sh}
# the newest Isle version goo-shell is tested with (islehome@local lists the versions it accepts)
isle_version=1.9.1
deps='openbar@neuromorph:Open_Bar modernclock@gnome-port:Modern_Clock unlockDialogBackground@sun.wxg@gmail.com:Lock_screen_background'

dependencies() {
    if ! have_ext isle@zickrian.github.io; then
        echo
        echo "Isle is the island everything pours out of, made by zickrian. Its own installer would run:"
        echo "  curl -fsSL $isle_url | ISLE_VERSION=$isle_version bash"
        if ask "Run it?" Y; then
            curl -fsSL "$isle_url" | ISLE_VERSION=$isle_version bash || echo "  Isle did not install. Get it from https://github.com/zickrian/isle"
        fi
    fi
    have=$(sed -n 's/.*"version-name": *"\([^"]*\)".*/\1/p' "$exts/isle@zickrian.github.io/metadata.json" 2>/dev/null) || have=
    if [ -n "$have" ] && [ "$have" != "$isle_version" ]; then
        echo
        echo "Note: you have Isle $have. goo-shell is tested with $isle_version, and its control centre may not show."
    fi
    for d in $deps; do
        uuid=${d%:*}; name=$(echo "${d##*:}" | tr _ ' ')
        have_ext "$uuid" && continue
        echo
        if ask "Install $name from extensions.gnome.org?" Y; then
            if ! from_ego "$uuid"; then echo "  $name did not install. It may not support your GNOME version yet."
            elif ! tr -d ' \n' < "$exts/$uuid/metadata.json" | grep -q "\"shell-version\":\[[^]]*\"$(shell_major)\""; then
                without="goo-shell works without it."
                [ "$uuid" != openbar@neuromorph ] || without="Until it does, goo-shell draws the bar's pills itself."
                echo "  $name does not list GNOME $(shell_major) yet, so GNOME will not load it. $without"
            fi
        fi
    done
}

install() {
    major=$(shell_major)
    case "$major" in
        46 | 47 | 48 | 49 | 50 | 51) ;;
        *) echo "goo-shell works on GNOME Shell 46 to 51. This computer has ${major:-no GNOME Shell}. Nothing was changed." >&2; exit 1 ;;
    esac
    update=false; [ ! -f "$backup/enabled" ] || update=true
    echo
    if $update; then echo "Updating goo-shell. This replaces its add-ons. Your settings stay."
    else
        echo "This will:"
        echo "  1. remember your current settings, so uninstall can put them back"
        echo "  2. offer each missing add-on goo-shell needs, one at a time"
        echo "  3. install goo-shell's add-ons into $exts"
        echo "  4. offer the goo look: dark theme, wallpaper and bar style"
        echo "It needs no admin password."
    fi
    ask "Continue?" Y || { echo "Nothing was changed."; exit 0; }
    snapshot_lists
    dependencies
    # the bar's icons need their font with or without the look; remember what is new, for uninstall
    (cd "$here/assets/fonts" && find . -type f) | while read -r f; do
        f=.local/share/fonts/${f#./}
        [ -e "$HOME/$f" ] || echo "$f" >> "$backup/fonts"
        # one you already had stays yours
        grep -qxF "$f" "$backup/fonts" 2>/dev/null || continue
        mkdir -p "$HOME/$(dirname "$f")"
        cp -a "$here/assets/fonts/${f#.local/share/fonts/}" "$HOME/$f"
    done
    ! command -v fc-cache >/dev/null || fc-cache -f >/dev/null

    echo
    if $update; then sh "$here/tools/install.sh"; else sh "$here/tools/install.sh" --enable-all; fi
    # a fresh install only: ask Everyday or Developer at the next login. Updates keep the setup as it is.
    $update || dconf write /org/gnome/shell/extensions/goo-shell/first-run true

    # Isle only. The other add-ons belong to the look: apply-config.sh switches them on if it is wanted.
    isle=isle@zickrian.github.io
    if ! $update && have_ext $isle; then restore_list /org/gnome/shell/enabled-extensions "['$isle']" $isle; fi

    # earlier versions switched Open Bar on even without the look, where its own defaults spoil Zorin's bar
    if $update && [ ! -f "$backup/settings" ] && [ ! -f "$backup/openbar-checked" ]; then
        restore_list /org/gnome/shell/enabled-extensions "$(cat "$backup/enabled")" openbar@neuromorph
    fi
    : > "$backup/openbar-checked"    # once only: switching it on yourself later is respected

    if $update && [ -f "$backup/settings" ]; then repair_taskbar; fi

    echo
    default=Y; ! $update || default=N
    if ask "Apply the goo look (dark theme, wallpaper, bar style)?" $default; then
        snapshot_look
        sh "$here/tools/apply-config.sh"
    fi
    echo
    echo "Done. Log out and back in to see it."
    echo "To remove it: sh $here/tools/setup.sh uninstall"
}

uninstall() {
    [ -f "$backup/enabled" ] || { echo "There is no backup from an install, so there is nothing to undo here." >&2; exit 1; }
    echo "This removes goo-shell's add-ons and puts your settings and files back as they were before it."
    echo "Your notes, and the other add-ons it installed (Isle, Open Bar...), stay."
    ask "Uninstall?" Y || { echo "Nothing was changed."; exit 0; }
    # app colours go back first, while Goo Shell is still running to do it
    if [ -n "$(dconf read /org/gnome/shell/extensions/goo-shell/accent-saved)" ]; then
        for app in gtk terminal vscode; do dconf write "/org/gnome/shell/extensions/goo-shell/accent-$app" false; done
        sleep 2
    fi

    if [ -f "$backup/settings" ]; then
        while IFS="$tab" read -r k v; do
            if [ -n "$v" ]; then dconf write "$k" "$v"; else dconf reset "$k"; fi
        done < "$backup/settings"
        while read -r f; do
            [ -z "$f" ] || rm -f -- "${HOME:?}/${f:?}"
        done < "$backup/created"
        [ ! -d "$backup/files" ] || cp -a "$backup/files/." "$HOME/"
    fi
    if [ -f "$backup/fonts" ]; then
        while read -r f; do [ -z "$f" ] || rm -f -- "${HOME:?}/${f:?}"; done < "$backup/fonts"
    fi
    touched="$(ours) $(cat "$here/config/dconf/enabled-extensions.txt" "$here/config/dconf/disabled-extensions.txt" | tr -d "[]'," )"
    restore_list /org/gnome/shell/enabled-extensions "$(cat "$backup/enabled")" "$touched"
    restore_list /org/gnome/shell/disabled-extensions "$(cat "$backup/disabled")" "$touched"
    restore_list "$keys/custom-keybindings" "$(cat "$backup/keybindings")" "$keys/custom-keybindings/isle-switch-ai/"
    for u in $(ours); do rm -rf -- "${exts:?}/${u:?}"; done
    # the backup is kept, renamed, in case anything needs getting back by hand
    mv "$backup" "$state/backup-$(date +%Y%m%d-%H%M%S)"
    echo "goo-shell is gone. Log out and back in."
}

case "${1-install}" in
    install | update) install ;;
    uninstall) uninstall ;;
    *) echo "usage: tools/setup.sh install|uninstall" >&2; exit 2 ;;
esac
