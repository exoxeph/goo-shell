#!/usr/bin/env python3
"""Turns the showcase frame sequences (tests/shot@test/showcase.js) into README GIFs, with Pillow only.

Effects: Ken-Burns zooms and pans with ease-in-out, a floating angled screen (perspective tilt, rounded corners, soft
shadow on a dark gradient), cross-fades between steps, and lower-third caption pills.

A recipe (tools/showcase/recipes.py) is a list of GIFs; a GIF is a list of segments. Boxes are in the shell's logical
pixels (1920x1200 for the 3840x2400 frames at scale 2).

    python3 -I tools/showcase/edit.py <runs folder> <output folder> [gif name ...]
"""
import math
import os
import random
import sys
from functools import lru_cache

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

SCALE = 2                      # physical pixels per logical pixel in the frames
SCREEN = (1920, 1200)          # logical screen size
FONT_PATHS = [
    os.path.expanduser('~/.local/share/fonts/isle/InterVariable.ttf'),
    '/usr/share/fonts/truetype/inter-zorin-os/Inter-SemiBold.ttf',
    '/usr/share/fonts/truetype/inter-zorin-os/Inter-Medium.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
]
FONT_BOLD = ['/usr/share/fonts/truetype/inter-zorin-os/Inter-SemiBold.ttf'] + FONT_PATHS


def font(size, bold=False):
    for path in (FONT_BOLD if bold else FONT_PATHS):
        if os.path.exists(path):
            f = ImageFont.truetype(path, size)
            if 'Variable' in path:
                try:
                    f.set_variation_by_name('Medium')
                except Exception:
                    pass
            return f
    return ImageFont.load_default()


def ease(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t) if t < 1 else 1.0


def ease_io(t):
    """A softer ease-in-out (cosine)."""
    t = max(0.0, min(1.0, t))
    return 0.5 - 0.5 * math.cos(math.pi * t)


# ── frames ───────────────────────────────────────────────────────────────────
class Clip:
    """One clip's frames: (path, show-time ms). even=fps spaces frames evenly (stepped goo)."""

    def __init__(self, runs, run, clip, even=None):
        self.name = f'{run}/{clip}'
        self._args = (runs, run, clip, even)
        self._paths = None

    def _load(self):
        if self._paths is not None:
            return
        runs, run, clip, even = self._args
        folder = os.path.join(runs, run)
        rows = []
        with open(os.path.join(folder, 'frames.txt')) as f:
            for line in f:
                c, n, t = line.split()
                if c == clip:
                    rows.append((int(n), float(t)))
        if not rows:
            raise SystemExit(f'no frames for {self.name}')
        rows.sort()
        t0 = rows[0][1]
        self._paths = [os.path.join(folder, f'{clip}-{n:04d}.png') for n, _ in rows]
        self._times = [i * 1000.0 / even for i in range(len(rows))] if even else [t - t0 for _, t in rows]

    @property
    def paths(self):
        self._load()
        return self._paths

    @property
    def times(self):
        self._load()
        return self._times

    @property
    def duration(self):
        return self.times[-1]

    def t(self, n):
        """The clip time of frame n."""
        return self.times[n]

    def at(self, ms):
        """The frame shown at `ms` (the last one at or before it)."""
        lo, hi = 0, len(self.times) - 1
        if ms <= 0:
            return self.paths[0]
        while lo < hi:
            mid = (lo + hi + 1) // 2
            if self.times[mid] <= ms:
                lo = mid
            else:
                hi = mid - 1
        return self.paths[lo]


@lru_cache(maxsize=24)
def load(path):
    return Image.open(path).convert('RGB')


def crop(path, box, size):
    """box = (x, y, w, h) in logical px; returns the region resized to size."""
    x, y, w, h = box
    im = load(path)
    region = (x * SCALE, y * SCALE, (x + w) * SCALE, (y + h) * SCALE)
    return im.resize(size, Image.LANCZOS, box=region, reducing_gap=3.0)


def lerp_box(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(4))


def fit_box(box, aspect):
    """Grows box (around its centre) to the output aspect, kept on screen."""
    x, y, w, h = box
    cx, cy = x + w / 2, y + h / 2
    if w / h < aspect:
        w = h * aspect
    else:
        h = w / aspect
    w, h = min(w, SCREEN[0]), min(h, SCREEN[1])
    if w / h < aspect - 1e-6:
        h = w / aspect
    elif w / h > aspect + 1e-6:
        w = h * aspect
    x = min(max(cx - w / 2, 0), SCREEN[0] - w)
    y = min(max(cy - h / 2, 0), SCREEN[1] - h)
    return (x, y, w, h)


