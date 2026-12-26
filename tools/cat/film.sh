#!/bin/bash
# A day of the cat as a film: records it in four parts in hidden desktops, one after the other for it to be smooth, and joins them.
# usage: tools/cat/film.sh <results folder> <film.mp4>
set -eu
cd "$(dirname "$(realpath "$0")")/../.."; out=$(realpath -m "$1") film=$(realpath -m "$2")
[ -e "$out/petday1/frames.txt" ] || SHOT_TIMEOUT=300 JOBS=1 bash tests/cats.sh "$out" petday{1..4}
python3 -I - "$out" <<'PY'
import sys
out = sys.argv[1]
says = {7.9: '7.54  Breakfast', 8.6: '8.36  Tick, tock', 9.4: '9.24  It rains', 10.7: '10.42  A look outside', 13.2: '13.12  A nap', 16.0: '16.00  Nobody saw that',
    17.2: '17.12  Good song', 18.2: '18.12  Claws', 18.8: '18.48  Throw it?', 20.5: '20.30  Hiding', 23.4: '23.24  Good night'}
lines, marks, before = ['ffconcat version 1.0'], [], 0
for part in ('petday1', 'petday2', 'petday3', 'petday4'):
    rows = [l.split() for l in open(f'{out}/{part}/frames.txt')]
    for i, (n, t, scene) in enumerate(rows):
        t, nxt = float(t), float(rows[i + 1][1]) if i + 1 < len(rows) else float(t) + 0.04
        lines += [f"file '{part}/f{int(n):05d}.png'", f'duration {nxt - t:.4f}']
        if not marks or marks[-1][1] != float(scene): marks.append([before + t, float(scene)])
    before += float(rows[-1][1]) + 0.04
stamp = lambda s: f'{int(s // 3600):02d}:{int(s % 3600 // 60):02d}:{s % 60:06.3f}'.replace('.', ',')
open(f'{out}/film.txt', 'w').write('\n'.join(lines))
with open(f'{out}/film.srt', 'w') as f:
    for i, (t, scene) in enumerate(marks):
        end = marks[i + 1][0] if i + 1 < len(marks) else before
        f.write(f'{i + 1}\n{stamp(t)} --> {stamp(end)}\n{says[scene]}\n\n')
PY
cd "$out"; ffmpeg -v error -y -f concat -i film.txt -vf "fps=30,scale=1600:900:flags=lanczos,subtitles=film.srt:force_style='FontName=Inter,FontSize=15,Outline=0,Shadow=0,BorderStyle=1,MarginV=14'" \
    -c:v libx264 -crf 18 -preset fast -pix_fmt yuv420p -movflags +faststart "$film"
