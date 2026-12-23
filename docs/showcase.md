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

## 3. Edit

```sh
python3 tools/showcase/edit.py <runs folder> assets/showcase [gif names...]
```

`edit.py` uses Pillow only. Its effects are:
- Ken-Burns zooms and pans with ease-in-out.
- A floating angled screen: a perspective tilt with rounded corners, a glass rim and a soft shadow on a dark
  gradient.
- Floating cards for widgets and popups.
- Cross-fades.
- Lower-third caption pills in Inter.

Each GIF gets one palette built from a sample of its frames, with no dithering, so frame-to-frame deltas stay small.
What goes in each GIF (clips, zoom boxes and captions) is in `tools/showcase/recipes.py`.

Two helpers check the result:
- `contact.py` makes a contact sheet of a clip.
- `peek.py` makes a sheet of a finished GIF's frames.

Look at every clip before publishing it.