FULL = (0, 0, 1920, 1200)


# ── the angled screen ────────────────────────────────────────────────────────
def solve(a, b):
    """Gaussian elimination for the 8x8 perspective system."""
    n = len(b)
    m = [row[:] + [b[i]] for i, row in enumerate(a)]
    for col in range(n):
        pivot = max(range(col, n), key=lambda r: abs(m[r][col]))
        m[col], m[pivot] = m[pivot], m[col]
        for r in range(n):
            if r != col:
                f = m[r][col] / m[col][col]
                for c in range(col, n + 1):
                    m[r][c] -= f * m[col][c]
    return [m[i][n] / m[i][i] for i in range(n)]


def perspective(dst, src):
    """Coefficients mapping output points dst[i] to input points src[i] (for Image.transform)."""
    a, b = [], []
    for (x, y), (u, v) in zip(dst, src):
        a.append([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.append(u)
        a.append([0, 0, 0, x, y, 1, -v * x, -v * y]); b.append(v)
    return solve(a, b)


class Stage:
    """A dark product-shot background with a tilted screen floating on it."""

    def __init__(self, size, screen, tilt=1.0, seed=7):
        self.size = W, H = size
        self.screen = sw, sh = screen
        # the screen's corners on the canvas: a slight turn to the left and a lean back
        cx, cy = W / 2, H / 2 - H * 0.015
        hw, hh = sw / 2, sh / 2
        k = 0.055 * tilt    # how much nearer the right edge is
        lean = 0.04 * tilt
        self.quad = [
            (cx - hw * (1 - k) + W * 0.01 * tilt, cy - hh * (1 - k) + H * lean * 0.5),
            (cx + hw * (1 + k) + W * 0.01 * tilt, cy - hh * (1 + k) + H * lean * 0.2),
            (cx + hw * (1 + k) - W * 0.012 * tilt, cy + hh * (1 + k) - H * lean * 0.3),
            (cx - hw * (1 - k) - W * 0.012 * tilt, cy + hh * (1 - k) - H * lean * 0.1),
        ]
        self.ss = 2   # supersampling for smooth edges
        big = [(x * self.ss, y * self.ss) for x, y in self.quad]
        self.coeffs = perspective(big, [(0, 0), (sw, 0), (sw, sh), (0, sh)])
        radius = max(6, sw // 48)
        mask = Image.new('L', screen, 0)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, sw - 1, sh - 1), radius, fill=255)
        self.flat_mask = mask
        self.mask = self._warp(mask, Image.BILINEAR)
        # a thin light rim, like a glass edge
        rim = Image.new('L', screen, 0)
        ImageDraw.Draw(rim).rounded_rectangle((0, 0, sw - 1, sh - 1), radius, outline=255, width=2)
        self.rim = self._warp(rim, Image.BILINEAR).point(lambda v: v * 0.35)
        self.background = self._background(seed)

    def _warp(self, im, resample):
        big = im.transform((self.size[0] * self.ss, self.size[1] * self.ss), Image.PERSPECTIVE, self.coeffs,
                           resample)
        return big.resize(self.size, Image.LANCZOS)

    def _background_plain(self):
        return self._plain

    def _background(self, seed):
        W, H = self.size
        bg = Image.new('RGB', (W, H))
        px = bg.load()
        rnd = random.Random(seed)
        for y in range(H):
            for x in range(W):
                # two soft glows (violet top-left, teal bottom-right) on near-black
                d1 = math.hypot((x - W * 0.25) / W, (y - H * 0.2) / H)
                d2 = math.hypot((x - W * 0.8) / W, (y - H * 0.85) / H)
                g1 = max(0.0, 1 - d1 / 0.75) ** 2
                g2 = max(0.0, 1 - d2 / 0.7) ** 2
                n = rnd.uniform(-2.2, 2.2)
                r = 9 + 34 * g1 + 4 * g2 + n
                g = 9 + 14 * g1 + 26 * g2 + n
                b = 14 + 52 * g1 + 30 * g2 + n
                px[x, y] = (int(r), int(g), int(b))
        self._plain = bg.copy()
        # the shadow under the screen
        shadow = self.mask.filter(ImageFilter.GaussianBlur(W * 0.03))
        shadow = ImageChops.offset(shadow, 0, int(H * 0.035)).point(lambda v: int(v * 0.85))
        black = Image.new('RGB', (W, H), (0, 0, 0))
        bg = Image.composite(black, bg, shadow)
        return bg

    def compose(self, content):
        """content: an image of the screen size; returns the full canvas."""
        warped = self._warp(content, Image.BICUBIC)
        out = Image.composite(warped, self.background, self.mask)
        white = Image.new('RGB', self.size, (190, 190, 215))
        return Image.composite(white, out, self.rim)


@lru_cache(maxsize=8)
def stage_for(size, screen, tilt):
    return Stage(size, screen, tilt)


def rounded(content, radius, bg=(8, 8, 12)):
    mask = Image.new('L', content.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, content.size[0] - 1, content.size[1] - 1), radius, fill=255)
    return Image.composite(content, Image.new('RGB', content.size, bg), mask)


