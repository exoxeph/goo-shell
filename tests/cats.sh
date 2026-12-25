#!/bin/bash
# The cat, yarn and guide checks side by side, each in its own hidden desktop. usage: tests/cats.sh <results> [scenario...]
set -eu
[ $# -ge 2 ] || { echo 'name the scenarios' >&2; exit 2; }
cd "$(dirname "$(realpath "$0")")/.."; out=$(realpath -m "$1"); shift; mkdir -p "$out"
export STAGE=${STAGE:-$PWD/extensions} EXTRA_UUIDS=${EXTRA_UUIDS:-goocat@local} SHOT_TIMEOUT=${SHOT_TIMEOUT:-100}
glib-compile-schemas "$STAGE/goocat@local/schemas"; glib-compile-schemas "$STAGE/goo-shell@local/schemas"
for name in "$@"; do
    while [ "$(jobs -rp | wc -l)" -ge "${JOBS:-4}" ]; do wait -n || true; done
    SHOT_SCENARIO=$name bash tests/shell-shot.sh "$out/$name" > "$out/$name.txt" 2>&1 &
done
wait
bad=0
for name in "$@"; do
    log="$out/$name/log.txt"
    echo "== $name: $(grep -c '^PASS' "$log" || true) pass, $(grep -c '^FAIL' "$log" || true) fail$(grep -q '^end ' "$log" || echo ', DID NOT FINISH')"
    grep -E '^FAIL|^why|^info' "$log" || true
    if ! grep -q '^end ' "$log" || ! grep -q '^PASS' "$log" || grep -q '^FAIL' "$log"; then bad=1; fi
    grep -hE -A3 'JS ERROR|has been already disposed' "$out/$name/shell.log" | grep -E 'goocat|goo-shell@|widgets/yarn|deskwidgets@' | sort | uniq -c | head -8 || true
done
exit $bad
