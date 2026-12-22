#!/usr/bin/env python3
"""compare.py <before dir> <after dir> [limit %]: per screenshot, the share of pixels that changed visibly.
Live parts (clock, stats, rain, spinner) differ between any two runs, so each shot gets a limit, and a diff
image (changed pixels in red over a dimmed copy) is written next to the after shot for a look by eye."""
import sys
from pathlib import Path
from PIL import Image, ImageChops

before, after = Path(sys.argv[1]), Path(sys.argv[2])
LIMIT = float(sys.argv[3]) if len(sys.argv) > 3 else 4.0
worst = 0.0
for a in sorted(before.glob('*.png')):
    b = after / a.name
    if not b.exists():
        print(f'{a.name}: MISSING in after'); worst = 100.0; continue
    x, y = Image.open(a).convert('RGB'), Image.open(b).convert('RGB')
    if x.size != y.size:
        print(f'{a.name}: size {x.size} vs {y.size}'); worst = 100.0; continue
    diff = ImageChops.difference(x, y).convert('L').point(lambda v: 255 if v > 24 else 0)
    share = 100.0 * sum(diff.histogram()[255:]) / (x.size[0] * x.size[1])
    worst = max(worst, share)
    red = Image.new('RGB', x.size, (255, 0, 0))
    Image.composite(red, y.point(lambda v: v // 3), diff).save(after / f'diff-{a.name}')
    print(f'{a.name}: {share:.2f}% changed')
print(f'worst {worst:.2f}% (limit {LIMIT}%)')
sys.exit(0 if worst <= LIMIT else 1)
