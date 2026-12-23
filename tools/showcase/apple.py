#!/usr/bin/env python3
"""Apple-style showcase cuts of the filmed scenes (tests/shot@test/showcase.js frames), with Pillow only.

A black stage with a soft accent glow; the screen sits in a dark laptop; one continuous camera rises, pushes in and
dives into the screen until one region of the UI fills the frame (the rest of the screen dims around it). Headlines
in Inter ExtraBold with a white-to-accent gradient, a small-caps eyebrow, a grey subline. Dips to black between
chapters.

    python3 -I tools/showcase/apple.py gifs <runs folder> <output folder> [name ...]
    python3 -I tools/showcase/apple.py film <runs folder> <output folder>

World units are the screen's logical pixels (1920x1200); the camera maps them to the output canvas.
"""
import math
import os
import sys
from dataclasses import dataclass, field
from functools import lru_cache

from PIL import Image, ImageDraw, ImageFilter, ImageFont

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from edit import Clip, SCALE, SCREEN, load, write_gif  # noqa: E402

INTER = '/usr/share/fonts/truetype/inter-zorin-os/Inter-{}.ttf'
GREY = (161, 161, 166)
ICE = (143, 216, 242)

# ── the laptop (world units) ────────────────────────────────────────────────
SW, SH = SCREEN
BEZEL, TOP_BEZEL = 46, 54
SIDE = 150                     # how far the base reaches past the lid on each side
BASE = 44                      # the base's visible thickness
LID = (-BEZEL, -TOP_BEZEL, SW + BEZEL, SH + TOP_BEZEL)
WORLD = (LID[0] - SIDE, LID[1], LID[2] + SIDE, LID[3] + BASE + 10)
LAPTOP_CENTRE = ((WORLD[0] + WORLD[2]) / 2, (WORLD[1] + WORLD[3]) / 2)


@lru_cache(maxsize=2)
def font(size, weight='ExtraBold'):
    path = INTER.format(weight)
    return ImageFont.truetype(path if os.path.exists(path) else INTER.format('Bold'), size)


def ease(t):
    t = max(0.0, min(1.0, t))
    return t * t * t * (t * (6 * t - 15) + 10)   # smootherstep


def ease_out(t):
    t = max(0.0, min(1.0, t))
    return 1 - (1 - t) ** 3


