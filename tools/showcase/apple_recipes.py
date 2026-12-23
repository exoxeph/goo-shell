"""The Apple-style cuts: one per README GIF, plus the launch film. Boxes are logical screen pixels (x, y, w, h) of
1920x1200; clip times in ms come from each run's frames.txt; Parasite's stepped clips run at 50 fps (20 ms a frame).

Copy, palette and storyboard: brag-output/brag-plan.md."""
import math
import os
import random
import struct
import subprocess
import wave

from apple import Cut, Shot, frames_of, ICE, GREY
from edit import Clip, write_gif

# the wallpaper picker's swatches: each feature gets one
LAV, AMBER, MINT, CORAL, LIME, PINK = (184, 156, 242), (242, 166, 90), (90, 209, 196), (255, 138, 101), (197, 225, 122), (242, 143, 181)
F = 20   # ms per stepped frame


def cuts(runs):
    def clip(run, name, even=None):
        return Clip(runs, run, name, even)

    yield lambda: wallpaper(runs, clip)

    lock = clip('lock', 'lock')
    LOCK = (480, 0, 960, 820)
    yield lambda: Cut('01-lock.gif', 'LOCK SCREEN', 'Drops out of the notch.', accent=ICE, shots=[
        Shot(lock, still=0, dur=1100, lift=0.3, move=(0, 0.9)),
        Shot(lock, start=lock.t(2), end=lock.t(24), speed=0.35, cam='device', cam_to=LOCK, move=(0.05, 0.85),
             sub='The notch drops a goo body on strands.'),
        Shot(lock, start=lock.t(24), end=lock.t(110), speed=2.0, cam=LOCK,
             sub='Clock, weather, and a mascot with something to say.'),
        Shot(lock, start=lock.t(206), end=None, speed=0.8, hold=700, cam=(480, 0, 960, 600), cam_to='device',
             move=(0.2, 1), sub='Unlock, and it is swallowed back up.'),
    ])

    bar = clip('barstyles', 'bar')
    STRIP, MID = (0, 0, 1920, 400), (420, 0, 1080, 300)
    yield lambda: Cut('02-bar-styles.gif', 'TOP BAR', 'Four ways to wear the bar.', accent=LAV, shots=[
        Shot(bar, start=0, end=1900, speed=0.8, lift=0.25, cam='device', cam_to=STRIP, move=(0.15, 0.95),
             sub='Spread: the icons out at the edges.'),
        Shot(bar, start=1950, end=4000, cam=STRIP, cam_to=MID, move=(0, 0.5), sub='Grouped: gathered round the island.'),
        Shot(bar, start=4100, end=6100, cam=MID, sub='One island: the whole bar is one capsule.'),
        Shot(bar, start=6150, end=8800, cam=MID, cam_to='device', move=(0.3, 1),
             sub='Bezel: a black frame the island drops out of.'),
    ])

    isl = clip('island', 'island')
    yield lambda: Cut('03-island-goo.gif', 'THE ISLAND', 'It drips.', accent=MINT, shots=[
        Shot(isl, still=0, dur=1000, lift=0.3, move=(0, 0.9)),
        Shot(isl, start=isl.t(1), end=isl.t(14), speed=0.4, cam='device', cam_to=(380, 0, 1160, 725), move=(0, 0.6),
             sub='Drips as it grows.'),
        Shot(isl, start=isl.t(58), end=isl.t(74), speed=0.4, hold=400, cam=(480, 0, 960, 600),
             sub='And as it shrinks back.'),
    ])

    mq, mz = clip('menus', 'menu-quick', even=50), clip('menus', 'menu-zorin', even=50)
    Q, Z = (1020, 0, 760, 475), (0, 575, 1000, 625)
    yield lambda: Cut('04-menus.gif', 'MENUS', 'Poured, not opened.', accent=ICE, fps=20, shots=[
        Shot(mq, still=0, dur=900, lift=0.3, move=(0, 0.9)),
        Shot(mq, start=0, end=34 * F, speed=0.5, cam='device', cam_to=Q, move=(0, 0.7),
             sub='Quick Settings grows out of its button.'),
        Shot(mq, start=34 * F, end=61 * F, cam=Q, sub='Quick Settings grows out of its button.'),
        Shot(mq, start=61 * F, end=None, speed=0.5, cam=Q, sub='And drains back in.'),
        Shot(mz, start=0, end=34 * F, speed=0.5, cam=Z, dip=True, sub='The Zorin menu pours up from its pill.'),
        Shot(mz, start=34 * F, end=61 * F, cam=Z, sub='The Zorin menu pours up from its pill.'),
        Shot(mz, start=61 * F, end=None, speed=0.5, hold=400, cam=Z, sub='And is swallowed back.'),
    ])

    sw = clip('switcher', 'switcher', even=50)
    SWB = (340, 0, 1120, 700)
    yield lambda: Cut('05-alt-tab.gif', 'ALT+TAB', 'Hangs on a strand.', accent=AMBER, fps=20, shots=[
        Shot(sw, still=0, dur=900, lift=0.3, move=(0, 0.9)),
        Shot(sw, start=0, end=40 * F, speed=0.5, cam='device', cam_to=SWB, move=(0, 0.6),
             sub='The switcher drops out of the island.'),
        Shot(sw, start=40 * F, end=95 * F, cam=SWB, sub='Hanging on a strand.'),
        Shot(sw, start=95 * F, end=125 * F, speed=0.5, hold=500, cam=SWB, sub='Let go, and it is pulled back up.'),
    ])

    dg = clip('dialogs', 'dialog', even=50)
    DG = (340, 0, 1240, 775)
    yield lambda: Cut('06-dialogs.gif', 'DIALOGS', 'Like a drop of ink.', accent=CORAL, fps=20, shots=[
        Shot(dg, still=0, dur=900, lift=0.3, move=(0, 0.9)),
        Shot(dg, start=0, end=36 * F, speed=0.5, cam='device', cam_to=DG, move=(0, 0.6),
             sub='Power Off drops out of the island.'),
        Shot(dg, start=36 * F, end=80 * F, cam=DG, sub='Hanging like a drop of ink.'),
        Shot(dg, start=100 * F, end=130 * F, speed=0.5, hold=600, cam=DG, sub='Cancel, and it is drawn back in.'),
    ])

    wn = clip('windows', 'window', even=50)
    WN = (0, 16, 640, 580)
    yield lambda: Cut('07-windows.gif', 'WINDOWS', 'They seep in. And out.', accent=LIME, fps=20, shots=[
        Shot(wn, still=0, dur=900, lift=0.3, move=(0, 0.9)),
        Shot(wn, start=0, end=40 * F, speed=0.5, cam='device', cam_to=WN, move=(0, 0.6),
             sub='An app opens: goo seeps from its edges.'),
        Shot(wn, start=40 * F, end=60 * F, cam=WN, sub='An app opens: goo seeps from its edges.'),
        Shot(wn, start=90 * F, end=None, speed=0.5, hold=600, cam=WN, sub='It closes, and the goo swallows it.'),
    ])

    ov = clip('overview', 'overview', even=50)
    OV = (560, 0, 800, 500)
    yield lambda: Cut('08-overview.gif', 'ACTIVITIES', 'Grows from the island.', accent=LAV, fps=20, shots=[
        Shot(ov, still=0, dur=900, lift=0.3, move=(0, 0.9)),
        Shot(ov, start=0, end=22 * F, speed=0.4, cam='device', cam_to=OV, move=(0, 0.8),
             sub='Search and workspaces grow out of the island.'),
        Shot(ov, start=22 * F, end=45 * F, cam=OV, sub='Search and workspaces grow out of the island.'),
        Shot(ov, start=46 * F, end=None, speed=0.8, hold=400, cam=OV, cam_to='device', move=(0.2, 1),
             sub='And are drawn back up when you leave.'),
    ])

    yield lambda: Cut('09-isle-home.gif', 'ISLE HOME', 'Your control centre, in the island.', accent=MINT, shots=[
        Shot(isl, still=0, dur=900, lift=0.3, move=(0, 0.9)),
        Shot(isl, start=isl.t(1), end=isl.t(20), speed=0.6, cam='device', sub='Click the system pill.'),
        Shot(isl, still=40, dur=2400, cam='device', cam_to=(480, 30, 600, 375), move=(0, 0.6),
             sub='Toggles, and your wallpaper.'),
        Shot(isl, still=40, dur=2200, cam=(480, 30, 600, 375), cam_to=(660, 250, 640, 400), move=(0, 0.6),
             sub='Weather and calendar.'),
    ])

    tb, st = clip('taskbar', 'taskbar'), clip('taskbar', 'stats')
    TB, STATS = (0, 760, 704, 440), (1376, 1140, 544, 60)
    yield lambda: Cut('10-taskbar.gif', 'TASKBAR', 'Made of goo.', accent=AMBER, shots=[
        Shot(tb, still=0, dur=900, lift=0.3, move=(0, 0.9)),
        Shot(tb, start=0, end=None, speed=1.3, hold=500, cam='device', cam_to=TB, move=(0, 0.35),
             sub='A swell under the pointer, previews on tendrils.'),
        Shot(st, still=0, dur=1100, cam=STATS, dip=True, sub='CPU, temperature, RAM, disk and network.'),
        Shot(st, still=3, dur=1000, cam=STATS, sub='CPU, temperature, RAM, disk and network.'),
        Shot(st, still=5, dur=1000, cam=STATS, sub='CPU, temperature, RAM, disk and network.'),
    ])

    wifi, upd = clip('widgets', 'wifi'), clip('widgets', 'updates')
    WIFI, UPD = (1472, 50, 430, 472), (1472, 610, 430, 470)
    yield lambda: Cut('11-wifi-doctor.gif', 'WI-FI DOCTOR', 'Knows where the slowness is.', accent=ICE, fps=12, shots=[
        Shot(wifi, still=0, dur=1300, lift=0.3, move=(0, 0.9), sub='A card on your desktop, under your windows.'),
        Shot(wifi, still=0, dur=2000, cam='device', cam_to=WIFI, move=(0, 0.6), sub='Healthy: router and internet both fast.'),
        Shot(wifi, still=1, dur=2600, cam=WIFI, sub='Router slow: it is this Wi-Fi, so reset it.'),
        Shot(wifi, still=2, dur=2600, cam=WIFI, sub='Provider slow: your Wi-Fi is fine.'),
    ])
    yield lambda: Cut('12-updates.gif', 'UPDATES', 'Counts them. Never installs them.', accent=LIME, fps=12, shots=[
        Shot(upd, still=1, dur=1100, lift=0.3, move=(0, 0.9)),
        Shot(upd, still=1, dur=2600, cam='device', cam_to=UPD, move=(0, 0.6),
             sub='System, Snap and Flatpak, biggest first.'),
        Shot(upd, still=0, dur=1700, cam=UPD, sub='All up to date.'),
        Shot(upd, still=2, dur=1800, cam=UPD, sub="And honest when it can't check."),
    ])

    try:
        cd = clip('code', 'code')
        POP = (240, 30, 1440, 900)
        n = len(cd.paths)
        inbox, actions, pulls, issues, profile, status, drawer, tree0, repo, picker, allrepos = range(n - 11, n)
        yield lambda: Cut('13-code.gif', 'CODE', 'GitHub, at a glance.', accent=PINK, shots=[
            Shot(cd, still=0, dur=900, lift=0.3, move=(0, 0.9)),
            Shot(cd, start=cd.t(1), end=cd.t(9), speed=0.4, cam='device', cam_to=POP, move=(0.2, 1),
                 sub='Its popup pours out of the top bar.'),
            Shot(cd, still=inbox, dur=1500, cam=POP, sub='Inbox: what needs you, newest first.'),
            Shot(cd, still=drawer, dur=1700, cam=POP, sub='Actions: failed runs open up in place.'),
            Shot(cd, still=pulls, dur=1400, cam=POP, sub='Pull requests, yours and waiting on you.'),
            Shot(cd, still=repo, dur=2300, cam=POP, cam_to=(240, 60, 960, 600), move=(0.1, 0.8),
                 sub='Tree: the branch graph of a local repo.'),
            Shot(cd, still=allrepos, dur=2000, cam=POP, sub='All repos: what to push or pull, everywhere.'),
        ])
    except (SystemExit, FileNotFoundError):
        pass

    dopen, dboard = clip('dashboard', 'dash-open'), clip('dashboard', 'dash-board')
    dcap, dag, dsh = clip('dashboard', 'dash-capture'), clip('dashboard', 'dash-agent'), clip('dashboard', 'dash-share')
    dp, dd = clip('dashpour', 'pour'), clip('dashpour', 'drain')
    BOARD, DRAWER, CAP = (30, 90, 1180, 738), (1150, 90, 770, 481), (480, 0, 960, 600)
    yield lambda: Cut('14-dashboard.gif', 'DASHBOARD', 'Your board pours down.', accent=LAV, fps=12, shots=[
        Shot(dopen, still=0, dur=900, lift=0.3, move=(0, 0.9)),
        Shot(dp, start=0, end=dp.t(16), speed=0.25, hold=200, cam='device', sub='The island pours down over the screen.'),
        Shot(dboard, still=0, dur=2300, cam='device', cam_to=BOARD, move=(0, 0.6),
             sub='Board and notes, in plain Markdown files.'),
        Shot(dcap, start=0, end=None, hold=500, cam=CAP, dip=True, sub='Quick capture: a thought, without opening anything.'),
        Shot(dag, still=1, dur=1700, cam=BOARD, dip=True, sub='Claude Code adds a card through the notes MCP server.'),
        Shot(dag, still=4, dur=1900, cam=BOARD, cam_to=DRAWER, move=(0, 0.5), sub='And asks in the card thread.'),
        Shot(dag, still=5, dur=1600, cam=DRAWER, sub='You reply, right there.'),
        Shot(dd, start=0, end=dd.t(16), speed=0.25, hold=600, cam='device', dip=True,
             sub='Esc, and it drains back into the island.'),
    ])
    yield lambda: Cut('15-privacy.gif', 'PRIVACY', 'Sharing? It hides itself.', accent=CORAL, fps=12, shots=[
        Shot(dag, still=7, dur=1500, lift=0.3, move=(0, 0.9), sub='Your board and notes.'),
        Shot(dsh, still=0, dur=2800, cam='device', cam_to=(0, 40, 1300, 700), move=(0, 0.5),
             sub='While you share your screen, every card is hidden.'),
        Shot(dsh, still=1, dur=1800, cam=(0, 40, 1300, 700), cam_to='device', move=(0.3, 1),
             sub='Stop sharing, and everything is back.'),
    ])


