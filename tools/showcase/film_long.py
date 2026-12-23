#!/usr/bin/env python3
"""The one-minute Goo Shell launch film: 1920x1080 at 60 fps, 120 BPM (one beat = 30 frames), 120 beats = 60 s.

Plain Python + Pillow + ffmpeg. Every frame is a pure function of its number (frame_at), so frames render in any
order across processes. Source footage is sampled by show time and the two nearest source frames are blended by time
weight, so motion is continuous at 60 fps instead of repeating frames.

    python3 -I tools/showcase/film_long.py music <out dir>                 # the soundtrack only
    python3 -I tools/showcase/film_long.py still <runs> <out dir> <beat> [beat ...]
    python3 -I tools/showcase/film_long.py sheet <runs> <out dir> <first frame> [count]
    python3 -I tools/showcase/film_long.py film  <runs> <out dir> [workers]

Storyboard, copy and the beat grid: brag-output-long/brag-long-plan.md.
"""
import hashlib
import math
import os
import random
import struct
import subprocess
import sys
import wave
from functools import lru_cache

from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from edit import Clip, SCALE, SCREEN  # noqa: E402
import apple  # noqa: E402
from apple import (Cam, WORLD, SW, SH, LAPTOP_CENTRE, font, laptop_sprite, shadow_sprite, ease, ease_out,  # noqa: E402
                   between, GREY)

W, H = 1920, 1080
FPS = 60
BPM = 120
BEAT_F = FPS * 60 // BPM          # 30 frames a beat
BEATS = 120
TOTAL = BEATS * BEAT_F            # 3600 frames
BEAT = 60.0 / BPM                 # 0.5 s

# the wallpaper picker's swatches, one per chapter
ICE, LAV, AMBER, MINT, CORAL, LIME, PINK = ((143, 216, 242), (184, 156, 242), (242, 166, 90), (90, 209, 196),
                                            (255, 138, 101), (197, 225, 122), (242, 143, 181))


def fb(beat):
    """Frame number of a beat."""
    return int(round(beat * BEAT_F))


# ═════════════════════════════════════════════════════════════════════════════
# music: plain-Python synthesis on one 120 BPM grid counted from frame 0
# ═════════════════════════════════════════════════════════════════════════════
RATE = 44100
NOTE = lambda n: 440.0 * 2 ** ((n - 69) / 12)
# A minor: Am9 Fmaj7 C G6 (one chord a bar of 4 beats)
CHORDS = [[57, 60, 64, 67, 71], [53, 57, 60, 64, 67], [48, 52, 55, 60, 64], [55, 59, 62, 64, 67]]
ROOTS = [45, 41, 48, 43]
# sections, in beats
INTRO_END, VERSE_END, BUILD_END, DROP_END = 14, 62, 100, 110