# ── captions ─────────────────────────────────────────────────────────────────
def caption(im, text, alpha=1.0, title=None, top=False):
    """A lower-third pill: an accent dot, an optional bold title, then the text."""
    if not text or alpha <= 0.01:
        return im
    W, H = im.size
    s = W / 960
    f = font(int(17 * s))
    fb = font(int(17 * s), bold=True)
    draw = ImageDraw.Draw(im)
    tw = draw.textlength(text, font=f)
    bw = draw.textlength(title + '  ', font=fb) if title else 0
    pad, dot = 18 * s, 9 * s
    w = int(pad * 2 + dot + 10 * s + bw + tw)
    h = int(40 * s)
    x = int((W - w) / 2)
    y = int(22 * s) if top else int(H - h - 22 * s)
    layer = im.copy()
    d = ImageDraw.Draw(layer)
    d.rounded_rectangle((x, y, x + w, y + h), h // 2, fill=(14, 14, 18), outline=(58, 58, 70), width=max(1, int(s)))
    cx, cy = x + pad + dot / 2, y + h / 2
    d.ellipse((cx - dot / 2, cy - dot / 2, cx + dot / 2, cy + dot / 2), fill=(138, 214, 255))
    tx = x + pad + dot + 10 * s
    if title:
        d.text((tx, cy), title, font=fb, fill=(255, 255, 255), anchor='lm')
        tx += bw
    d.text((tx, cy), text, font=f, fill=(225, 225, 235), anchor='lm')
    return Image.blend(im, layer, alpha) if alpha < 0.999 else layer


# ── segments ─────────────────────────────────────────────────────────────────
class Seg:
    """A stretch of one clip.

    start/end: ms of the clip's own timeline (end None = the end); speed: playback speed; hold: ms to stay on the
    last frame; box/box_to: the region shown, moving with ease from box to box_to over the segment (move=(a, b)
    limits the move to that fraction of the segment); angled: on the tilted screen; caption/title: the pill."""

    def __init__(self, clip, start=0, end=None, speed=1.0, hold=0, box=FULL, box_to=None, move=(0, 1),
                 angled=False, caption=None, title=None, xfade=240, tilt=1.0, still=None, dur=None, card=False):
        self.clip, self.start, self.end, self.speed, self.hold = clip, start, end, speed, hold
        self.box, self.box_to, self.move = box, box_to, move
        self.angled, self.caption, self.title, self.xfade, self.tilt = angled, caption, title, xfade, tilt
        self.still, self.dur, self.card = still, dur, card

    def frames(self, fps):
        """(path, box) for each output frame."""
        out = []
        if self.still is not None:
            n = max(1, round((self.dur or 1000) * fps / 1000))
            times = [None] * n
        else:
            end = self.clip.duration if self.end is None else min(self.end, self.clip.duration)
            span = max(0.0, end - self.start)
            n = max(1, int(span / self.speed * fps / 1000) + 1)
            times = [self.start + i * 1000 / fps * self.speed for i in range(n)]
            times += [end] * round(self.hold * fps / 1000)
        total = len(times)
        for i, t in enumerate(times):
            path = self.clip.paths[self.still] if self.still is not None else self.clip.at(t)
            if self.box_to:
                a, b = self.move
                p = (i / max(1, total - 1) - a) / max(1e-6, b - a)
                box = lerp_box(self.box, self.box_to, ease_io(p))
            else:
                box = self.box
            out.append((path, box))
        return out


@lru_cache(maxsize=4)
def card_backdrop(size, rect):
    """The gradient background with a soft shadow under a card at rect (x, y, w, h)."""
    W, H = size
    bg = stage_for(size, (int(W * 0.8) // 2 * 2, int(W * 0.8 * 10 / 16) // 2 * 2), 1.0)._background_plain()
    x, y, w, h = rect
    mask = Image.new('L', size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((x, y + H * 0.03, x + w, y + h + H * 0.03), int(W * 0.03), fill=210)
    mask = mask.filter(ImageFilter.GaussianBlur(W * 0.025))
    return Image.composite(Image.new('RGB', size, (0, 0, 0)), bg, mask)


def render_card(path, box, size, radius=30):
    """The region box, at its own shape, floating on the backdrop (for desktop cards and popups)."""
    W, H = size
    bw, bh = box[2], box[3]
    scale = min(H * 0.84 / bh, W * 0.9 / bw)
    w, h = int(bw * scale), int(bh * scale)
    x, y = (W - w) // 2, int((H - h) / 2 - H * 0.04)
    content = crop(path, box, (w, h))
    out = card_backdrop(size, (x, y, w, h)).copy()
    mask = Image.new('L', (w, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, w - 1, h - 1), max(6, int(radius * scale)), fill=255)
    out.paste(content, (x, y), mask)
    return out


def render_frame(path, box, seg, size):
    W, H = size
    if seg.card:
        return render_card(path, box, size)
    if seg.angled:
        sw = int(W * 0.80) // 2 * 2
        sh = int(sw * 10 / 16) // 2 * 2
        st = stage_for(size, (sw, sh), seg.tilt)
        content = crop(path, fit_box(box, sw / sh), (sw, sh))
        return st.compose(content)
    content = crop(path, fit_box(box, W / H), (W, H))
    return content


def build(gif, runs, out_dir):
    name, segs = gif['name'], gif['segments']
    size = gif.get('size', (960, 600))
    fps = gif.get('fps', 20)
    frames = []
    caps = []
    boundaries = []
    for k, seg in enumerate(segs):
        rendered = [render_frame(p, b, seg, size) for p, b in seg.frames(fps)]
        if frames and seg.xfade:
            n = min(len(rendered), len(frames), max(1, round(seg.xfade * fps / 1000)))
            # cross-fade: the last n frames of what came before blend into the first n of this one
            for i in range(n):
                a = (i + 1) / (n + 1)
                frames[-n + i] = Image.blend(frames[-n + i], rendered[i], ease(a))
            rendered = rendered[n:]
            caps_tail = caps[-n:]
            for i in range(n):
                prev_text = caps_tail[i]
                caps[-n + i] = (prev_text[0], prev_text[1], prev_text[2], seg)
        boundaries.append(len(frames))
        for r in rendered:
            frames.append(r)
            caps.append((seg.caption, seg.title, None, None))
    # captions: fade each one in and out over its run of frames
    fade = max(1, round(0.25 * fps))
    i = 0
    while i < len(frames):
        text, title = caps[i][0], caps[i][1]
        j = i
        while j < len(frames) and (caps[j][0], caps[j][1]) == (text, title):
            j += 1
        if text:
            prev_same = i > 0
            for f in range(i, j):
                a = min(1.0, (f - i + 1) / fade, (j - f) / fade) if j - i > 2 * fade else 1.0
                # a caption that continues straight into another does not fade to nothing in between
                if f - i < fade and i > 0 and caps[i - 1][0]:
                    a = max(a, 0.0)
                frames[f] = caption(frames[f], text, a, title, gif.get('caption_top', False))
        i = j
    return write_gif(frames, os.path.join(out_dir, name), fps, gif.get('colors', 255))


def write_gif(frames, path, fps, colors=255):
    # one palette for the whole GIF, from a sample of its frames (no dithering: keeps frame deltas small)
    step = max(1, len(frames) // 24)
    sample = frames[::step]
    w, h = sample[0].size
    sheet = Image.new('RGB', (w, h * len(sample)))
    for i, f in enumerate(sample):
        sheet.paste(f, (0, i * h))
    pal = sheet.quantize(colors=colors, method=Image.Quantize.FASTOCTREE)
    q = [f.quantize(palette=pal, dither=Image.Dither.NONE) for f in frames]
    q[0].save(path, save_all=True, append_images=q[1:], duration=round(1000 / fps), loop=0, optimize=False,
              disposal=1)
    size = os.path.getsize(path)
    print(f'{os.path.basename(path)}: {len(frames)} frames, {size / 1e6:.2f} MB')
    return size


def main():
    runs, out = sys.argv[1], sys.argv[2]
    only = set(sys.argv[3:])
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import recipes
    os.makedirs(out, exist_ok=True)
    left = set(only)
    for gif in recipes.gifs(runs):
        if only and gif['name'] not in only and gif['name'].split('.')[0] not in only:
            continue
        build(gif, runs, out)
        left -= {gif['name'], gif['name'].split('.')[0]}
        # the rest need their own scenes' frames: stop once the ones asked for are made
        if only and not left:
            break


if __name__ == '__main__':
    main()