def wallpaper(runs, clip):
    lk = clip('looks', 'looks')
    isle, panel, middle = (440, 0, 1040, 650), (380, 0, 1160, 725), (240, 0, 1440, 900)
    a = lk.t(30)   # the first wallpaper is clicked; then a 3.6 s wave, 1.4 s colour, 2.6 s bar, 3.8 s, 3.8 s, close
    return Cut('16-wallpaper-feel.gif', 'WALLPAPER & FEEL', 'New wallpaper. New feel.', accent=PINK, fps=12, shots=[
        Shot(lk, still=2, dur=1600, lift=0.3, cam='device', cam_to=isle, move=(0.25, 1),
             sub='Tap the wallpaper button in Isle.'),
        Shot(lk, start=lk.t(4), end=lk.t(28), speed=0.6, cam=isle, cam_to=panel, move=(0.3, 1),
             sub='The picker pours out of the island.'),
        Shot(lk, start=a, end=a + 3600, cam=panel, cam_to='device', move=(0, 0.45),
             sub='A wallpaper floods out. The clock takes its colour.'),
        Shot(lk, start=a + 3600, end=a + 7600, speed=1.25, cam='device', cam_to=middle, move=(0, 0.4),
             sub='Pin a colour and a bar style for this wallpaper.'),
        Shot(lk, start=a + 7600, end=a + 11400, speed=1.3, cam=middle, cam_to='device', move=(0, 0.4),
             sub='Another wallpaper keeps its own.'),
        Shot(lk, start=a + 11400, end=a + 15200, speed=1.3, cam='device', sub='Switch back, and its look comes with it.'),
        Shot(lk, start=a + 15200, end=None, hold=500, cam='device', sub='A click outside, and it drains away.'),
    ])


