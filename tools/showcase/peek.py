#!/usr/bin/env python3
"""A sheet of a GIF's frames, to look at the result.  usage: peek.py <gif> <out.png> [count=12] [cols=3]"""
import sys
from PIL import Image, ImageDraw, ImageSequence
gif, out = sys.argv[1:3]
count = int(sys.argv[3]) if len(sys.argv) > 3 else 12
cols = int(sys.argv[4]) if len(sys.argv) > 4 else 3
frames = [f.convert('RGB') for f in ImageSequence.Iterator(Image.open(gif))]
pick = [frames[round(i * (len(frames) - 1) / max(1, count - 1))] for i in range(count)]
w, h = pick[0].size
sheet = Image.new('RGB', (w * cols, h * ((count + cols - 1) // cols)))
for i, f in enumerate(pick):
    sheet.paste(f, ((i % cols) * w, (i // cols) * h))
    ImageDraw.Draw(sheet).text(((i % cols) * w + 4, (i // cols) * h + 2), str(frames.index(f)), fill=(255, 60, 60))
sheet.save(out)
print(len(frames), 'frames')
