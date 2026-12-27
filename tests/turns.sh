#!/bin/bash
# What two or more versions cost, compared fairly: one hidden desktop at a time, there and back (A B B A), so that heat and the
# clock of the graphics chip fall on all alike. Prints what each printed; compare the middle of each version's runs.
# usage: tests/turns.sh <new results folder> hoard <name>=<lite|venom>:<folder with the add-ons> ...
# The driver prepares new drawing code the first time, which takes about 65 MB of that session: it is kept in SHADERS for the
# next run, as on a real desktop, so do not read memory from the first run of new code.
set -eu
[ $# -ge 3 ] || { sed -n 2,6p "$0" >&2; exit 2; }
cd "$(dirname "$(realpath "$0")")/.."
out=$(realpath -m "$1") scenario=$2; shift 2; mkdir -p "$(dirname "$out")"; mkdir "$out"
export SHADERS="${SHADERS:-${XDG_CACHE_HOME:-$HOME/.cache}/goo-shell-tests}"; mkdir -p "$SHADERS"
export JOBS=1 CARD_BOARD=1 SHOT_TIMEOUT="${SHOT_TIMEOUT:-170}" EXTRA_UUIDS="${EXTRA_UUIDS:-goocat@local deskpods@local}"
run() {
    local name=${1%%=*} rest=${1#*=} to
    to=$out/$name-$2
    STAGE=$(realpath "${rest#*:}") KEYFILE_SET="org/gnome/shell/extensions/parasite:style='${rest%%:*}'" \
        bash tests/cats.sh "$to" "$scenario" > "$to.txt" 2>&1 || true
    echo "== $name, run $2"; grep -E 'HOARD (during|tidied)|TOLL' "$to/$scenario/log.txt" || echo 'nothing measured'
}
for each in "$@"; do run "$each" 1; done
for ((i = $#; i > 0; i--)); do run "${!i}" 2; done