# ── the launch film ──────────────────────────────────────────────────────────
BPM = 100
BEAT = 60000 / BPM   # 600 ms


def film_cut(runs):
    c = lambda run, name, even=None: Clip(runs, run, name, even)
    lock, mq, sw, dp, lk = (c('lock', 'lock'), c('menus', 'menu-quick', even=50), c('switcher', 'switcher', even=50),
                           c('dashpour', 'pour'), c('looks', 'looks'))
    b = lambda n: n * BEAT
    drop = lock.t(26) - lock.t(2)
    a = lk.t(30)
    T = lambda text, y, px, **kw: dict(text=text, y=y, px=px, **kw)
    shots = [
        Shot(None, dur=b(4)),                                                                    # hook
        Shot(lock, start=lock.t(2), end=lock.t(26), speed=drop / b(7), cam='low', lift=0.55, move=(0, 0.55)),
        Shot(mq, start=0, end=61 * F, speed=61 * F / b(5), cam='low', cam_to=(1020, 0, 760, 475), move=(0, 0.55), dip=True),
        Shot(sw, start=0, end=95 * F, speed=95 * F / b(5), cam=(340, 0, 1120, 700), dip=True),
        Shot(dp, start=0, end=dp.t(16), speed=dp.t(16) / b(5), cam='low', dip=True),
        Shot(lk, start=a, end=a + 3600, speed=3600 / b(5), cam='low', dip=True),
        Shot(lk, start=a + 3500, end=a + 3500, speed=0, dur=b(6), cam='low', cam_to=('small', 0.62, 0.12), move=(0, 0.5)),
    ]
    titles = [
        (0, b(4), [T('What if your desktop', 0.38, 0.072),
                   T('was alive?', 0.49, 0.1, grad=True, delay=700)]),
        (b(4) + 400, b(11), [T('Goo Shell', 0.035, 0.085, grad=True),
                             T("Zorin's menus, windows and lock screen, poured out of the island.", 0.135, 0.028,
                               weight='Medium', colour=GREY, delay=500)]),
        (b(11) + 150, b(16), [T('Menus pour.', 0.06, 0.07, grad=True)]),
        (b(16) + 150, b(21), [T('Alt+Tab hangs.', 0.06, 0.07, grad=True)]),
        (b(21) + 150, b(26), [T('Your board drops in.', 0.06, 0.07, grad=True)]),
        (b(26) + 150, b(31), [T('New wallpaper. New feel.', 0.06, 0.07, grad=True)]),
        (b(31) + 200, b(37), [T('Goo Shell.', 0.1, 0.1, grad=True),
                              T('Free and open source for Zorin OS', 0.235, 0.032, weight='Medium', colour=GREY, delay=400),
                              T('github.com/exoxeph/goo-shell', 0.29, 0.03, weight='SemiBold', colour=(225, 240, 248),
                                delay=700)]),
    ]
    return Cut('film', '', '', shots=shots, size=(1920, 1080), fps=30, titles=titles, glow=True)