@lru_cache(maxsize=1)
def laptop_sprite():
    """The laptop at world scale 1, as RGBA with a clear rounded hole where the screen goes. Drawn at 2x and reduced,
    so its edges are smooth."""
    k = 2
    ox, oy = -WORLD[0], -WORLD[1]
    w, h = WORLD[2] - WORLD[0], WORLD[3] - WORLD[1]
    im = Image.new('RGBA', (w * k, h * k), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    T = lambda x, y: ((x + ox) * k, (y + oy) * k)

    def rrect(box, r, **kw):
        (x0, y0), (x1, y1) = T(box[0], box[1]), T(box[2], box[3])
        d.rounded_rectangle((x0, y0, x1, y1), r * k, **kw)
    # base: a slab wider than the lid, lit along its top edge, darker underneath
    base = (WORLD[0], SH + TOP_BEZEL - 4, WORLD[2], SH + TOP_BEZEL + BASE)
    for i in range(BASE + 4):
        f = i / (BASE + 4)
        c = int(58 - 40 * f)
        y = base[1] + i
        inset = max(0, (i - BASE * 0.6)) * 2.2
        d.line([T(base[0] + inset + 18, y), T(base[2] - inset - 18, y)], fill=(c, c, c + 4, 255), width=k)
    d.line([T(base[0] + 20, base[1] + 1), T(base[2] - 20, base[1] + 1)], fill=(150, 150, 158, 255), width=2 * k)
    # the front lip notch where the lid opens
    rrect((SW / 2 - 190, base[1] + 2, SW / 2 + 190, base[1] + 16), 8, fill=(22, 22, 25, 255))
    # lid: a thin aluminium rim around a black bezel
    rrect(LID, 64, fill=(70, 70, 76, 255))
    rrect((LID[0] + 4, LID[1] + 4, LID[2] - 4, LID[3] - 4), 60, fill=(6, 6, 8, 255))
    # camera housing
    rrect((SW / 2 - 110, -TOP_BEZEL + 4, SW / 2 + 110, -6), 14, fill=(0, 0, 0, 255))
    cx, cy = T(SW / 2, -TOP_BEZEL / 2 - 2)
    d.ellipse((cx - 5 * k, cy - 5 * k, cx + 5 * k, cy + 5 * k), fill=(24, 28, 40, 255))
    # the screen hole
    hole = Image.new('L', im.size, 0)
    (x0, y0), (x1, y1) = T(0, 0), T(SW, SH)
    ImageDraw.Draw(hole).rounded_rectangle((x0, y0, x1, y1), 18 * k, fill=255)
    alpha = im.getchannel('A')
    alpha.paste(0, mask=hole)
    im.putalpha(alpha)
    return im.resize((w, h), Image.LANCZOS)


@lru_cache(maxsize=1)
def shadow_sprite():
    im = Image.new('L', (1000, 200), 0)
    ImageDraw.Draw(im).ellipse((80, 70, 920, 130), fill=210)
    return im.filter(ImageFilter.GaussianBlur(28))


@lru_cache(maxsize=24)
def stage(size, accent, glow=True):
    """Black, with a soft accent glow behind where the product sits (the film; a GIF's 256 colours would band it)."""
    W, H = size
    bg = Image.new('RGB', size, (0, 0, 0))
    if not glow:
        return bg
    glow = Image.radial_gradient('L').resize((int(W * 1.1), int(H * 1.2)), Image.BILINEAR)
    glow = glow.point(lambda v: int(max(0, 255 - v * 1.35) * 0.34))
    tint = Image.new('RGB', glow.size, accent)
    bg.paste(tint, (int((W - glow.width) / 2), int(H * 0.18)), glow)
    return bg


# ── the camera ───────────────────────────────────────────────────────────────
@dataclass
class Cam:
    """World point `c` shown at canvas fraction `p` (x, y of the canvas size), at `scale` canvas px per world unit
    (a fraction of the canvas width per world unit)."""
    c: tuple
    p: tuple
    scale: float


def device(size, text=True, zoom=1.0, lift=0.0):
    """The whole laptop, below the headline (text) or centred."""
    W, H = size
    # with type: between the headline (to 19% of the height) and the subline (from 86%)
    usable = 0.64 if text else 0.86
    s = min(W * 0.84 / (WORLD[2] - WORLD[0]), H * usable / (WORLD[3] - WORLD[1])) * zoom
    py = (0.525 if text else 0.52) + lift
    return Cam(LAPTOP_CENTRE, (0.5, py), s / W)


def region(size, box, text=True):
    """One region of the screen filling the frame, leaving room for the headline and the subline."""
    W, H = size
    x, y, w, h = box
    top, bottom = (0.2, 0.86) if text else (0.06, 0.94)
    rw, rh = W * 0.9, H * (bottom - top)
    s = min(rw / w, rh / h)
    return Cam((x + w / 2, y + h / 2), (0.5, (top + bottom) / 2), s / W)


def between(a, b, t):
    """A smooth camera move: scale in log space, the framed point and its place on the canvas linearly."""
    s = math.exp(math.log(a.scale) + (math.log(b.scale) - math.log(a.scale)) * t)
    lerp = lambda u, v: tuple(u[i] + (v[i] - u[i]) * t for i in range(2))
    return Cam(lerp(a.c, b.c), lerp(a.p, b.p), s)


def render(size, accent, cam, frame_path, focus=None, dim=0.0, glow=True):
    """One picture: the stage, the laptop's shadow, the screen content, the laptop, a dimmer around `focus`."""
    W, H = size
    s = cam.scale * W
    ox = cam.p[0] * W - cam.c[0] * s
    oy = cam.p[1] * H - cam.c[1] * s
    to = lambda x, y: (x * s + ox, y * s + oy)
    out = stage(size, accent, glow).copy()
    # shadow under the base
    sx0, sy0 = to(WORLD[0] + 60, WORLD[3] - 40)
    sx1, sy1 = to(WORLD[2] - 60, WORLD[3] + 80)
    if sx1 - sx0 > 4 and sx0 < W and sy0 < H:
        sh = shadow_sprite().resize((max(1, int(sx1 - sx0)), max(1, int(sy1 - sy0))), Image.BILINEAR)
        out.paste((0, 0, 0), (int(sx0), int(sy0)), sh)
    # the screen content: only the part that is on the canvas
    x0, y0 = to(0, 0)
    x1, y1 = to(SW, SH)
    cx0, cy0, cx1, cy1 = max(0, x0), max(0, y0), min(W, x1), min(H, y1)
    if frame_path and cx1 - cx0 >= 1 and cy1 - cy0 >= 1:
        wx0, wy0 = (cx0 - ox) / s, (cy0 - oy) / s
        wx1, wy1 = (cx1 - ox) / s, (cy1 - oy) / s
        dw, dh = int(round(cx1)) - int(round(cx0)), int(round(cy1)) - int(round(cy0))
        if dw > 0 and dh > 0:
            src = load(frame_path)
            part = src.resize((dw, dh), Image.LANCZOS, box=(wx0 * SCALE, wy0 * SCALE, wx1 * SCALE, wy1 * SCALE),
                              reducing_gap=3.0)
            if focus and dim > 0:
                shade = Image.new('L', part.size, int(255 * dim))
                fx, fy, fw, fh = focus
                a, b = to(fx, fy), to(fx + fw, fy + fh)
                ImageDraw.Draw(shade).rounded_rectangle(
                    (a[0] - cx0, a[1] - cy0, b[0] - cx0, b[1] - cy0), max(2, int(14 * s)), fill=0)
                part.paste((0, 0, 0), (0, 0), shade)
            out.paste(part, (int(round(cx0)), int(round(cy0))))
    # the laptop over it (its hole shows the screen)
    lx0, ly0 = to(WORLD[0], WORLD[1])
    lx1, ly1 = to(WORLD[2], WORLD[3])
    vx0, vy0, vx1, vy1 = max(0, lx0), max(0, ly0), min(W, lx1), min(H, ly1)
    if vx1 - vx0 >= 1 and vy1 - vy0 >= 1:
        spr = laptop_sprite()
        bx0, by0 = (vx0 - lx0) / s, (vy0 - ly0) / s
        bx1, by1 = (vx1 - lx0) / s, (vy1 - ly0) / s
        dw, dh = int(round(vx1)) - int(round(vx0)), int(round(vy1)) - int(round(vy0))
        if dw > 0 and dh > 0:
            piece = spr.resize((dw, dh), Image.BILINEAR if s > 0.9 else Image.LANCZOS, box=(bx0, by0, bx1, by1))
            out.paste(piece, (int(round(vx0)), int(round(vy0))), piece)
    return out


@lru_cache(maxsize=8)
def scrim(size):
    """Soft black bands behind the headline and the subline, so type never sits on busy footage."""
    W, H = size
    m = Image.new('L', (1, H), 0)
    for y in range(H):
        f = y / H
        top = max(0.0, 1 - f / 0.24) ** 1.6
        bottom = max(0.0, (f - 0.78) / 0.22) ** 1.3
        m.putpixel((0, y), int(250 * max(top, bottom)))
    return m.resize(size)


# ── type ─────────────────────────────────────────────────────────────────────
@lru_cache(maxsize=64)
def _gradient(width, height, accent):
    g = Image.linear_gradient('L').rotate(90).resize((width, height))   # 255 at the left
    white = Image.new('RGB', (width, height), (255, 255, 255))
    tint = Image.new('RGB', (width, height), tuple(int(c * 0.85 + 255 * 0.15) for c in accent))
    return Image.composite(white, tint, g)


def text(out, line, size, y, alpha=1.0, rise=0.0, weight='ExtraBold', colour=(255, 255, 255), accent=None,
         x=None, anchor='mt', tracking=0):
    """Draws `line` centred at y (or at x with `anchor`), fading in by `alpha` and rising by `rise` px."""
    if alpha <= 0 or not line:
        return
    f = font(size, weight)
    l, t, r, b = f.getbbox(line)
    w = r - l + tracking * len(line)
    h = b - t
    pad = 4
    mask = Image.new('L', (int(w) + 2 * pad, h + 2 * pad), 0)
    d = ImageDraw.Draw(mask)
    if tracking:
        cx = pad
        for ch in line:
            d.text((cx - l, pad - t), ch, font=f, fill=255)
            cx += f.getlength(ch) + tracking
    else:
        d.text((pad - l, pad - t), line, font=f, fill=255)
    if alpha < 1:
        mask = mask.point(lambda v: int(v * alpha))
    fill = _gradient(mask.width, mask.height, accent) if accent else Image.new('RGB', mask.size, colour)
    W = out.width
    px = (W - mask.width) / 2 if x is None else (x if anchor.startswith('l') else x - mask.width)
    out.paste(fill, (int(px), int(y + rise - pad)), mask)


# ── a cut: shots on one timeline ─────────────────────────────────────────────
@dataclass
class Shot:
    clip: Clip = None
    start: float = 0            # ms of the clip
    end: float = None           # None: start + dur * speed
    speed: float = 1.0
    still: int = None           # a frame index to hold instead of playing
    dur: float = None           # ms on screen (default: (end - start) / speed)
    cam: object = 'device'      # 'device', 'centre', or a screen box (x, y, w, h)
    cam_to: object = None
    move: tuple = (0.0, 1.0)    # the part of the shot the camera moves in
    sub: str = None             # the grey line under the picture
    dim: bool = True            # dim the screen around a box
    dip: bool = False           # dip to black into this shot
    lift: float = 0.0           # device shots: rise from below by this fraction of the height
    hold: float = 0             # extra ms on the last frame


@dataclass
class Cut:
    name: str
    eyebrow: str
    headline: str
    shots: list
    accent: tuple = ICE
    size: tuple = (1280, 720)
    fps: int = 30
    text: bool = True
    titles: list = field(default_factory=list)   # film: (from ms, to ms, lines) big centred type
    glow: bool = True    # WebP has the colours for a smooth glow (GIF banded it)


def shot_length(sh):
    if sh.dur is not None:
        return sh.dur + sh.hold
    end = sh.end if sh.end is not None else sh.clip.duration
    return (end - sh.start) / sh.speed + sh.hold


def cam_for(size, spec, text_on, lift=0.0):
    if spec == 'device':
        return device(size, text_on, lift=lift)
    if spec == 'low':
        return device(size, True, lift=lift)
    if isinstance(spec, tuple) and len(spec) == 3 and spec[0] == 'small':
        return device(size, True, zoom=spec[1], lift=spec[2])
    if spec == 'centre':
        return device(size, False, lift=lift)
    if isinstance(spec, tuple) and len(spec) == 2 and spec[0] == 'zoom':
        return device(size, text_on, zoom=spec[1])
    return region(size, spec, text_on)


def frames_of(cut):
    """Yields every picture of the cut."""
    size, fps = cut.size, cut.fps
    step = 1000.0 / fps
    total = sum(shot_length(s) for s in cut.shots)
    W, H = size
    t0 = 0.0
    prev_sub = None
    for i, sh in enumerate(cut.shots):
        length = shot_length(sh)
        n = max(1, int(round(length / step)))
        a = cam_for(size, sh.cam, cut.text, sh.lift)
        b = cam_for(size, sh.cam_to, cut.text) if sh.cam_to is not None else (
            cam_for(size, sh.cam, cut.text) if sh.lift else a)
        focus = sh.cam_to if isinstance(sh.cam_to, tuple) and len(sh.cam_to) == 4 else (
            sh.cam if isinstance(sh.cam, tuple) and len(sh.cam) == 4 else None)
        for k in range(n):
            local = k * step
            play = min(local, length - sh.hold)
            if sh.clip is None:
                path = None
            elif sh.still is not None:
                path = sh.clip.paths[min(sh.still, len(sh.clip.paths) - 1)]
            else:
                path = sh.clip.at(sh.start + play * sh.speed)
            m0, m1 = sh.move
            u = ease((local / max(1, length) - m0) / max(1e-6, m1 - m0))
            cam = between(a, b, u)
            # how dim the screen is around the focused box: follows how far the camera has dived
            dim = 0.0
            if sh.dim and focus:
                box_a = isinstance(sh.cam, tuple) and len(sh.cam) == 4
                box_b = isinstance(sh.cam_to, tuple) and len(sh.cam_to) == 4
                dive = 1.0 if (box_a and (box_b or sh.cam_to is None)) else (u if box_b else 1 - u)
                dim = 0.55 * dive
            # a shot without a clip is the bare stage (the film's opening lines)
            out = stage(size, cut.accent, cut.glow).copy() if sh.clip is None else render(size, cut.accent, cam, path, focus, dim, cut.glow)
            now = t0 + local
            # type, on soft scrims
            if cut.text or cut.titles:
                out.paste((0, 0, 0), (0, 0), scrim(size))
            if cut.text:
                fade = ease_out(now / 450)
                text(out, cut.eyebrow, max(11, int(H * 0.026)), H * 0.045, fade, 8 * (1 - fade), 'SemiBold',
                     colour=cut.accent, tracking=max(1, int(H * 0.004)))
                text(out, cut.headline, int(H * 0.072), H * 0.082, fade, 14 * (1 - fade), accent=cut.accent)
                if sh.sub:
                    sf = ease_out(local / 320) if sh.sub != prev_sub else 1.0
                    end_fade = 1.0
                    nxt = cut.shots[i + 1].sub if i + 1 < len(cut.shots) else None
                    if nxt != sh.sub and length - local < 200:
                        end_fade = max(0.0, (length - local) / 200)
                    text(out, sh.sub, int(H * 0.036), H * 0.905, sf * end_fade, 6 * (1 - sf), 'Medium', colour=GREY)
            for (fa, fb, lines) in cut.titles:
                if fa <= now < fb:
                    for ln in lines:
                        delay = ln.get('delay', 0)
                        ta = ease_out((now - fa - delay) / 500) * min(1.0, (fb - now) / 260)
                        text(out, ln['text'], int(H * ln['px']), H * ln['y'], ta,
                             H * 0.03 * (1 - ease_out((now - fa - delay) / 500)), ln.get('weight', 'ExtraBold'),
                             accent=cut.accent if ln.get('grad') else None, colour=ln.get('colour', (255, 255, 255)),
                             tracking=ln.get('tracking', 0))
            # dips: to black into a shot marked dip, and out at the very end
            black = 0.0
            if sh.dip and local < 260:
                black = 1 - local / 260
            if i > 0 and cut.shots[i - 1].dip is False and sh.dip is False and k == 0:
                pass
            if now > total - 300:
                black = max(black, (now - (total - 300)) / 300)
            if black > 0:
                out = Image.blend(out, Image.new('RGB', size, (0, 0, 0)), min(1.0, black))
            yield out
        prev_sub = sh.sub
        t0 += length


LIMIT = float(os.environ.get('APPLE_LIMIT', 8.0e6))   # bytes: a README animation stays under this


def write_webp(frames, path, fps, quality=78):
    """An animated WebP: full colour (no GIF banding), exact frame timing, a fraction of a GIF's size."""
    frames[0].save(path, save_all=True, append_images=frames[1:], duration=round(1000 / fps), loop=0,
                   quality=quality, method=3, minimize_size=False, allow_mixed=False)
    size = os.path.getsize(path)
    print(f'{os.path.basename(path)}: {len(frames)} frames at {fps} fps, quality {quality}, {size / 1e6:.2f} MB')
    return size


def gif(cut, out_dir):
    """Writes the cut as an animated WebP at its full frame rate; one that comes out over LIMIT is written again at a
    lower image quality, never at fewer frames, so the motion stays smooth."""
    frames = list(frames_of(cut))
    path = os.path.join(out_dir, cut.name)
    quality = 78
    size = write_webp(frames, path, cut.fps, quality)
    while size > LIMIT and quality > 50:
        quality -= 8
        size = write_webp(frames, path, cut.fps, quality)
    return size


def main():
    mode, runs, out = sys.argv[1], sys.argv[2], sys.argv[3]
    only = set(sys.argv[4:])
    os.makedirs(out, exist_ok=True)
    import apple_recipes
    def ready():
        # each cut is built when asked for; one whose scene is not filmed yet is skipped
        for make in apple_recipes.cuts(runs):
            try:
                yield make()
            except (SystemExit, FileNotFoundError) as e:
                print('skipped (not filmed yet):', e)
    if mode == 'gifs':
        for cut in ready():
            if only and cut.name not in only and cut.name.split('.')[0] not in only:
                continue
            gif(cut, out)
    elif mode == 'film':
        apple_recipes.film(runs, out)
    elif mode == 'still':
        # one picture per shot, to check a cut: apple.py still <runs> <out> <name> [ms ...]
        name = sys.argv[4]
        cut = next(c for c in ready() if c.name.split('.')[0] == name)
        frames = list(frames_of(cut))
        for ms in (sys.argv[5:] or [str(int(i * 1000 / cut.fps)) for i in range(0, len(frames), max(1, len(frames) // 8))]):
            frames[min(len(frames) - 1, int(int(ms) * cut.fps / 1000))].save(os.path.join(out, f'{name}-{ms}.png'))


if __name__ == '__main__':
    main()
