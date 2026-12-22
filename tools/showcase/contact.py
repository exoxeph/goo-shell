#!/usr/bin/env python3
"""A contact sheet of a clip, for checking frames (and privacy) at a glance.
usage: contact.py <run folder> <clip> <out.jpg> [every=4] [box=x,y,w,h logical] [cols=4]"""
import os
import sys
from PIL import Image, ImageDraw

run, clip, out = sys.argv[1:4]
every = int(sys.argv[4]) if len(sys.argv) > 4 else 4
box = tuple(int(v) * 2 for v in sys.argv[5].split(',')) if len(sys.argv) > 5 and sys.argv[5] != '-' else None
cols = int(sys.argv[6]) if len(sys.argv) > 6 else 4
files = sorted(f for f in os.listdir(run) if f.startswith(clip + '-') and f.endswith('.png'))[::every]
thumbs = []
for f in files:
    im = Image.open(os.path.join(run, f)).convert('RGB')
    if box:
        im = im.crop((box[0], box[1], box[0] + box[2], box[1] + box[3]))
    im.thumbnail((480, 480))
    ImageDraw.Draw(im).text((6, 4), f[len(clip) + 1:-4], fill=(255, 80, 80))
    thumbs.append(im)
w, h = thumbs[0].size
rows = (len(thumbs) + cols - 1) // cols
sheet = Image.new('RGB', (w * cols, h * rows), (40, 40, 40))
for i, t in enumerate(thumbs):
    sheet.paste(t, ((i % cols) * w, (i // cols) * h))
sheet.save(out, quality=85)
print(out, len(thumbs), sheet.size)