# music: plain-Python synthesis, every part on one 100 BPM grid counted from frame 0
RATE = 44100
NOTE = lambda n: 440.0 * 2 ** ((n - 69) / 12)
CHORDS = [[57, 60, 64, 67, 71], [53, 57, 60, 64], [48, 52, 55, 60, 64], [55, 59, 62, 64]]   # Am9 Fmaj7 C G6


def music(seconds, cuts_at):
    n = int(seconds * RATE)
    out = [0.0] * n
    beat = BEAT / 1000
    rnd = random.Random(3)
    # pad: detuned soft saws per chord, one chord per 4 beats, with a slow one-pole low-pass and swells
    for bar in range(int(seconds / (4 * beat)) + 1):
        notes = CHORDS[bar % 4]
        s0 = int(bar * 4 * beat * RATE)
        s1 = min(n, int((bar + 1) * 4 * beat * RATE) + int(0.3 * RATE))
        for note in notes:
            for detune in (-0.07, 0.07):
                f = NOTE(note + detune)
                ph, lp = rnd.random(), 0.0
                for i in range(s0, s1):
                    t = (i - s0) / RATE
                    env = min(1.0, t / 0.6) * (1.0 if i < s1 - int(0.3 * RATE) else (s1 - i) / (0.3 * RATE))
                    ph += f / RATE
                    saw = 2 * (ph - math.floor(ph)) - 1
                    lp += 0.06 * (saw - lp)
                    out[i] += lp * env * 0.036
    # bass: root on beats 1 and 3 from the reveal
    for k in range(4, int(seconds / beat)):
        if k % 2:
            continue
        root = CHORDS[(k // 4) % 4][0] - 12
        f = NOTE(root)
        s0 = int(k * beat * RATE)
        for i in range(s0, min(n, s0 + int(beat * 1.8 * RATE))):
            t = (i - s0) / RATE
            out[i] += math.sin(2 * math.pi * f * t) * math.exp(-t * 2.2) * 0.11
    # kick on every beat from the reveal; soft, round
    for k in range(4, int(seconds / beat) - 1):
        s0 = int(k * beat * RATE)
        ph = 0.0
        for i in range(s0, min(n, s0 + int(0.35 * RATE))):
            t = (i - s0) / RATE
            ph += (48 + 90 * math.exp(-t * 30)) / RATE
            out[i] += math.sin(2 * math.pi * ph) * math.exp(-t * 9) * 0.22
    # hats: filtered noise on the off-beats from the first highlight
    for k in range(11, int(seconds / beat) - 3):
        s0 = int((k + 0.5) * beat * RATE)
        hp, prev = 0.0, 0.0
        for i in range(s0, min(n, s0 + int(0.06 * RATE))):
            x = rnd.uniform(-1, 1)
            hp = 0.7 * (hp + x - prev)
            prev = x
            out[i] += hp * math.exp(-(i - s0) / RATE * 70) * 0.035
    # the goo "bloop" on every highlight cut: a glide down onto A, in key
    for at in cuts_at:
        s0 = int(at / 1000 * RATE)
        ph = 0.0
        for i in range(s0, min(n, s0 + int(0.45 * RATE))):
            t = (i - s0) / RATE
            f = NOTE(57) * (1 + 0.9 * math.exp(-t * 14))
            ph += f / RATE
            out[i] += math.sin(2 * math.pi * ph) * min(1, t * 80) * math.exp(-t * 6) * 0.12
    # shimmer into the outro: chord tones an octave up, one per sixteenth
    start = int(seconds / beat) - 7
    for j in range(16):
        s0 = int((start + j * 0.25) * beat * RATE)
        f = NOTE(CHORDS[0][j % 5] + 24)
        for i in range(s0, min(n, s0 + int(0.5 * RATE))):
            t = (i - s0) / RATE
            out[i] += math.sin(2 * math.pi * f * t) * math.exp(-t * 7) * 0.03
    # master: fade out over the last beat and a half, gentle soft clip
    fade = int(beat * 1.5 * RATE)
    peak = max(abs(v) for v in out) or 1
    gain = 0.85 / peak
    for i in range(n):
        v = out[i] * gain
        if i > n - fade:
            v *= (n - i) / fade
        out[i] = math.tanh(v * 1.2) / math.tanh(1.2)
    return out


def write_wav(samples, path):
    with wave.open(path, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(RATE)
        frames = bytearray()
        for v in samples:
            s = int(max(-1, min(1, v)) * 32000)
            frames += struct.pack('<hh', s, s)
        w.writeframes(bytes(frames))


def film(runs, out):
    cut = film_cut(runs)
    work = os.path.join(out, 'work', 'film')
    os.makedirs(work, exist_ok=True)
    frames = []
    for i, im in enumerate(frames_of(cut)):
        im.save(os.path.join(work, f'f{i:04d}.png'))
        frames.append(i)
    total = len(frames)
    seconds = total / cut.fps
    print(f'film: {total} frames, {seconds:.2f} s')
    # the poster: the settled outro (wordmark, line and address all in), baked in as frame 0
    poster = int((36 * BEAT - 700) / 1000 * cut.fps)
    from PIL import Image
    im = Image.open(os.path.join(work, f'f{poster:04d}.png')).convert('RGB')
    im.save(os.path.join(out, 'brag.jpg'), quality=92)
    im.save(os.path.join(work, 'f0000.png'))
    cuts_at = [11 * BEAT, 16 * BEAT, 21 * BEAT, 26 * BEAT]
    write_wav(music(seconds, cuts_at), os.path.join(work, 'music.wav'))
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', str(cut.fps), '-i', os.path.join(work, 'f%04d.png'),
                    '-i', os.path.join(work, 'music.wav'), '-c:v', 'libx264', '-preset', 'slow', '-crf', '18',
                    '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart',
                    os.path.join(out, 'brag.mp4')], check=True)
    # the README's hero: the film's picture, silent, as a GIF
    hero = []
    for i in range(0, total, 2):
        hero.append(Image.open(os.path.join(work, f'f{i:04d}.png')).convert('RGB').resize((960, 540), Image.LANCZOS))
    write_gif(hero, os.path.join(out, 'hero.gif'), 15)