def music(cuts, whooshes, seconds=BEATS * BEAT):
    n = int(round(seconds * RATE))
    L = [0.0] * n
    R = [0.0] * n
    rnd = random.Random(11)
    spb = BEAT * RATE                   # samples a beat

    def at(beat):
        return int(round(beat * spb))

    def add(i, v, pan=0.0):
        if 0 <= i < n:
            L[i] += v * (1 - pan) if pan > 0 else v
            R[i] += v * (1 + pan) if pan < 0 else v

    def energy(beat):
        """0..1 how full the arrangement is."""
        if beat < INTRO_END:
            return 0.35
        if beat < VERSE_END:
            return 0.6
        if beat < BUILD_END:
            return 0.6 + 0.4 * (beat - VERSE_END) / (BUILD_END - VERSE_END)
        if beat < DROP_END:
            return 1.0
        return 0.45

    # ── pad: detuned saws through a one-pole low-pass whose cutoff follows the energy; ducked by the kick ──
    pad = [0.0] * n
    padR = [0.0] * n
    for bar in range(BEATS // 4 + 1):
        notes = CHORDS[bar % 4]
        s0, s1 = at(bar * 4), min(n, at(bar * 4 + 4) + int(0.25 * RATE))
        for k, note in enumerate(notes):
            for side, detune in ((0, -0.08), (1, 0.08)):
                f = NOTE(note + detune)
                ph, lp = rnd.random(), 0.0
                buf = pad if side == 0 else padR
                for i in range(s0, s1):
                    t = (i - s0) / RATE
                    env = min(1.0, t / 0.08) * (1.0 if i < s1 - int(0.25 * RATE) else (s1 - i) / (0.25 * RATE))
                    ph += f / RATE
                    saw = 2 * (ph - math.floor(ph)) - 1
                    cut = 0.025 + 0.06 * energy(i / spb)
                    lp += cut * (saw - lp)
                    buf[i] += lp * env * 0.03
    # kick sidechain from the verse on (stronger in the drop)
    for i in range(n):
        b = i / spb
        g = 1.0
        if INTRO_END <= b < DROP_END:
            since = (b - math.floor(b)) * BEAT
            depth = 0.55 if b >= BUILD_END else 0.3
            g = 1 - depth * math.exp(-since * 9)
        L[i] += pad[i] * g
        R[i] += padR[i] * g
    del pad, padR

    # ── impacts: a sub drop plus a noise burst, on the hook, the reveal, the drop and the outro ──
    for b, gain in ((0, 1.0), (6, 0.8), (BUILD_END, 1.0), (DROP_END, 0.8)):
        s0 = at(b)
        ph = 0.0
        lp = 0.0
        for i in range(s0, min(n, s0 + int(1.6 * RATE))):
            t = (i - s0) / RATE
            ph += (34 + 70 * math.exp(-t * 6)) / RATE
            v = math.sin(2 * math.pi * ph) * math.exp(-t * 2.2) * 0.5
            lp += 0.08 * (rnd.uniform(-1, 1) - lp)
            v += lp * math.exp(-t * 5) * 0.35
            add(i, v * gain)

    # ── kick: four on the floor in the verse, build and drop ──
    for k in range(INTRO_END, DROP_END):
        s0 = at(k)
        ph = 0.0
        g = 0.32 if k >= BUILD_END else 0.26
        if VERSE_END + 30 <= k < BUILD_END:        # the snare roll takes over just before the drop
            continue
        for i in range(s0, min(n, s0 + int(0.32 * RATE))):
            t = (i - s0) / RATE
            ph += (46 + 110 * math.exp(-t * 32)) / RATE
            add(i, math.sin(2 * math.pi * ph) * math.exp(-t * 8) * g)

    # ── bass: eighth-note pulses on the chord root, a sine plus a soft second harmonic ──
    for e in range(INTRO_END * 2, DROP_END * 2):
        b = e / 2
        if VERSE_END + 30 <= b < BUILD_END:
            continue
        root = ROOTS[int(b // 4) % 4] - 12
        f = NOTE(root + (12 if (e % 4 == 3 and b >= VERSE_END) else 0))
        s0 = at(b)
        length = int(0.24 * RATE)
        g = 0.14 if b >= BUILD_END else 0.11
        for i in range(s0, min(n, s0 + length)):
            t = (i - s0) / RATE
            env = min(1, t * 300) * math.exp(-t * 7)
            add(i, (math.sin(2 * math.pi * f * t) + 0.3 * math.sin(4 * math.pi * f * t)) * env * g)

    # ── hats: off-beat noise from the verse; sixteenths in the build and drop ──
    for s in range(INTRO_END * 4, DROP_END * 4):
        b = s / 4
        off = s % 4 == 2
        if not off and b < VERSE_END:
            continue
        if not off and s % 2:
            g = 0.012
        else:
            g = 0.028 if off else 0.016
        s0 = at(b)
        hp, prev = 0.0, 0.0
        pan = 0.35 if s % 2 else -0.25
        decay = 55 if off else 90
        for i in range(s0, min(n, s0 + int(0.07 * RATE))):
            x = rnd.uniform(-1, 1)
            hp = 0.6 * (hp + x - prev)
            prev = x
            add(i, hp * math.exp(-(i - s0) / RATE * decay) * g, pan)

    # ── clap on 2 and 4 from beat 30 ──
    for k in range(30, DROP_END):
        if k % 2 == 0 or VERSE_END + 30 <= k < BUILD_END:
            continue
        s0 = at(k)
        bp, lp = 0.0, 0.0
        for i in range(s0, min(n, s0 + int(0.18 * RATE))):
            t = (i - s0) / RATE
            x = rnd.uniform(-1, 1)
            lp += 0.35 * (x - lp)
            bp = x - lp
            env = math.exp(-t * 22) * (1 if t > 0.02 or int(t * 1000) % 7 < 4 else 0.4)
            add(i, bp * env * 0.07)

    # ── snare roll into the drop: eighths, then sixteenths, rising ──
    for s in range((VERSE_END + 30) * 4, BUILD_END * 4):
        b = s / 4
        if b < BUILD_END - 4 and s % 2:
            continue
        rise = (b - (VERSE_END + 30)) / (BUILD_END - VERSE_END - 30)
        s0 = at(b)
        ph = 0.0
        for i in range(s0, min(n, s0 + int(0.1 * RATE))):
            t = (i - s0) / RATE
            ph += (190 + 120 * rise) / RATE
            v = (rnd.uniform(-1, 1) * 0.7 + math.sin(2 * math.pi * ph) * 0.3) * math.exp(-t * 30)
            add(i, v * (0.02 + 0.05 * rise))

    # ── riser: a noise sweep and a rising tone over the last 8 beats of the build ──
    s0, s1 = at(BUILD_END - 8), at(BUILD_END) - int(0.03 * RATE)
    lp, ph = 0.0, 0.0
    for i in range(s0, s1):
        u = (i - s0) / (s1 - s0)
        lp += (0.01 + 0.4 * u * u) * (rnd.uniform(-1, 1) - lp)
        ph += (NOTE(57) * (1 + 1.0 * u * u)) / RATE
        add(i, (lp * 0.09 + math.sin(2 * math.pi * ph) * 0.02) * u * u)

    # ── arp: plucked chord tones in eighths from the reveal; an octave doubling in the build and drop ──
    for e in range(12, DROP_END * 2 + 4):
        b = e / 2
        if VERSE_END + 30 <= b < BUILD_END:
            continue
        chord = CHORDS[int(b // 4) % 4]
        note = chord[[0, 2, 4, 1, 3, 2, 4, 1][e % 8]] + 12
        for octave, g, pan in ((0, 0.04, -0.3), (12, 0.022 if b >= VERSE_END else 0.0, 0.35)):
            if not g:
                continue
            f = NOTE(note + octave)
            s0 = at(b)
            for i in range(s0, min(n, s0 + int(0.35 * RATE))):
                t = (i - s0) / RATE
                v = math.sin(2 * math.pi * f * t + 0.8 * math.sin(2 * math.pi * f * 2 * t) * math.exp(-t * 12))
                add(i, v * min(1, t * 400) * math.exp(-t * 9) * g, pan)

    # ── lead stabs in the drop: a chord hit on the beat and the "and" of 2 ──
    for b in [BUILD_END + 4 * bar + o for bar in range(3) for o in (0, 1.5, 2.5)]:
        if b >= DROP_END:
            continue
        chord = CHORDS[int(b // 4) % 4]
        s0 = at(b)
        for note in chord[:4]:
            f = NOTE(note + 12)
            ph = rnd.random()
            lp = 0.0
            for i in range(s0, min(n, s0 + int(0.3 * RATE))):
                t = (i - s0) / RATE
                ph += f / RATE
                saw = 2 * (ph - math.floor(ph)) - 1
                lp += 0.25 * math.exp(-t * 6) * (saw - lp)
                add(i, lp * math.exp(-t * 7) * 0.035)

    # ── goo bloops on feature cuts (glides down onto A or E, in key), whooshes into chapter changes ──
    for j, b in enumerate(cuts):
        s0 = at(b)
        target = NOTE(57 if j % 2 == 0 else 64)
        ph = 0.0
        for i in range(s0, min(n, s0 + int(0.4 * RATE))):
            t = (i - s0) / RATE
            ph += target * (1 + 0.8 * math.exp(-t * 16)) / RATE
            add(i, math.sin(2 * math.pi * ph) * min(1, t * 120) * math.exp(-t * 8) * 0.07, 0.15 if j % 2 else -0.15)
    for b in whooshes:
        s1 = at(b)
        s0 = s1 - int(0.6 * RATE)
        lp = 0.0
        for i in range(max(0, s0), min(n, s1 + int(0.15 * RATE))):
            u = (i - s0) / (s1 - s0)
            env = u * u if u <= 1 else math.exp(-(u - 1) * 20)
            lp += (0.02 + 0.25 * min(1, u)) * (rnd.uniform(-1, 1) - lp)
            add(i, lp * env * 0.09)

    # ── shimmer into the outro and the final ring ──
    for j in range(24):
        b = DROP_END + j * 0.5
        s0 = at(b)
        f = NOTE(CHORDS[0][j % 5] + 24)
        for i in range(s0, min(n, s0 + int(0.8 * RATE))):
            t = (i - s0) / RATE
            add(i, math.sin(2 * math.pi * f * t) * math.exp(-t * 5) * 0.02, 0.4 if j % 2 else -0.4)

    # master: fade the last 1.5 beats, soft clip; loudness is set afterwards by ffmpeg loudnorm
    fade = int(1.5 * spb)
    peak = max(max(abs(v) for v in L), max(abs(v) for v in R)) or 1
    gain = 0.9 / peak
    k = math.tanh(1.3)
    for i in range(n):
        f = (n - i) / fade if i > n - fade else 1.0
        L[i] = math.tanh(L[i] * gain * 1.3) / k * f
        R[i] = math.tanh(R[i] * gain * 1.3) / k * f
    return L, R


def write_wav(L, R, path):
    with wave.open(path, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(RATE)
        buf = bytearray()
        for a, b in zip(L, R):
            buf += struct.pack('<hh', int(max(-1, min(1, a)) * 32000), int(max(-1, min(1, b)) * 32000))
        w.writeframes(bytes(buf))


def loudnorm(src, dst, target=-14.0):
    """Two-pass ffmpeg loudnorm to `target` LUFS, true peak -1.5 dB, linear."""
    import json
    r = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', src, '-af',
                        f'loudnorm=I={target}:TP=-2.0:LRA=11:print_format=json', '-f', 'null', '-'],
                       capture_output=True, text=True)
    txt = r.stderr[r.stderr.rindex('{'):r.stderr.rindex('}') + 1]
    m = json.loads(txt)
    af = (f"loudnorm=I={target}:TP=-2.0:LRA=11:measured_I={m['input_i']}:measured_TP={m['input_tp']}:"
          f"measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true")
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', src, '-af', af, '-ar', str(RATE), dst], check=True)


# ═════════════════════════════════════════════════════════════════════════════
# footage: clips sampled by show time, the two nearest frames blended
# ═════════════════════════════════════════════════════════════════════════════
class SClip(Clip):
    """A Clip whose frames are blended by time. Short runs (up to 2) of byte-identical frames in the real-time clips
    are stale captures, not holds: they are dropped so the motion is interpolated across them."""

    def _load(self):
        if self._paths is not None:
            return
        super()._load()
        self.raw = list(self._paths)     # every filmed frame, by its original number (for stills)
        if self._args[3]:        # evenly stepped: every frame is a real step
            return
        paths, n = self._paths, len(self._paths)
        keep = [0]
        i = 1
        while i < n:
            if same(paths[i], paths[keep[-1]]):
                j = i
                while j < n and same(paths[j], paths[keep[-1]]):
                    j += 1
                if j - i <= 2 and j < n:
                    i = j                 # stale repeats: interpolate across them
                    continue
                keep.extend(range(i, j))  # a real hold
                i = j
                continue
            keep.append(i)
            i += 1
        self._paths = [paths[k] for k in keep]
        self._times = [self._times[k] for k in keep]

    def around(self, ms):
        """(path a, path b, weight of b) for clip time ms."""
        ts = self.times
        if ms <= ts[0]:
            return self.paths[0], self.paths[0], 0.0
        if ms >= ts[-1]:
            return self.paths[-1], self.paths[-1], 0.0
        lo, hi = 0, len(ts) - 1
        while hi - lo > 1:
            mid = (lo + hi) // 2
            if ts[mid] <= ms:
                lo = mid
            else:
                hi = mid
        w = (ms - ts[lo]) / max(1e-6, ts[hi] - ts[lo])
        return self.paths[lo], self.paths[hi], w


@lru_cache(maxsize=4096)
def _digest(path):
    with open(path, 'rb') as f:
        return os.path.getsize(path), hashlib.md5(f.read()).hexdigest()


def same(a, b):
    if os.path.getsize(a) != os.path.getsize(b):
        return False
    return _digest(a) == _digest(b)


@lru_cache(maxsize=6)
def load(path):
    return Image.open(path).convert('RGB')


def sample(clip, ms, wbox, size, still=None):
    """The world box (x0, y0, x1, y1, logical px) of the clip at ms, resized to size; two frames blended."""
    if still is not None:
        clip._load()
        pa = pb = clip.raw[min(still, len(clip.raw) - 1)]
        w = 0.0
    else:
        pa, pb, w = clip.around(ms)
    box = tuple(v * SCALE for v in wbox)
    a = load(pa).resize(size, Image.LANCZOS, box=box, reducing_gap=3.0)
    if w > 0.004 and pb != pa:
        b = load(pb).resize(size, Image.LANCZOS, box=box, reducing_gap=3.0)
        a = Image.blend(a, b, w)
    return a


class Src:
    """What a shot plays: clip time (ms) as a piecewise-linear function of the shot's local seconds."""

    def __init__(self, clip, keys=None, still=None, steps=None):
        self.clip, self.keys, self.still, self.steps = clip, keys, still, steps

    def ms(self, sec):
        k = self.keys
        if not k:
            return 0
        if sec <= k[0][0]:
            return k[0][1]
        for (s0, m0), (s1, m1) in zip(k, k[1:]):
            if sec <= s1:
                return m0 + (m1 - m0) * (sec - s0) / max(1e-6, s1 - s0)
        return k[-1][1]

    def grab(self, sec, wbox, size):
        if self.steps:      # [(from sec, frame index), ...]: quick 0.2 s dissolves, like a live readout updating
            past = [(t, i) for t, i in self.steps if sec >= t] or [self.steps[0]]
            cur = sample(self.clip, 0, wbox, size, past[-1][1])
            k = (sec - past[-1][0]) / XF
            if len(past) > 1 and k < 1:
                prev = sample(self.clip, 0, wbox, size, past[-2][1])
                cur = Image.blend(prev, cur, ease(k))
            return cur
        return sample(self.clip, self.ms(sec), wbox, size, self.still)


XF = 0.2    # seconds a switch between stills dissolves over


class Seq:
    """Several sources one after another: [(from sec, src, offset sec)], each seeing its own local time."""

    def __init__(self, parts):
        self.parts = parts

    def grab(self, sec, wbox, size):
        past = [p for p in self.parts if sec >= p[0]] or [self.parts[0]]
        cur = past[-1]
        im = cur[1].grab(sec - cur[0], wbox, size)
        k = (sec - cur[0]) / XF
        if len(past) > 1 and k < 1:
            prev = past[-2]
            im = Image.blend(prev[1].grab(sec - prev[0], wbox, size), im, ease(k))
        return im


def play(clip, ms0, ms1, dur, lead=0.0):
    """Plays clip ms0..ms1 over dur seconds (after holding the first frame for `lead` s)."""
    return Src(clip, [(lead, ms0), (dur, ms1)])


def still(clip, idx):
    return Src(clip, None, idx)


# ═════════════════════════════════════════════════════════════════════════════
# pictures
# ═════════════════════════════════════════════════════════════════════════════
@lru_cache(maxsize=16)
def stage(accent, strength=1.0):
    bg = Image.new('RGB', (W, H), (0, 0, 0))
    glow = Image.radial_gradient('L').resize((int(W * 1.15), int(H * 1.3)), Image.BILINEAR)
    glow = glow.point(lambda v: int(max(0, 255 - v * 1.35) * 0.36 * strength))
    bg.paste(Image.new('RGB', glow.size, accent), (int((W - glow.width) / 2), int(H * 0.12)), glow)
    return bg


def device_cam(text=True, zoom=1.0, lift=0.0, py=None):
    usable = 0.64 if text else 0.86
    s = min(W * 0.84 / (WORLD[2] - WORLD[0]), H * usable / (WORLD[3] - WORLD[1])) * zoom
    return Cam(LAPTOP_CENTRE, (0.5, (py if py is not None else (0.56 if text else 0.52)) + lift), s / W)


def region_cam(box, top=0.22, bottom=0.97, fill=0.92):
    x, y, w, h = box
    rw, rh = W * fill, H * (bottom - top)
    s = min(rw / w, rh / h)
    return Cam((x + w / 2, y + h / 2), (0.5, (top + bottom) / 2), s / W)


def cam_of(spec):
    if isinstance(spec, Cam):
        return spec
    if spec == 'device':
        return device_cam()
    if spec == 'centre':
        return device_cam(False)
    if isinstance(spec, tuple) and spec[0] == 'device':     # ('device', zoom, lift[, py])
        return device_cam(True, spec[1], spec[2], spec[3] if len(spec) > 3 else None)
    if isinstance(spec, tuple) and spec[0] == 'full':       # a box filling the whole frame
        return region_cam(spec[1], 0.0, 1.0, 1.0)
    return region_cam(spec)


def render_device(accent, cam, src, sec, focus=None, dim=0.0, glow=1.0):
    """The stage, the laptop's shadow, the screen content, the laptop, a dimmer around `focus`. The screen and the
    laptop are mapped through the same rounded canvas rectangle, so they never wobble against each other."""
    s = cam.scale * W
    ox = cam.p[0] * W - cam.c[0] * s
    oy = cam.p[1] * H - cam.c[1] * s
    to = lambda x, y: (x * s + ox, y * s + oy)
    out = stage(accent, glow).copy()
    sx0, sy0 = to(WORLD[0] + 60, WORLD[3] - 40)
    sx1, sy1 = to(WORLD[2] - 60, WORLD[3] + 80)
    if sx1 - sx0 > 4 and sx0 < W and sy0 < H:
        sh = shadow_sprite().resize((max(1, int(sx1 - sx0)), max(1, int(sy1 - sy0))), Image.BILINEAR)
        out.paste((0, 0, 0), (int(sx0), int(sy0)), sh)
    # screen
    x0, y0 = to(0, 0)
    x1, y1 = to(SW, SH)
    rx0, ry0 = max(0, round(x0)), max(0, round(y0))
    rx1, ry1 = min(W, round(x1)), min(H, round(y1))
    if rx1 - rx0 >= 2 and ry1 - ry0 >= 2:
        wb = ((rx0 - ox) / s, (ry0 - oy) / s, (rx1 - ox) / s, (ry1 - oy) / s)
        wb = (max(0, wb[0]), max(0, wb[1]), min(SW, wb[2]), min(SH, wb[3]))
        part = src.grab(sec, wb, (rx1 - rx0, ry1 - ry0))
        if focus and dim > 0:
            shade = Image.new('L', part.size, int(255 * dim))
            fx, fy, fw, fh = focus
            a, b = to(fx, fy), to(fx + fw, fy + fh)
            ImageDraw.Draw(shade).rounded_rectangle((a[0] - rx0, a[1] - ry0, b[0] - rx0, b[1] - ry0),
                                                    max(2, int(14 * s)), fill=0)
            shade = shade.filter(ImageFilter.GaussianBlur(6))
            part.paste((0, 0, 0), (0, 0), shade)
        out.paste(part, (rx0, ry0))
    # laptop (only when any of it is on the canvas)
    lx0, ly0 = to(WORLD[0], WORLD[1])
    lx1, ly1 = to(WORLD[2], WORLD[3])
    vx0, vy0, vx1, vy1 = max(0, round(lx0)), max(0, round(ly0)), min(W, round(lx1)), min(H, round(ly1))
    if vx1 - vx0 >= 2 and vy1 - vy0 >= 2:
        spr = laptop_sprite()
        bx = (max(0.0, (vx0 - lx0) / s), max(0.0, (vy0 - ly0) / s), min(spr.width, (vx1 - lx0) / s),
              min(spr.height, (vy1 - ly0) / s))
        piece = spr.resize((vx1 - vx0, vy1 - vy0), Image.BILINEAR if s > 0.9 else Image.LANCZOS, box=bx)
        out.paste(piece, (vx0, vy0), piece)
    return out


@lru_cache(maxsize=32)
def panel_mask(w, h, r):
    m = Image.new('L', (w * 2, h * 2), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, w * 2 - 1, h * 2 - 1), r * 2, fill=255)
    return m.resize((w, h), Image.LANCZOS)


@lru_cache(maxsize=32)
def panel_shadow(w, h, r):
    pad = 60
    m = Image.new('L', (w + 2 * pad, h + 2 * pad), 0)
    ImageDraw.Draw(m).rounded_rectangle((pad, pad + 18, pad + w, pad + h + 18), r, fill=200)
    return m.filter(ImageFilter.GaussianBlur(26)), pad


def fit(box, aspect):
    """Grows a screen box (x, y, w, h) around its centre to `aspect`, kept on the screen."""
    x, y, w, h = box
    cx, cy = x + w / 2, y + h / 2
    if w / h < aspect:
        w = h * aspect
    else:
        h = w / aspect
    if w > SW:
        w, h = SW, SW / aspect
    if h > SH:
        h, w = SH, SH * aspect
    x = min(max(cx - w / 2, 0), SW - w)
    y = min(max(cy - h / 2, 0), SH - h)
    return (x, y, w, h)


def draw_panel(out, src, sec, box, rect, alpha=1.0, zoom=1.0, rim=(70, 70, 78), radius=22):
    """One floating screen region `box` (world) in the canvas rect (x, y, w, h), zoomed by `zoom` about its centre."""
    x, y, w, h = rect
    iw, ih = max(2, round(w)), max(2, round(h))
    bx, by, bw, bh = fit(box, iw / ih)
    if zoom != 1.0:
        cx, cy = bx + bw / 2, by + bh / 2
        bw, bh = bw / zoom, bh / zoom
        bx, by = cx - bw / 2, cy - bh / 2
    pic = src.grab(sec, (bx, by, bx + bw, by + bh), (iw, ih))
    m = panel_mask(iw, ih, radius)
    if alpha < 1:
        m = m.point(lambda v: int(v * alpha))
    sh, pad = panel_shadow(iw, ih, radius)
    if alpha < 1:
        sh = sh.point(lambda v: int(v * alpha))
    out.paste((0, 0, 0), (round(x) - pad, round(y) - pad), sh)
    out.paste(pic, (round(x), round(y)), m)
    ring = Image.new('L', (iw, ih), 0)
    ImageDraw.Draw(ring).rounded_rectangle((0, 0, iw - 1, ih - 1), radius, outline=int(150 * alpha), width=2)
    out.paste(rim, (round(x), round(y)), ring)


# ═════════════════════════════════════════════════════════════════════════════
# type: each line rasterised once, each word placed with a float affine (no stepping sizes)
# ═════════════════════════════════════════════════════════════════════════════
@lru_cache(maxsize=256)
def line_sprite(line, px, weight, accent, colour, tracking=0):
    """(RGBA sprite of the line, [(x0, x1) of each word]) at the final size."""
    f = font(px, weight)
    words = line.split(' ')
    space = f.getlength(' ')
    widths = [f.getlength(wd) + tracking * len(wd) for wd in words]
    total = sum(widths) + space * (len(words) - 1)
    asc, desc = f.getmetrics()
    pad = int(px * 0.25)
    wpx, hpx = int(total) + 2 * pad, asc + desc + 2 * pad
    mask = Image.new('L', (wpx, hpx), 0)
    d = ImageDraw.Draw(mask)
    spans = []
    cx = pad
    for wd, ww in zip(words, widths):
        if tracking:
            xx = cx
            for ch in wd:
                d.text((xx, pad), ch, font=f, fill=255)
                xx += f.getlength(ch) + tracking
        else:
            d.text((cx, pad), wd, font=f, fill=255)
        spans.append((cx - pad * 0.5, cx + ww + pad * 0.5))
        cx += ww + space
    if accent:
        g = Image.linear_gradient('L').rotate(90).resize((wpx, hpx))
        tint = tuple(int(c * 0.9 + 255 * 0.1) for c in accent)
        fill = Image.composite(Image.new('RGB', (wpx, hpx), (255, 255, 255)), Image.new('RGB', (wpx, hpx), tint), g)
    else:
        fill = Image.new('RGB', (wpx, hpx), colour)
    spr = fill.convert('RGBA')
    spr.putalpha(mask)
    return spr, spans, pad


def place(out, spr, cx, cy, scale=1.0, alpha=1.0):
    """Alpha-composites sprite centred at float (cx, cy), scaled about its centre."""
    if alpha <= 0.003:
        return
    sw, sh = spr.size
    w, h = sw * scale, sh * scale
    x0, y0 = math.floor(cx - w / 2) - 1, math.floor(cy - h / 2) - 1
    bw, bh = int(math.ceil(w)) + 3, int(math.ceil(h)) + 3
    # output (u, v) in the box -> sprite ((u + x0 - cx) / scale + sw / 2, ...)
    a, e = 1 / scale, 1 / scale
    c = (x0 - cx) / scale + sw / 2
    f_ = (y0 - cy) / scale + sh / 2
    piece = spr.transform((bw, bh), Image.AFFINE, (a, 0, c, 0, e, f_), Image.BICUBIC)
    if alpha < 1:
        al = piece.getchannel('A').point(lambda v: int(v * alpha))
        piece.putalpha(al)
    out.paste(piece, (x0, y0), piece)


def kinetic(out, now, t0, t1, line, px, y, accent=None, colour=(255, 255, 255), weight='ExtraBold', stagger=0.18,
            pop=1.18, rise=0.04, tracking=0, x=None, align='centre', exit_=0.22, enter=0.32):
    """A line whose words pop in one after another (scale down and rise into place), and leave together."""
    if now < t0 or now >= t1:
        return 0.0
    spr, spans, pad = line_sprite(line, px, weight, accent, colour, tracking)
    lw = spr.width
    left = (W - lw) / 2 if x is None else (x - pad if align == 'left' else x - lw + pad)
    out_k = ease((t1 - now) / exit_) if exit_ else 1.0
    seen = 0.0
    for i, (a, b) in enumerate(spans):
        k = (now - t0 - i * stagger) / enter
        if k <= 0:
            continue
        e = ease_out(k)
        piece = spr.crop((int(a), 0, int(math.ceil(b)), spr.height))
        cx = left + (a + b) / 2
        cy = y + spr.height / 2 + H * rise * (1 - e) - H * 0.015 * (1 - out_k)
        sc = pop + (1 - pop) * e
        place(out, piece, cx, cy, sc, min(1.0, k * 1.6) * out_k)
        seen = max(seen, e * out_k)
    return seen


@lru_cache(maxsize=4)
def top_scrim(height=0.3):
    m = Image.new('L', (1, H), 0)
    for yy in range(H):
        f = yy / H
        m.putpixel((0, yy), int(235 * max(0.0, 1 - f / height) ** 1.5))
    return m.resize((W, H))


@lru_cache(maxsize=4)
def bottom_scrim(height=0.22):
    m = Image.new('L', (1, H), 0)
    for yy in range(H):
        f = 1 - yy / H
        m.putpixel((0, yy), int(235 * max(0.0, 1 - f / height) ** 1.5))
    return m.resize((W, H))


@lru_cache(maxsize=2)
def left_scrim(width=0.55):
    m = Image.new('L', (W, 1), 0)
    for xx in range(W):
        f = xx / W
        m.putpixel((xx, 0), int(225 * max(0.0, 1 - f / width) ** 1.4))
    return m.resize((W, H))


def darken(out, mask, k):
    if k <= 0.003:
        return
    if k < 1:
        mask = mask.point(lambda v: int(v * k))
    out.paste((0, 0, 0), (0, 0), mask)


# ═════════════════════════════════════════════════════════════════════════════
# shots
# ═════════════════════════════════════════════════════════════════════════════
class Shot:
    def __init__(self, b0, b1, accent=ICE, into='cut', glow=1.0):
        self.b0, self.b1, self.accent, self.into, self.glow = b0, b1, accent, into, glow

    @property
    def f0(self):
        return fb(self.b0)

    @property
    def f1(self):
        return fb(self.b1)

    @property
    def dur(self):
        return (self.f1 - self.f0) / FPS


class Stage(Shot):
    def draw(self, sec):
        return stage(self.accent, self.glow).copy()


def is_box(spec):
    return isinstance(spec, tuple) and len(spec) == 4 and not isinstance(spec[0], str)


class Device(Shot):
    """The laptop (or a region of its screen) with one eased camera move and a slow drift, so it never freezes."""

    def __init__(self, b0, b1, src, cam='device', cam_to=None, move=(0.0, 1.0), drift=0.03, dim=0.6, focus=None,
                 path=None, **kw):
        super().__init__(b0, b1, **kw)
        self.path = path
        self.src, self.cam, self.cam_to, self.move, self.drift, self.dimk = src, cam, cam_to, move, drift, dim
        self.focus = focus if focus is not None else (cam_to if is_box(cam_to) else (cam if is_box(cam) else None))

    def draw(self, sec):
        if self.path:      # [(sec, spec), ...]: eased moves between the keyframes, holds in between
            keys = self.path
            cam, focus, dimv = cam_of(keys[0][1]), None, 0.0
            for (s0, k0), (s1, k1) in zip(keys, keys[1:]):
                if sec >= s0:
                    u = ease((sec - s0) / max(1e-6, s1 - s0))
                    cam = between(cam_of(k0), cam_of(k1), u)
                    fa, fb_ = (k0 if is_box(k0) else None), (k1 if is_box(k1) else None)
                    focus = tuple(fa[i] + (fb_[i] - fa[i]) * u for i in range(4)) if (fa and fb_) else (fb_ or fa)
                    dimv = self.dimk * ((1.0 if fa else 0.0) * (1 - u) + (1.0 if fb_ else 0.0) * u) if self.dimk else 0
            if sec >= keys[-1][0]:
                cam = cam_of(keys[-1][1])
            cam = Cam(cam.c, cam.p, cam.scale * (1 + self.drift * sec / self.dur))
            return render_device(self.accent, cam, self.src, sec, focus, dimv, self.glow)
        a = cam_of(self.cam)
        b = cam_of(self.cam_to) if self.cam_to is not None else a
        m0, m1 = self.move
        u = ease((sec / self.dur - m0) / max(1e-6, m1 - m0))
        cam = between(a, b, u)
        cam = Cam(cam.c, cam.p, cam.scale * (1 + self.drift * sec / self.dur))
        dim = 0.0
        if self.focus and self.dimk:
            box_a, box_b = is_box(self.cam), is_box(self.cam_to)
            dive = 1.0 if (box_a and (box_b or self.cam_to is None)) else (u if box_b else 1 - u)
            dim = self.dimk * dive
        return render_device(self.accent, cam, self.src, sec, self.focus, dim, self.glow)


class Panel:
    def __init__(self, src, box, rect, at=0.0, label=None, zoom=(1.0, 1.05), zoom_box=None, zoom_move=(0, 1),
                 label_pos='below', radius=22):
        self.src, self.box, self.rect, self.at, self.label, self.zoom = src, box, rect, at, label, zoom
        self.label_pos, self.radius = label_pos, radius
        self.zoom_box, self.zoom_move = zoom_box, zoom_move


class Panels(Shot):
    """Floating screen regions side by side (split screens, triptychs, the montage grid), each rising in on a beat."""

    def __init__(self, b0, b1, panels, label_px=0.03, push=(1.0, 1.0), **kw):
        super().__init__(b0, b1, **kw)
        self.panels, self.label_px, self.push = panels, label_px, push

    def draw(self, sec):
        out = stage(self.accent, self.glow).copy()
        u = sec / self.dur
        for p in self.panels:
            k = (sec - p.at) / 0.42
            if k <= 0:
                continue
            e = ease_out(k)
            x, y, w, h = p.rect
            sc = 0.94 + 0.06 * e
            ww, hh = w * sc, h * sc
            rect = (x + (w - ww) / 2, y + (h - hh) / 2 + 70 * (1 - e), ww, hh)
            zoom = p.zoom[0] + (p.zoom[1] - p.zoom[0]) * u
            box = p.box
            if p.zoom_box is not None:
                m0, m1 = p.zoom_move
                v = ease((u - m0) / max(1e-6, m1 - m0))
                box = tuple(p.box[i] + (p.zoom_box[i] - p.box[i]) * v for i in range(4))
            draw_panel(out, p.src, sec, box, rect, min(1.0, k * 1.4), zoom, radius=p.radius)
            if p.label:
                if p.label_pos == 'above':
                    spr, _, pad = line_sprite(p.label, int(H * self.label_px), 'ExtraBold', self.accent, None)
                    place(out, spr, rect[0] + spr.width / 2 - pad + 30 * (1 - e), rect[1] - spr.height / 2 + pad * 0.6,
                          1.0, min(1.0, k))
                elif p.label_pos == 'left':
                    spr, _, pad = line_sprite(p.label, int(H * self.label_px), 'ExtraBold', self.accent, None)
                    place(out, spr, rect[0] - spr.width / 2 - W * 0.015 + 40 * (1 - e), rect[1] + rect[3] / 2, 1.0,
                          min(1.0, k))
                else:
                    spr, _, pad = line_sprite(p.label, int(H * self.label_px), 'SemiBold', None, (235, 235, 240))
                    place(out, spr, rect[0] + rect[2] / 2, rect[1] + rect[3] + H * 0.035, 1.0, min(1.0, k))
        s = self.push[0] + (self.push[1] - self.push[0]) * ease(u)
        return zoom_frame(out, s) if abs(s - 1) > 1e-4 else out


def zoom_frame(im, s, cx=0.5, cy=0.5):
    """Scales the whole picture about (cx, cy) by s, sub-pixel exact."""
    if abs(s - 1) < 1e-4:
        return im
    a = 1 / s
    c = cx * W - cx * W * a
    f_ = cy * H - cy * H * a
    return im.transform((W, H), Image.AFFINE, (a, 0, c, 0, a, f_), Image.BICUBIC)


class Title:
    """Type over the picture between two beats: kinetic lines, on a scrim."""

    def __init__(self, b0, b1, lines, scrim='top', exit_=0.22):
        self.b0, self.b1, self.lines, self.scrim, self.exit_ = b0, b1, lines, scrim, exit_


def L(text, px, y, at=0.0, **kw):
    """One line: px and y are fractions of the height; `at` is its delay in beats."""
    return dict(text=text, px=px, y=y, at=at, **kw)


# ═════════════════════════════════════════════════════════════════════════════
# the timeline
# ═════════════════════════════════════════════════════════════════════════════
class Film:
    def __init__(self, shots, titles, cuts, whooshes, poster_beat):
        self.shots = sorted(shots, key=lambda s: s.b0)
        self.titles, self.cuts, self.whooshes, self.poster = titles, cuts, whooshes, fb(poster_beat)
        f = 0
        for s in self.shots:
            assert s.f0 == f, f'gap or overlap before beat {s.b0}'
            f = s.f1
        assert f == TOTAL, f'timeline ends at frame {f}, not {TOTAL}'
        assert all((b * 4) % 1 == 0 for b in cuts + whooshes), 'a cut or whoosh is off the sixteenth grid'
        bad = self.readability()
        assert not bad, 'lines not settled long enough: ' + '; '.join(bad)

    def readability(self):
        """Every line stays fully in and settled for at least 0.3 s a word (counted once the last word has landed)."""
        bad = []
        for t in self.titles:
            for ln in t.lines:
                n = len(ln['text'].split(' '))
                stagger = ln.get('stagger', 0.18)
                enter = ln.get('enter', 0.32)
                settled = (t.b1 * BEAT - (t.exit_ or 0)) - (t.b0 * BEAT + ln['at'] * BEAT + stagger * (n - 1) + enter)
                if t.b1 >= BEATS:
                    settled -= 0.6       # the film's own fade-out
                if settled < 0.3 * n:
                    bad.append(f"{ln['text']!r} {settled:.2f}s < {0.3 * n:.1f}s")
        return bad

    def shot_index(self, n):
        for i, s in enumerate(self.shots):
            if s.f0 <= n < s.f1:
                return i
        return len(self.shots) - 1

    def frame_at(self, n):
        if n == 0:
            n = self.poster               # the poster, baked in as frame 0
        i = self.shot_index(n)
        sh = self.shots[i]
        sec = (n - sh.f0) / FPS
        out = sh.draw(sec)
        if sh.into == 'punch' and sec < 0.5:
            out = zoom_frame(out, 1 + 0.07 * (1 - ease_out(sec / 0.5)))
        now = n / FPS
        for t in self.titles:
            t0, t1 = t.b0 * BEAT, t.b1 * BEAT
            if not (t0 <= now < t1):
                continue
            k = min(ease_out((now - t0) / 0.3), ease((t1 - now) / max(0.01, t.exit_)) if t.exit_ else 1.0)
            if t.scrim == 'top':
                darken(out, top_scrim(), k)
            elif t.scrim == 'bottom':
                darken(out, bottom_scrim(), k)
            elif t.scrim == 'both':
                darken(out, top_scrim(), k)
                darken(out, bottom_scrim(), k)
            elif t.scrim == 'left':
                darken(out, left_scrim(), k)
            elif t.scrim == 'full':
                darken(out, Image.new('L', (W, H), 150), k)
            for ln in t.lines:
                opts = {k2: v for k2, v in ln.items() if k2 not in ('text', 'px', 'y', 'at')}
                acc = opts.pop('accent', None)
                if acc is True:
                    acc = sh.accent
                kinetic(out, now, t0 + ln['at'] * BEAT, t1, ln['text'], int(H * ln['px']), H * ln['y'],
                        accent=acc, exit_=t.exit_, **opts)
        # dips to black: into a shot marked 'dip', and out of the one before it
        black = 0.0
        if sh.into == 'dip' and sec < 0.25:
            black = 1 - ease(sec / 0.25)
        nxt = self.shots[i + 1] if i + 1 < len(self.shots) else None
        left = (sh.f1 - n) / FPS
        if nxt is not None and nxt.into == 'dip' and left < 0.2:
            black = max(black, ease(1 - left / 0.2))
        if nxt is None and left < 0.6:
            black = max(black, ease(1 - left / 0.6))
        if black > 0.002:
            out = Image.blend(out, Image.new('RGB', (W, H), (0, 0, 0)), black)
        return out


# ═════════════════════════════════════════════════════════════════════════════
# the storyboard (beats at 120 BPM; boxes are logical screen px x, y, w, h of 1920x1200)
# ═════════════════════════════════════════════════════════════════════════════
F50 = 20   # ms a frame in the stepped clips


def eyebrow(text, at=0.0, colour=None):
    return L(text, 0.026, 0.045, at, weight='SemiBold', tracking=7, colour=colour or (200, 200, 205), stagger=0.0)


def head(text, at=0.0, px=0.074, y=0.085):
    return L(text, px, y, at, accent=True, stagger=0.08, enter=0.26)


def storyboard(runs):
    c = lambda run, name, even=None: SClip(runs, run, name, even)
    shots, titles = [], []
    cuts, whooshes = [], []

    def feature(b0, b1, shot, eb, hd, accent, scrim='top'):
        shots.append(shot)
        titles.append(Title(b0 + 0.15, b1, [eyebrow(eb, 0, accent), head(hd)], scrim, exit_=0.15))
        cuts.append(b0)

    # ── hook + reveal: the lock screen's goo drops out of the notch, in a macro that pulls back to the laptop ──
    lock = c('lock', 'lock')
    macro_a, macro_b = ('full', (688, 0, 400, 250)), ('full', (307, 0, 960, 600))
    shots.append(Device(0, 6, Src(lock, [(0, 1194), (0.25, 1230), (0.95, 1520), (3.0, 2300)]), macro_a, macro_b, accent=ICE,
                        drift=0.0, dim=0))
    titles.append(Title(0.5, 6, [L('Your desktop', 0.095, 0.5, 0.0, x=W * 0.06, align='left'),
                                 L('is alive.', 0.15, 0.6, 1.0, accent=True, x=W * 0.06, align='left')], 'left'))
    shots.append(Device(6, 14, Src(lock, [(0, 2300), (4.0, 6300)]), macro_b, 'device', move=(0, 0.75), accent=ICE,
                        dim=0))
    titles.append(Title(6.25, 14, [L('Goo Shell', 0.12, 0.02, 0.0, accent=True, pop=1.35),
                                   L("Zorin's desktop, poured out of the island.", 0.034, 0.165, 1.5,
                                     weight='Medium', colour=(175, 175, 182), stagger=0.08)], 'top'))

    # ── chapter 1: it pours (ice) ──
    feature(14, 18, Device(14, 18, Src(lock, [(0, 7300), (0.35, 7560), (1.5, 8100), (2.0, 9300)]),
                           (560, 0, 800, 520), accent=ICE, into='punch'), 'LOCK SCREEN', 'Swallowed back.', ICE)
    isl = c('island', 'island')
    feature(18, 22, Device(18, 22, Src(isl, [(0, 1160), (0.3, 1200), (1.4, 1720), (2.0, 1900)]),
                           (380, 0, 1160, 725), accent=ICE, into='punch'), 'THE ISLAND', 'It drips.', ICE)
    mz = c('menus', 'menu-zorin', even=50)
    feature(22, 27, Device(22, 27, Src(mz, [(0, 40), (0.75, 70), (1.4, 380), (2.5, 1240)]), ('device', 1.0, 0.0),
                           (0, 575, 1000, 625), move=(0, 0.42), accent=ICE, into='punch'), 'MENUS', 'Menus pour.', ICE)
    sw = c('switcher', 'switcher', even=50)
    feature(27, 32, Device(27, 32, Src(sw, [(0, 140), (0.9, 620), (1.6, 1880), (2.5, 2200)]), (520, 0, 880, 720),
                           accent=ICE, into='punch'), 'ALT+TAB', 'Alt+Tab hangs.', ICE)
    dg = c('dialogs', 'dialog', even=50)
    feature(32, 37, Device(32, 37, Src(dg, [(0, 0), (0.9, 420), (1.6, 1940), (2.5, 2260)]), (480, 0, 960, 680),
                           accent=ICE, into='punch'), 'DIALOGS', 'Dialogs drip like ink.', ICE)
    wn = c('windows', 'window', even=50)
    feature(37, 42, Device(37, 42, Src(wn, [(0, 0), (1.0, 500), (1.5, 1820), (2.5, 2240)]), (0, 20, 760, 620),
                           accent=ICE, into='punch'), 'WINDOWS', 'Windows seep in.', ICE)
    bar = c('barstyles', 'bar')
    styles = [('Spread', 6), ('One island', 30), ('Bezel', 55), ('Grouped', 75)]
    strips = [Panel(still(bar, idx), (0, 0, 1920, 54), (W * 0.05, H * (0.29 + 0.17 * k), W * 0.9, W * 0.9 * 54 / 1920),
                    at=0.25 + 0.5 * k, label=name, label_pos='above', radius=12, zoom=(1.0, 1.0))
              for k, (name, idx) in enumerate(styles)]
    feature(42, 50, Panels(42, 50, strips, label_px=0.036, push=(1.0, 1.04), accent=LAV, into='dip'),
            'TOP BAR', 'Four ways to wear the bar.', LAV)
    whooshes.append(42)
    feature(50, 56, Device(50, 56, Src(isl, [(0, 1900), (1.9, 2600), (2.0, 4300), (2.9, 4760), (3.0, 4800)]), ('device', 1.0, 0.0),
                           (520, 20, 880, 660), move=(0.0, 0.5), accent=LAV, into='punch'),
            'ISLE HOME', 'Control centre, in the island.', LAV)
    tb, stt = c('taskbar', 'taskbar'), c('taskbar', 'stats')
    feature(56, 62, Panels(56, 62, [
        Panel(Src(tb, [(0, 3700), (0.5, 4250), (1.9, 5300), (3.0, 6300)]), (0, 880, 560, 320),
              (W * 0.1, H * 0.22, W * 0.8, H * 0.5), at=0.0, zoom=(1.0, 1.06)),
        Panel(Src(stt, steps=[(0, 0), (1.0, 2), (2.0, 4)]), (1372, 1130, 548, 70),
              (W * 0.2, H * 0.79, W * 0.6, W * 0.6 * 70 / 548), at=0.5, zoom=(1.0, 1.0), radius=16),
    ], push=(1.0, 1.03), accent=LAV, into='punch'), 'TASKBAR + STATS', 'Goo pills. Live stats.', LAV)
    # ── chapter 3: it knows (amber) ──
    wifi, upd = c('widgets', 'wifi'), c('widgets', 'updates')
    feature(62, 68, Panels(62, 68, [
        Panel(Src(wifi, steps=[(0, 0), (1.0, 1), (2.0, 2)]), (1462, 40, 450, 500),
              (W * 0.17, H * 0.22, H * 0.6 * 450 / 500, H * 0.6), at=0.0, label='Wi-Fi doctor', zoom=(1.0, 1.04)),
        Panel(Src(upd, steps=[(0, 1), (2.0, 0)]), (1462, 598, 450, 500),
              (W * 0.83 - H * 0.6 * 450 / 500, H * 0.22, H * 0.6 * 450 / 500, H * 0.6), at=0.25, label='Updates',
              zoom=(1.0, 1.04)),
    ], push=(1.0, 1.03), accent=AMBER, into='dip'), 'WI-FI DOCTOR + UPDATES', 'Knows where the slowness is.', AMBER)
    whooshes.append(62)
    cd = c('code', 'code')
    POP = (240, 30, 1440, 900)
    inbox, drawer, repo, allrepos = 44, 50, 52, 54
    feature(68, 74, Device(68, 74, Seq([(0, Src(cd, [(0, 1180), (0.3, 1200), (0.95, 1480), (1.2, 1560)]), 0),
                                         (1.45, still(cd, drawer), 0), (2.05, still(cd, repo), 0)]),
                           path=[(0, ('device', 1.0, 0.0)), (0.9, POP), (2.2, POP), (2.9, (240, 60, 960, 600))],
                           accent=AMBER, into='punch'), 'CODE', 'GitHub, at a glance.', AMBER)
    # ── chapter 4: your board (mint, privacy in coral) ──
    dopen, dboard, dcap = c('dashboard', 'dash-open'), c('dashboard', 'dash-board'), c('dashboard', 'dash-capture')
    dag, dsh = c('dashboard', 'dash-agent'), c('dashboard', 'dash-share')
    BOARD, DRAWER = (20, 70, 1080, 700), (1180, 50, 720, 600)
    dp, dd = c('dashpour', 'pour'), c('dashpour', 'drain')
    feature(74, 78, Device(74, 78, Src(dp, [(0, 0), (0.6, 20), (1.25, 330), (2.0, 700)]), ('device', 1.0, 0.0),
                           ('device', 1.12, 0.0), accent=MINT, into='dip', dim=0),
            'DASHBOARD', 'Your board pours down.', MINT)
    whooshes.append(74)
    feature(78, 82, Panels(78, 82, [
        Panel(still(dboard, 0), (0, 40, 1700, 960), (W * 0.04, H * 0.235, W * 0.56, W * 0.56 * 960 / 1700), at=0.0,
              label='Board + Markdown notes', zoom=(1.0, 1.08)),
        Panel(Src(dcap, [(0, 0), (1.9, 3900)]), (650, 22, 640, 90), (W * 0.62, H * 0.45, W * 0.34, W * 0.34 * 90 / 640),
              at=0.25, label='Quick capture', zoom=(1.0, 1.0), radius=16),
    ], push=(1.0, 1.02), accent=MINT, into='punch'), 'BOARD + NOTES', 'Plain Markdown. Quick capture.', MINT)
    feature(82, 87, Device(82, 87, Src(dag, steps=[(0, 0), (0.45, 1), (0.95, 2), (1.45, 3), (1.85, 5)]),
                           path=[(0, BOARD), (1.2, BOARD), (1.6, DRAWER)], accent=MINT, into='punch'),
            'AGENTS ON THE BOARD', 'Claude Code works the board.', MINT)
    feature(87, 92, Device(87, 92, Src(dsh, steps=[(0, 1), (0.9, 0)]), (0, 30, 1320, 740), (70, 60, 1150, 645), accent=CORAL,
                           into='punch', dim=0), 'SCREEN-SHARE PRIVACY', 'Sharing? It hides itself.', CORAL)
    # ── chapter 5: wallpaper & feel (pink) ──
    lk = c('looks', 'looks')
    ISLE = (440, 0, 1040, 650)
    shots.append(Device(92, 100, Src(lk, [(0, 7834), (1.1, 8420), (1.25, 15630), (2.15, 16120), (2.5, 23308),
                                          (3.2, 23680), (4.0, 24300)]),
                        path=[(0, ('device', 1.0, 0.0)), (0.6, ISLE), (1.15, ISLE), (1.6, ('device', 1.0, 0.0)),
                              (4.0, ('device', 1.07, 0.0))], accent=PINK, into='dip'))
    titles.append(Title(92.15, 100, [eyebrow('WALLPAPER & FEEL', 0, PINK), head('New wallpaper. New feel.')], 'both', exit_=0.15))
    titles.append(Title(94.0, 100, [L('Each wallpaper keeps its own look.', 0.04, 0.918, 0.0,
                                      weight='SemiBold', colour=(235, 235, 240), stagger=0.06)], None))
    cuts += [92, 94.5, 97]
    whooshes.append(92)

    # ── the drop: everything at once, then three full-bleed hits ──
    gw, gh, gap = W * 0.31, W * 0.31 * 9 / 16, W * 0.0125
    gx0, gy0 = (W - 3 * gw - 2 * gap) / 2, (H - 3 * gh - 2 * gap) / 2
    tiles = [
        (Src(lock, [(0, 1194), (0.8, 1560), (4, 3200)]), (560, 0, 800, 560)),
        (Src(mz, [(0, 60), (0.7, 400), (4, 1250)]), (0, 575, 1000, 625)),
        (Src(sw, [(0, 140), (0.9, 640), (4, 1880)]), (520, 0, 880, 720)),
        (Src(isl, [(0, 1160), (1.0, 1750), (4, 2400)]), (380, 0, 1160, 725)),
        (Src(dp, [(0, 0), (0.7, 330), (4, 900)]), (0, 0, 1920, 1200)),
        (Src(dg, [(0, 0), (0.85, 440), (4, 1900)]), (480, 0, 960, 680)),
        (Src(wn, [(0, 0), (1.0, 520), (4, 1800)]), (0, 20, 760, 620)),
        (Src(cd, [(0, 1180), (0.65, 1480), (4, 2560)]), (240, 30, 1440, 900)),
        (Src(lk, [(0, 15560), (1.0, 16120), (4, 16700)]), (0, 0, 1920, 1200)),
    ]
    order = [4, 0, 8, 2, 6, 1, 5, 3, 7]
    grid = [Panel(src, box, (gx0 + (k % 3) * (gw + gap), gy0 + (k // 3) * (gh + gap), gw, gh),
                  at=order[k] * 0.0625, radius=16, zoom=(1.0, 1.06)) for k, (src, box) in enumerate(tiles)]
    shots.append(Panels(100, 104, grid, push=(0.96, 1.1), accent=ICE, into='punch'))
    titles.append(Title(100.5, 104, [L("It's all goo.", 0.16, 0.38, 0.0, accent=True, pop=1.5, stagger=0.12)],
                        'full'))
    cuts.append(100)
    hits = [
        (104, Device(104, 106, Src(dp, [(0, 0), (0.6, 300), (2.0, 700)]), ('full', (240, 0, 1440, 900)),
                     ('full', (0, 0, 1920, 1200)), accent=CORAL, into='punch', dim=0), 'It pours.'),
        (106, Device(106, 108, Src(sw, [(0, 150), (1.0, 640)]), ('full', (640, 0, 640, 400)),
                     ('full', (520, 180, 880, 550)), accent=LIME, into='punch', dim=0), 'It hangs.'),
        (108, Device(108, 110, Src(dd, [(0, 0), (1.15, 560)]), ('full', (0, 0, 1920, 1200)),
                     ('full', (480, 0, 960, 600)), accent=PINK, into='punch', dim=0), 'It drains.'),
    ]
    for b, sh, word in hits:
        shots.append(sh)
        top = word == 'It hangs.'
        titles.append(Title(b + 0.05, b + 2, [L(word, 0.15, 0.05 if top else 0.7, 0.0, accent=True, pop=1.45,
                                                stagger=0.05, enter=0.2)], 'top' if top else 'bottom', exit_=0.12))
        cuts.append(b)
    # ── outro ──
    shots.append(Device(110, 120, Src(lk, [(0, 24300), (5.0, 26700)]), ('device', 0.8, 0.1),
                        ('device', 0.86, 0.09), accent=LAV, into='punch', dim=0, drift=0.0))
    titles.append(Title(110.25, 120, [
        L('Goo Shell.', 0.14, 0.015, 0.0, accent=True, pop=1.4),
        L('Free and open source for Zorin OS', 0.042, 0.2, 1.0, weight='Medium', colour=(205, 205, 212), stagger=0.07),
        L('github.com/exoxeph/goo-shell', 0.04, 0.262, 2.0, weight='SemiBold', colour=(235, 240, 250), stagger=0.0),
    ], 'top', exit_=0.0))
    cuts.append(110)
    return Film(shots, titles, cuts, whooshes, 115)


# ═════════════════════════════════════════════════════════════════════════════
# rendering
# ═════════════════════════════════════════════════════════════════════════════
_FILM = None


def _init(runs):
    global _FILM
    _FILM = storyboard(runs)


def _render_range(args):
    a, b, folder = args
    for n in range(a, b):
        path = os.path.join(folder, f'f{n:04d}.png')
        if os.path.exists(path):
            continue
        im = _FILM.frame_at(n)
        im.save(path + '.tmp.png', compress_level=1)
        os.replace(path + '.tmp.png', path)
    return b - a


def render_frames(runs, folder, frames, workers):
    """Renders the given frame numbers in contiguous runs (so each worker's frame cache gets hits)."""
    import multiprocessing as mp
    os.makedirs(folder, exist_ok=True)
    frames = sorted(frames)
    runs_ = []
    chunk = 24
    i = 0
    while i < len(frames):
        j = i
        while j + 1 < len(frames) and frames[j + 1] == frames[j] + 1 and j - i < chunk - 1:
            j += 1
        runs_.append((frames[i], frames[j] + 1, folder))
        i = j + 1
    with mp.get_context('fork').Pool(workers, _init, (runs,)) as pool:
        done = 0
        for k in pool.imap_unordered(_render_range, runs_):
            done += k
            if done % 240 < k:
                print(f'  {done}/{len(frames)} frames', flush=True)


def film(runs, out, workers=10):
    work = os.path.join(out, 'work')
    frames_dir = os.path.join(work, 'frames')
    fl = storyboard(runs)
    render_frames(runs, frames_dir, range(TOTAL), workers)
    # poster
    Image.open(os.path.join(frames_dir, 'f0000.png')).convert('RGB').save(os.path.join(out, 'brag-long.jpg'),
                                                                          quality=93)
    raw, wav = os.path.join(work, 'music-raw.wav'), os.path.join(work, 'music.wav')
    if not os.path.exists(wav):
        Lc, Rc = music(fl.cuts, fl.whooshes)
        write_wav(Lc, Rc, raw)
        loudnorm(raw, wav)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', str(FPS), '-i', os.path.join(frames_dir, 'f%04d.png'),
                    '-i', wav, '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-pix_fmt', 'yuv420p',
                    '-r', str(FPS), '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart',
                    '-frames:v', str(TOTAL), os.path.join(out, 'brag-long.mp4')], check=True)
    print('wrote', os.path.join(out, 'brag-long.mp4'))


def main():
    mode = sys.argv[1]
    if mode == 'music':
        out = sys.argv[2]
        fl = storyboard(sys.argv[3]) if len(sys.argv) > 3 else None
        Lc, Rc = music(fl.cuts if fl else [], fl.whooshes if fl else [])
        write_wav(Lc, Rc, os.path.join(out, 'music-raw.wav'))
        loudnorm(os.path.join(out, 'music-raw.wav'), os.path.join(out, 'music.wav'))
    elif mode == 'still':
        runs, out = sys.argv[2], sys.argv[3]
        fl = storyboard(runs)
        os.makedirs(out, exist_ok=True)
        for b in sys.argv[4:]:
            n = min(TOTAL - 1, fb(float(b)))
            fl.frame_at(n).save(os.path.join(out, f'b{float(b):06.2f}.png'))
    elif mode == 'sheet':
        # consecutive frames (rendered fresh), 4 across, to check motion: sheet <runs> <out> <first> [count]
        runs, out, first = sys.argv[2], sys.argv[3], int(sys.argv[4])
        count = int(sys.argv[5]) if len(sys.argv) > 5 else 8
        fl = storyboard(runs)
        ims = [fl.frame_at(first + k).resize((640, 360), Image.LANCZOS) for k in range(count)]
        sheet = Image.new('RGB', (640 * 4, 360 * ((count + 3) // 4)))
        for k, im in enumerate(ims):
            ImageDraw.Draw(im).text((8, 6), str(first + k), fill=(255, 80, 80))
            sheet.paste(im, ((k % 4) * 640, (k // 4) * 360))
        sheet.save(os.path.join(out, f'sheet-{first:04d}.jpg'), quality=88)
    elif mode == 'film':
        film(sys.argv[2], sys.argv[3], int(sys.argv[4]) if len(sys.argv) > 4 else 10)


if __name__ == '__main__':
    main()
