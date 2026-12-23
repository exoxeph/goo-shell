# How the README GIFs are made

The README GIFs are filmed on the same headless GNOME Shell the tests use (`tests/shell-shot.sh`), with demo data
only, and then edited with Pillow. No screen recorder or ffmpeg is needed.

## 1. Demo data

```sh
tools/showcase/demo.sh <demo folder>
```

This makes demo notes and two boards for the dashboard, and four small git repos with branches, merges and unpushed
commits for the Code widget's Tree tab. Every commit is made by a demo identity, never your git config.

## 2. Film a scene

```sh
tools/showcase/capture.sh <scene> <demo folder> <runs folder>
```

The scenes are `lock`, `barstyles`, `island`, `menus`, `switcher`, `dialogs`, `windows`, `overview`, `taskbar`,
`widgets`, `code`, `dashboard`, `dashpour` and `looks` (the wallpaper picker, filmed with Zorin's own wallpapers only). Each scene lives in `tests/shot@test/showcase.js`. Each one:

- **Films in slow motion.** It replaces `GLib.get_monotonic_time`, `GLib.get_real_time`, `Date.now` and
  `GLib.timeout_add`, and sets GNOME's own `slow_down_factor`, all by one factor (25–70×). Every spring, timer and
  eased animation slows down together, so a full 4K screenshot (about one second each) still becomes smooth motion.
  Each frame records its time in `frames.txt`.
- **Steps the goo frame by frame.** Parasite's goo is advanced at exactly 50 fps through its test hooks
  (`__parasiteTest.manual/advance`), so those clips are the same on every run.
- **Masks anything personal on every frame.**
  - The real name and home folder are replaced (GNOME's user widgets read them from AccountsService).
  - Every saved network name is replaced with "Goo-Lab 5G".
  - The temporary demo folder is shown as `~/Projects`.
  - The Wi-Fi and Updates cards get demo data.
  - The GitHub tabs use fixtures.
  - The weather city is cleared.

`capture.sh` runs under a lock (`HEADLESS_LOCK`) because only one headless shell may run at a time, and it checks
that none is left behind. The virtual keyboard sends no keys, so scenes drive everything through hooks and pointer
clicks.

## 3. Edit: the keynote cut

```sh
python3 -I tools/showcase/apple.py gifs <runs folder> assets/showcase [gif names...]
python3 -I tools/showcase/apple.py film <runs folder> <output folder>
python3 -I tools/showcase/apple.py still <runs folder> <folder> <gif name> [ms ...]   # stills, to check a cut
```

`apple.py` uses Pillow only (the film also needs ffmpeg). The look:
- A black stage. The screen sits in a dark laptop: a thin bezel with a camera housing, and a base lit along its edge.
- One continuous camera per shot. It maps the screen's logical pixels to the frame with a scale and a framed point,
  eased between "the whole laptop" and "one region of the screen". So the laptop rises, the camera pushes in and dives
  until a menu or a card fills the frame, and the rest of the screen dims around it.
- Type: an accent eyebrow in small caps, an Inter ExtraBold headline with a white-to-accent gradient, and a grey
  subline per shot, all on soft black scrims. Each GIF takes one of the wallpaper picker's swatches as its accent.
- Dips to black between chapters.

What goes in each cut (clips, camera boxes, copy) is in `tools/showcase/apple_recipes.py`. The film is there too:
22.2 s at 30 fps, 37 beats at 100 BPM with every cut on a beat, plus its synthesised soundtrack (pad, bass, kick,
hats, a goo "bloop" on each highlight, all in A minor). The film's poster frame is baked in as frame 0, and the hero
GIF is the film's picture at 960×540.

Every GIF gets one palette built from a sample of its frames, with no dithering. A GIF that comes out over 9 MB is
written again at fewer frames a second, with the same timing.

The earlier editor, `edit.py` with `recipes.py` (tilted screen and caption pills), still works and shares the clip
loading.

Two helpers check the result:
- `contact.py` makes a contact sheet of a clip.
- `peek.py` makes a sheet of a finished GIF's frames.

Look at every clip before publishing it.
