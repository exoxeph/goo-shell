#!/bin/bash
# Makes the demo data the showcase films instead of anything personal: notes and boards for the dashboard, and a few
# small git repos for the Code widget's Tree tab. usage: demo.sh <folder>   (the folder is wiped and rebuilt)
set -euo pipefail
D=$(realpath -m "$1"); rm -rf "$D"; mkdir -p "$D/notes/boards" "$D/notes/dots" "$D/notes/daily" "$D/projects"

# ── notes and boards ──
cat > "$D/notes/dots/1.md" <<'MD'
# Goo shell launch
- [x] Record the README gifs
- [x] Lock screen mascot greets on unlock
- [ ] Tune the island drip on wide screens
- [ ] Write the install guide

**Ideas**
Menus should pour out of their button, never pop.
Dialogs hang from the island like a drop of ink.

Release on `Friday 18:00`
MD
cat > "$D/notes/inbox.md" <<'MD'
# Inbox
- Try a softer spring for the taskbar swell
- Ask about Wayland fractional scaling
MD
cat > "$D/notes/boards/personal.md" <<'MD'
---
kanban-plugin: board
---
## Inbox
- [ ] Book the dentist #life
- [ ] Read "Designing with springs" #reading

## Todo
- [ ] Clean up the dotfiles #home
- [ ] Renew the domain @{2026-12-30} #admin
- [ ] Plan the weekend hike #life

## Doing
- [ ] Polish the goo menus #goo
- [ ] Wi-Fi doctor tooltips #widgets

## Done
- [x] Island drips on open #goo
- [x] New lock screen mascot #lock
MD
cat > "$D/notes/boards/aurora.md" <<'MD'
---
kanban-plugin: board
---
## Todo
- [ ] Dark mode for the settings page #ui
- [ ] Cache the weather lookups #perf

## Doing (3)

## Review
- [ ] Keyboard shortcuts sheet #docs

## Done
- [x] First public build #release
MD

# ── repos (demo identity only; never the global git config) ──
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null
export GIT_AUTHOR_NAME="Goo Demo" GIT_AUTHOR_EMAIL="demo@example.com"
export GIT_COMMITTER_NAME="Goo Demo" GIT_COMMITTER_EMAIL="demo@example.com"
day=0
commit() {  # commit <repo> <file> <message> [author]
    local r=$1 f=$2 m=$3 a=${4:-}
    day=$((day + 1))
    echo "$m" >> "$r/$f"
    git -C "$r" add -A
    local when; when=$(date -d "@$(( $(date +%s) - (40 - day) * 9 * 3600 ))" '+%Y-%m-%dT%H:%M:%S')
    if [ -n "$a" ]; then
        GIT_AUTHOR_NAME="$a" GIT_AUTHOR_EMAIL="${a// /.}@example.com" GIT_AUTHOR_DATE="$when" GIT_COMMITTER_DATE="$when" \
            git -C "$r" commit -qm "$m"
    else
        GIT_AUTHOR_DATE="$when" GIT_COMMITTER_DATE="$when" git -C "$r" commit -qm "$m"
    fi
}
mkrepo() {  # mkrepo <name>: a repo with an upstream (a bare remote beside it)
    local n=$1
    git init -q --bare -b main "$D/projects/.remotes/$n.git"
    git init -q -b main "$D/projects/$n"
    git -C "$D/projects/$n" remote add origin "$D/projects/.remotes/$n.git"
}

mkrepo aurora-notes; R=$D/projects/aurora-notes
commit $R README.md "Start aurora notes"
commit $R app.js "Markdown preview"
commit $R app.js "Sync over WebDAV" "Mira Chen"
commit $R style.css "Night palette"
git -C $R push -qu origin main
git -C $R checkout -qb feat/search
commit $R search.js "Full-text search"
commit $R search.js "Rank by recency" "Mira Chen"
git -C $R push -qu origin feat/search
git -C $R checkout -q main
commit $R app.js "Fix the autosave race" "Leo Park"
git -C $R push -q origin main
git -C $R checkout -qb feat/tags
commit $R tags.js "Tag chips"
commit $R tags.js "Tag colours"
git -C $R checkout -q main
git -C $R merge -q --no-ff feat/search -m "Merge feat/search"
commit $R CHANGELOG.md "v0.4"
echo "draft" >> $R/notes.txt

mkrepo pixel-forge; R=$D/projects/pixel-forge
commit $R README.md "Pixel forge: sprite editor"
commit $R canvas.rs "Canvas and palette"
commit $R canvas.rs "Onion skin" "Sam Ortiz"
git -C $R push -qu origin main
commit $R export.rs "GIF export"
commit $R export.rs "APNG export"

mkrepo tide-api; R=$D/projects/tide-api
commit $R main.go "Tide tables API"
commit $R main.go "Cache by harbour" "Leo Park"
git -C $R push -qu origin main
git -C $R checkout -qb fix/timezones
commit $R tz.go "Harbour time zones"
git -C $R checkout -q main

mkrepo orbit-cli; R=$D/projects/orbit-cli
commit $R cli.py "Orbit: tiny task runner"
commit $R cli.py "Watch mode" "Mira Chen"
commit $R cli.py "Colours"
git -C $R push -qu origin main
echo "done: $D"
