#!/bin/bash
# What each add-on costs, on its own and all together, against the same desktop without any of them. Hidden desktops with
# your own settings; nothing on the real one changes. About a minute for each four rows (JOBS=4).
# usage: tests/cost.sh <results folder> [add-on...]
set -eu
cd "$(dirname "$(realpath "$0")")/.."; out=$(realpath -m "$1"); shift; mkdir -p "$out"
export STAGE=${STAGE:-$PWD/extensions} SHOT_SCENARIO=cost SHOT_TIMEOUT=150
all=$(ls extensions | tr '\n' ' ')
rows=("$@"); [ ${#rows[@]} -gt 0 ] || rows=(none $all all)
for row in "${rows[@]}"; do
    case $row in none) off=$all on= ;; all) off= on=$all ;; *) on=$row; off=" $all"; off=${off/ $row / } ;; esac
    while [ "$(jobs -rp | wc -l)" -ge "${JOBS:-4}" ]; do wait -n || true; done
    DISABLE_UUIDS=$off EXTRA_UUIDS=$on bash tests/shell-shot.sh "$out/$row" > "$out/$row.txt" 2>&1 &
done
wait
python3 -I - "$out" "${rows[@]}" <<'PY'
import re, sys
out, rows = sys.argv[1], sys.argv[2:]
def load(row):
    d = {}
    for line in open(f'{out}/{row}/log.txt'):
        if m := re.match(r'COST (\w+) cpu (\S+) gpu (\S+) frames (\S+)', line): d[m[1]] = [float(v) for v in m.groups()[1:]]
        if m := re.match(r'COST memory (\d+)', line): d['memory'] = float(m[1])
    return d
base = load('none') if 'none' in rows else None
print('| Add-on | Idle: processor | Idle: graphics | Idle: frames/s | App drawing: processor | graphics | Maximized: processor | graphics | Like a video: processor | graphics | Menus: processor | Menus: graphics | Memory |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|')
for row in rows:
    d = load(row)
    if 'menus' not in d: print(f'| {row} | failed |'); continue
    less = base if base and row != 'none' else None
    v = lambda k, i: d[k][i] - (less[k][i] if less else 0)
    sign = '+' if less else ''
    print(f"| {row.split('@')[0]} | {v('idle',0):{sign}.2f}% | {v('idle',1):{sign}.2f}% | {v('idle',2):{sign}.1f} | {v('floating',0):{sign}.1f}% | {v('floating',1):{sign}.1f}% | {v('maximized',0):{sign}.1f}% | {v('maximized',1):{sign}.1f}% | {v('video',0):{sign}.1f}% | {v('video',1):{sign}.1f}% | {v('menus',0):{sign}.1f}% | {v('menus',1):{sign}.1f}% | {d['memory'] - (less['memory'] if less else 0):{sign}.0f} MB |")
    if 'dashboard' in d: print(f"  dashboard open: processor {d['dashboard'][0]}% graphics {d['dashboard'][1]}% frames/s {d['dashboard'][2]}")
PY
