#!/bin/bash
# The cat, yarn and guide checks side by side, each in its own hidden desktop. usage: tests/cats.sh <results> [scenario...]
set -eu
cd "$(dirname "$(realpath "$0")")/.."; out=$(realpath -m "$1"); shift; mkdir -p "$out"
export STAGE=${STAGE:-$PWD/extensions} EXTRA_UUIDS=${EXTRA_UUIDS:-goocat@local} SHOT_TIMEOUT=${SHOT_TIMEOUT:-100}
glib-compile-schemas "$STAGE/goocat@local/schemas"; glib-compile-schemas "$STAGE/goo-shell@local/schemas"
for name in "$@"; do
    while [ "$(jobs -rp | wc -l)" -ge "${JOBS:-4}" ]; do wait -n || true; done
    goo=org/gnome/shell/extensions/goo-shell
    extra=$EXTRA_UUIDS
    case $name in   # how the settings are when this person logs in
        guidenew) set="$goo:first-run=true;$goo:cheatsheet-seen=false;$goo:seen-version=''" ;;
        guidenews) set="$goo:seen-version='0.0.2'"; extra= ;;       # an update leaves the new cat off
        *) set= ;;
    esac
    EXTRA_UUIDS=$extra KEYFILE_SET=$set SHOT_SCENARIO=$name bash tests/shell-shot.sh "$out/$name" > "$out/$name.txt" 2>&1 &
done
wait
for name in "$@"; do
    log="$out/$name/log.txt"
    echo "== $name: $(grep -c '^PASS' "$log" || true) pass, $(grep -c '^FAIL' "$log" || true) fail$(grep -q '^end ' "$log" || echo ', DID NOT FINISH')"
    grep -E '^FAIL|^why|^info' "$log" || true
    grep -hE -A3 'JS ERROR|has been already disposed' "$out/$name/shell.log" | grep -E 'goocat|goo-shell@|widgets/yarn|deskwidgets@' | sort | uniq -c | head -8 || true
done
