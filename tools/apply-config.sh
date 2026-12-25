#!/bin/sh
# Restores the goo look: add-on settings, wallpaper, bar style and the Isle shortcut (no admin needed).
# Run after tools/install.sh and the third-party parts in config/THIRD-PARTY.md.
#
#   tools/apply-config.sh              the goo look only
#   tools/apply-config.sh --dotfiles   also the terminal setup (Ghostty, Starship, Atuin, ble.sh, Fastfetch)
#
# Your own shortcuts and add-ons are kept: ours are added to yours. A file this replaces is first backed up
# next to itself as *.before-goo.
set -eu
here=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd -P)
c="$here/config"
dotfiles=false
case "${1-}" in
    --dotfiles) dotfiles=true ;;
    '') ;;
    *) echo "usage: tools/apply-config.sh [--dotfiles]" >&2; exit 2 ;;
esac

# config files keep @HOME@ where a path into your home folder goes
fill() { sed "s#@HOME@#$HOME#g" "$1"; }
quote() { printf "'%s'" "$(printf %s "$1" | sed "s/'/\\\\'/g")"; }
# copies a folder mirrored under $HOME, backing up whatever it replaces
mirror() {
    (cd "$1" && find . -type f) | while read -r f; do
        f=${f#./}
        if [ -e "$HOME/$f" ] && ! cmp -s "$1/$f" "$HOME/$f"; then cp -a "$HOME/$f" "$HOME/$f.before-goo"; fi
        mkdir -p "$HOME/$(dirname "$f")"
        if grep -q '@HOME@' "$1/$f"; then fill "$1/$f" > "$HOME/$f"; chmod --reference="$1/$f" "$HOME/$f"
        else cp -a "$1/$f" "$HOME/$f"; fi
    done
}
# adds the GVariant string list in $2 to the list at dconf key $1, leaving out anything in the list $3
merge() {
    old=$(dconf read "$1"); old=${old:-@as []}
    dconf write "$1" "$(gjs -c '
        const {GLib} = imports.gi;
        const as = s => GLib.Variant.parse(new GLib.VariantType("as"), s, null, null).deepUnpack();
        const [old, add, drop] = ARGV.map(as);
        const out = old.concat(add.filter(x => !old.includes(x))).filter(x => !drop.includes(x));
        print(new GLib.Variant("as", out).print(true));
    ' "$old" "$2" "${3:-@as []}")"
}

# Your folders. Set NOTES_DIR / PROJECT_DIRS (comma-separated) to skip the questions.
ask() {
    if [ -t 0 ]; then printf '%s [%s]: ' "$1" "$2" >&2; read -r answer; else answer=; fi
    printf '%s' "${answer:-$2}"
}
notes=${NOTES_DIR:-$(ask 'Notes folder (Dashboard notes and boards)' "$HOME/Notes")}
projects=${PROJECT_DIRS:-$(ask 'Project folders for the Code widget, comma-separated' "$HOME/Projects")}
case "$notes" in "~"*) notes="$HOME${notes#\~}";; esac
mkdir -p "$notes"

# settings: the add-ons (Isle, Open Bar, Zorin taskbar, the goo add-ons...), dark theme, wallpaper
fill "$c/dconf/shell-extensions.ini" | dconf load /org/gnome/shell/extensions/
# Zorin's themes are only named where they exist
if [ -d /usr/share/themes/ZorinBlue-Dark ]; then drop='^$'; else drop='^(gtk|icon)-theme='; fi
fill "$c/dconf/interface.ini" | grep -vE "$drop" | dconf load /org/gnome/desktop/interface/
fill "$c/dconf/background.ini" | dconf load /org/gnome/desktop/background/
fill "$c/dconf/screensaver.ini" | dconf load /org/gnome/desktop/screensaver/
dconf write /org/gnome/shell/extensions/deskwidgets/notes-dir "$(quote "$notes")"
list=$(printf %s "$projects" | tr ',' '\n' | sed 's/^ *//;s/ *$//' | grep -v '^$' | while read -r d; do quote "$d"; echo; done | paste -sd, -)
dconf write /org/gnome/shell/extensions/codepulse/repo-folders "[$list]"

# the Super+Shift+I shortcut (switch Isle's assistant), added beside your own shortcuts
k=/org/gnome/settings-daemon/plugins/media-keys
dconf write $k/custom-keybindings/isle-switch-ai/binding "'<Super><Shift>i'"
dconf write $k/custom-keybindings/isle-switch-ai/command "$(quote "$HOME/.local/bin/isle-switch-ai")"
dconf write $k/custom-keybindings/isle-switch-ai/name "'Switch Isle AI'"
merge $k/custom-keybindings "['$k/custom-keybindings/isle-switch-ai/']"

# add-ons: ours switched on and the Zorin effects that fight the goo switched off; the rest of yours stay as they are
on=$(cat "$c/dconf/enabled-extensions.txt")
off=$(cat "$c/dconf/disabled-extensions.txt")
merge /org/gnome/shell/enabled-extensions "$on" "$off"
merge /org/gnome/shell/disabled-extensions "$off" "$on"

# files: wallpaper, bar style, the Isle shortcut's script; fonts and the lock-screen picture
mirror "$c/home"
mkdir -p "$HOME/.local/share/fonts" "$HOME/Pictures"
# a font you already have stays yours
(cd "$here/assets/fonts" && find . -type f) | while read -r f; do
    f=${f#./}
    [ -e "$HOME/.local/share/fonts/$f" ] || { mkdir -p "$HOME/.local/share/fonts/$(dirname "$f")"; cp -a "$here/assets/fonts/$f" "$HOME/.local/share/fonts/$f"; }
done
fc-cache -f >/dev/null
cp -a "$here/assets/lockscreen-cat.png" "$HOME/Pictures/lockscreen-cat.png"

# the Vicinae launcher's theme and settings, only if Vicinae is installed
if [ -x "$HOME/.local/opt/vicinae/AppRun" ]; then
    mirror "$c/launcher"
elif command -v vicinae >/dev/null; then
    # installed some other way: keep its own command, take only the theme, settings and service
    (cd "$c/launcher" && find . -type f ! -path ./.local/bin/vicinae) | while read -r f; do
        f=${f#./}
        mkdir -p "$HOME/$(dirname "$f")"; cp -a "$c/launcher/$f" "$HOME/$f"
    done
    sed -i "s#^ExecStart=.*#ExecStart=$(command -v vicinae) server --replace#" "$HOME/.config/systemd/user/vicinae.service"
else
    echo "Vicinae is not installed: the Super key keeps opening GNOME's own launcher. See config/THIRD-PARTY.md."
fi

if "$dotfiles"; then
    mirror "$c/dotfiles"
    line='[ -f ~/.config/rice/shell.sh ] && . ~/.config/rice/shell.sh'
    grep -qxF "$line" "$HOME/.bashrc" 2>/dev/null || printf '\n%s\n' "$line" >> "$HOME/.bashrc"
    echo "Terminal setup copied. It only switches on inside Ghostty."
fi

# Optional: let Claude Code and Codex read and write the Dashboard notes (the "notes" MCP server)
connect=${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/deskwidgets@local/notes-mcp-connect.sh
if [ -t 0 ] && [ -f "$connect" ] && command -v claude >/dev/null && [ -f "$HOME/.codex/config.toml" ]; then
    printf 'Connect the notes to Claude Code and Codex? [y/N]: '; read -r yes
    case "$yes" in [yY]*) sh "$connect" "$notes";; esac
fi
echo "Settings restored. Log out and back in."
