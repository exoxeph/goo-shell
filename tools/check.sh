#!/bin/bash
# The quick checks, a few seconds: unit tests, lint, shared copies, dead code, names used twice. Run it before every commit.
# What moves or draws needs a hidden desktop as well: CONTRIBUTING.md says which.
set -u
cd "$(dirname "$(realpath "$0")")/.."; out=$(mktemp -d); trap 'rm -rf "$out"' EXIT
declare -A of
start() { local name=$1; shift; "$@" > "$out/$name" 2>&1 & of[$name]=$!; }
start tests node --test $(find tests -name '*.test.mjs')
start copies sh tools/copies.sh --check
start dead python3 -I tools/tidy/dead.py
start clash python3 -I tools/tidy/clash.py
start lint npx --yes eslint@9.39.5 --config tools/tidy/eslint.config.mjs extensions greeter tests
bad=0
for name in tests copies dead clash lint; do
    if wait "${of[$name]}"; then echo "ok    $name"; else echo "FAIL  $name"; grep -vE '^(# Subtest|ok )' "$out/$name" | tail -40; bad=1; fi
done
exit $bad
