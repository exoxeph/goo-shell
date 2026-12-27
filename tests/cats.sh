#!/bin/bash
# Any scenarios side by side, each in its own hidden desktop. Those without checks of their own leave pictures to look at. usage: tests/cats.sh <results> [scenario...]
set -eu
[ $# -ge 2 ] || { echo 'name the scenarios' >&2; exit 2; }
cd "$(dirname "$(realpath "$0")")/.."; out=$(realpath -m "$1"); shift; mkdir -p "$out"
export STAGE=${STAGE:-$PWD/extensions} EXTRA_UUIDS=${EXTRA_UUIDS:-goocat@local} SHOT_TIMEOUT=${SHOT_TIMEOUT:-240}
glib-compile-schemas "$STAGE/goocat@local/schemas"; glib-compile-schemas "$STAGE/parasite@local/schemas"; glib-compile-schemas "$STAGE/goo-shell@local/schemas"
for name in "$@"; do
    while [ "$(jobs -rp | wc -l)" -ge "${JOBS:-4}" ]; do wait -n || true; done
    SHOT_SCENARIO=$name bash tests/shell-shot.sh "$out/$name" > "$out/$name.txt" 2>&1 &
done
wait
bad=0
for name in "$@"; do
    log="$out/$name/log.txt"
    echo "== $name: $(grep -cE '^(PASS|OK)' "$log" || true) pass, $(grep -c '^FAIL' "$log" || true) fail$(grep -q '^end of the scenario' "$log" || echo ', DID NOT FINISH')$(grep -qE '^(PASS|OK|FAIL)' "$log" || echo ", $(ls "$out/$name" | grep -c 'png$') pictures to look at")"
    grep -E '^FAIL|^why|^info' "$log" || true
    if ! grep -q '^end of the scenario' "$log" || grep -q '^FAIL' "$log"; then bad=1; fi
    # errors with ours anywhere in what led to them
    ours=$(grep -hE -A25 'JS ERROR|has been already disposed' "$out/$name/shell.log" | grep -E '^#[0-9]|^[^ ]*@(file|resource)' | grep -oE '(goocat|goo-shell|deskpods|deskwidgets|islehome|codepulse|parasite|barstyles|blobbar)@local/[^ ]+:[0-9]+' | sort | uniq -c | head -8 || true)
    # what parasite caught by itself and only wrote down; a test that breaks something says "on purpose"
    caught=$(grep -h 'parasite: ' "$out/$name/shell.log" | grep -v 'on purpose' | sed 's/.*parasite: /parasite: /' | sort | uniq -c | head -8 || true)
    if [ -n "$caught" ]; then bad=1; printf 'CAUGHT in the log\n%s\n' "$caught"; fi
    if [ -n "$ours" ]; then bad=1; printf 'ERRORS in the log\n%s\n' "$ours"; fi
done
exit $bad
