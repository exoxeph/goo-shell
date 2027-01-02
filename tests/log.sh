#!/bin/bash
# Writes down what the scenarios in a results folder of tests/cats.sh gave, so that nothing has to be run twice.
# The code is known by a number made from the add-ons that were tested: the same number is the same code.
# usage: tests/log.sh <log.md> <folder with the tested add-ons> <note, as "Stealth, light"> <results>...
set -eu
[ $# -ge 4 ] || { sed -n 2,4p "$0" >&2; exit 2; }
log=$1 code=$2 note=$3; shift 3
number=$(cd "$code" && find . -type f ! -name '*.compiled' -print0 | LC_ALL=C sort -z | xargs -0 sha256sum | sha256sum | cut -c1-8)
[ -f "$log" ] || printf '# What was tested\n\n| When | Code | How | Scenario | Pass | Fail | What failed |\n|---|---|---|---|---|---|---|\n' > "$log"
for out in "$@"; do
    for text in "$out"/*/log.txt; do
        [ -f "$text" ] || continue
        name=$(basename "$(dirname "$text")") failed=$(grep '^FAIL' "$text" | cut -c6-90 | tr '|\n' '/;' || true)
        grep -q '^end of the scenario' "$text" || failed="did not finish; $failed"
        row="| $(date -r "$text" '+%F %H:%M') | $number | $note | $name | $(grep -cE '^(PASS|OK)' "$text" || true) | $(grep -c '^FAIL' "$text" || true) | $failed |"
        grep -qF "$row" "$log" || echo "$row" >> "$log"
    done
done
