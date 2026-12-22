#!/bin/sh
# Restores the desktop's settings and config files from config/ (no admin needed).
# Run after installing the add-ons (tools/install.sh) and the third-party parts listed in config/THIRD-PARTY.md.
# Existing files are backed up next to themselves as *.before-goo.
set -eu
here=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd -P)
c="$here/config"
# config files keep @HOME@ where a path into your home folder goes
fill() { sed "s#@HOME@#$HOME#g" "$1"; }
quote() { printf "'%s'" "$(printf %s "$1" | sed "s/'/\\\\'/g")"; }

# Your folders. Set NOTES_DIR / PROJECT_DIRS (comma-separated) to skip the questions.
ask() {
    if [ -t 0 ]; then printf '%s [%s]: ' "$1" "$2" >&2; read -r answer; else answer=; fi
    printf '%s' "${answer:-$2}"
}
notes=${NOTES_DIR:-$(ask 'Notes folder (Dashboard notes and boards)' "$HOME/Notes")}
projects=${PROJECT_DIRS:-$(ask 'Project folders for the Code widget, comma-separated' "$HOME/Projects")}
case "$notes" in "~"*) notes="$HOME${notes#\~}";; esac
mkdir -p "$notes"

# settings: extension settings (Isle, Open Bar, Zorin taskbar, the goo add-ons...), shortcuts, interface, wallpaper
fill "$c/dconf/shell-extensions.ini" | dconf load /org/gnome/shell/extensions/
fill "$c/dconf/media-keys.ini" | dconf load /org/gnome/settings-daemon/plugins/media-keys/
fill "$c/dconf/interface.ini" | dconf load /org/gnome/desktop/interface/
fill "$c/dconf/background.ini" | dconf load /org/gnome/desktop/background/
fill "$c/dconf/screensaver.ini" | dconf load /org/gnome/desktop/screensaver/
dconf write /org/gnome/shell/extensions/deskwidgets/notes-dir "$(quote "$notes")"
list=$(printf %s "$projects" | tr ',' '\n' | sed 's/^ *//;s/ *$//' | grep -v '^$' | while read -r d; do quote "$d"; echo; done | paste -sd, -)
dconf write /org/gnome/shell/extensions/codepulse/repo-folders "[$list]"
gsettings set org.gnome.shell enabled-extensions "$(cat "$c/dconf/enabled-extensions.txt")"
gsettings set org.gnome.shell disabled-extensions "$(cat "$c/dconf/disabled-extensions.txt")"
# config files, mirrored under config/home relative to $HOME
(cd "$c/home" && find . -type f) | while read -r f; do
    f=${f#./}
    if [ -e "$HOME/$f" ] && ! cmp -s "$c/home/$f" "$HOME/$f"; then cp -a "$HOME/$f" "$HOME/$f.before-goo"; fi
    mkdir -p "$HOME/$(dirname "$f")"
    if grep -q '@HOME@' "$c/home/$f"; then fill "$c/home/$f" > "$HOME/$f"; chmod --reference="$c/home/$f" "$HOME/$f"
    else cp -a "$c/home/$f" "$HOME/$f"; fi
done
mkdir -p "$HOME/.local/share/fonts" "$HOME/Pictures"
cp -a "$here/assets/fonts/." "$HOME/.local/share/fonts/" && fc-cache -f >/dev/null
cp -a "$here/assets/lockscreen-cat.png" "$HOME/Pictures/lockscreen-cat.png"
# Optional: let Claude Code and Codex read and write the Dashboard notes (the "notes" MCP server)
connect=$HOME/.local/share/gnome-shell/extensions/deskwidgets@local/notes-mcp-connect.sh
if [ -t 0 ] && [ -f "$connect" ] && command -v claude >/dev/null && [ -f "$HOME/.codex/config.toml" ]; then
    printf 'Connect the notes to Claude Code and Codex? [y/N]: '; read -r yes
    case "$yes" in [yY]*) sh "$connect" "$notes";; esac
fi
echo "Settings restored. Log out and back in."
