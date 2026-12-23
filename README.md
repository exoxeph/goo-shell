<div align="center">

# goo-shell

**A black, living desktop for Zorin OS: menus, dialogs, windows and the lock screen pour out of the top-bar island as
goo and drain back into it.**

![GNOME Shell 46](https://img.shields.io/badge/GNOME_Shell-46-4A86CF?style=flat-square&logo=gnome&logoColor=white)
![Zorin OS 18](https://img.shields.io/badge/Zorin_OS-18-15A6F0?style=flat-square&logo=zorin&logoColor=white)
![Wayland](https://img.shields.io/badge/Wayland-ready-FFBC00?style=flat-square&logo=wayland&logoColor=black)
![License](https://img.shields.io/badge/license-GPL--3.0--or--later-8A2BE2?style=flat-square)
![Add-ons](https://img.shields.io/badge/add--ons-11-111111?style=flat-square)

<img src="assets/showcase/hero.webp" alt="Goo Shell: the lock screen drops out of the notch, menus pour, Alt+Tab hangs, the board drops in, a new wallpaper brings a new feel" width="100%">

**[▶ Watch the one-minute film, with sound](assets/showcase/goo-shell-film-60s.mp4)** · [the 22-second cut](assets/showcase/goo-shell-film.mp4)

</div>

goo-shell is a set of GNOME Shell extensions built around [Isle](https://github.com/zickrian/isle)'s island. Zorin's own
menus, dialogs and windows are still the ones doing the work. The extensions only change how they look and move: one
shared goo engine (spring physics plus a signed-distance shader) gives every piece the same black body, curved
shoulders, blobby spring motion and strands that stretch and snap back.

Nothing in Zorin's or GNOME's files is touched. Every part has its own switch, and a part that hits an error steps
aside so Zorin's normal version shows again.

---

## Gallery

### Lock screen · `lockrice`
<img src="assets/showcase/01-lock.webp" alt="Lock screen" width="100%">

When you lock the screen, the notch drops a goo body on writhing strands. The body holds the clock, the weather and a
small mascot with something to say. When you unlock, the body is swallowed back into the notch, the padlock opens and
the mascot says hello. The login screen (`greeter/`) uses the same look.

### Top-bar styles · `barstyles`
<img src="assets/showcase/02-bar-styles.webp" alt="Bar styles" width="100%">

There are four layouts for the top bar:
- **Spread** puts the icons at the edges.
- **Grouped** gathers them round the island.
- **One island** turns the whole bar into one capsule.
- **Bezel** gives the screen a black frame that the island drops out of.

Pick one from the four pictures in the grid button's menu. Each change animates into place.

### Wallpaper & feel · `deskwidgets`
<img src="assets/showcase/16-wallpaper-feel.webp" alt="Wallpaper & feel" width="100%">


Tap the **wallpaper button** in Isle Home's top row, the wallpaper card in Isle Home, or **Wallpaper & feel** in the
grid menu. A goo panel
pours out of the island with your wallpapers, taken from `~/Pictures/Wallpapers` and Zorin's built-in ones; you can
add your own folders in the settings.
- Arrow keys or the mouse wheel browse. Enter or a click applies. Esc or a click outside drains the panel back.
- The new wallpaper floods out of the island as a goo wave.
- **Feel:** the accent colour comes from the picture (the dot on each card shows which), or you can pin one of the
  swatches. The clock, the lock screen and the bar highlights all follow it.
- Isle Home's card shows the wallpaper with your bar style drawn on it, and its ‹ › arrows switch wallpapers right
  there.
- **Each wallpaper keeps its own look:** a colour pinned or a bar style chosen while a wallpaper is on screen belongs
  to that wallpaper, and comes back with it. Wallpapers you haven't customised use their picture's colour and your
  default bar style.

### The island drips · `parasite` (island)
<img src="assets/showcase/03-island-goo.webp" alt="Island goo" width="100%">

When Isle's island grows or shrinks, it sheds goo. Drips form at its shoulders, stretch and snap back.

### Menus pour out of their button · `parasite` (menus)
<img src="assets/showcase/04-menus.webp" alt="Goo menus" width="100%">

Quick Settings, the Zorin menu, tray menus and the Code popup grow out of the button that opened them as a goo body,
then drain back into it. The menu itself is still GNOME's own, so keyboard focus, accessibility and every item work as
before.

### Alt+Tab hangs from the island · `parasite` (switcher)
<img src="assets/showcase/05-alt-tab.webp" alt="Alt+Tab" width="100%">

The app switcher drops out of the island on a strand. When you let go, it is pulled back up.

### Dialogs hang from the island · `parasite` (dialogs)
<img src="assets/showcase/06-dialogs.webp" alt="Dialogs" width="100%">

The power-off dialog, password prompts and Alt+F2 hang from the island like a drop of ink.

### Windows open and close as goo · `parasite` (windows)
<img src="assets/showcase/07-windows.webp" alt="Window goo" width="100%">

When an app opens, black goo seeps from its edges. When it closes, the goo swallows it.

### Isle Home control centre · `islehome`
<img src="assets/showcase/09-isle-home.webp" alt="Isle Home" width="100%">

This adds cards to Isle's Home page: quick toggles, the bar style, the weather, the calendar and session actions. To
open it, click the system pill in the top bar.

The weather follows the city set in **GNOME Weather**. If no city is set, the card asks you to set one, and clicking it
opens GNOME Weather.

### Taskbar goo pills and live stats · `blobbar` + `barstats`
<img src="assets/showcase/10-taskbar.webp" alt="Taskbar" width="100%">

Zorin's taskbar is drawn as black pills. The pill under the pointer swells, and window previews grow out of the bar on
living tendrils. On the right, `barstats` shows CPU, temperature, RAM, disk and network. The numbers have fixed widths,
so the pill never jitters, and it costs next to nothing at idle.

### Wi-Fi doctor · `deskwidgets`
<img src="assets/showcase/11-wifi-doctor.webp" alt="Wi-Fi doctor" width="100%">

A desktop card that tells you **where** the slowness is. It times the delay to your router and to the internet, then
says one of three things:
- **Healthy**
- **Router slow**: it's this Wi-Fi, so reset it.
- **Provider slow**: your Wi-Fi is fine, so blame your provider.

It also has a speed test and a one-click Wi-Fi reset. The card sits on the desktop, under every window.

### Updates · `deskwidgets`
<img src="assets/showcase/12-updates.webp" alt="Updates" width="100%">

This card counts the system, Snap and Flatpak updates that are waiting and lists the biggest first. It only counts and
shows them: installing is always left to Zorin's own updater.

### Code: GitHub at a glance, plus your branch tree · `codepulse`
<img src="assets/showcase/13-code.webp" alt="Code widget" width="100%">

A badge in the top bar counts what needs you. Its popup has these tabs:
- **Inbox**
- **Actions**, where failed runs expand
- **Pull requests** and **Issues**
- **Profile** and **Status**
- **Tree**, which draws the local branch graph of any repo in your project folders. **All repos** shows what is
  waiting to be pushed or pulled everywhere.

The GitHub side is a GNOME port of [Gitpulse](https://github.com/Muddyblack/kde-gitpulse) (MIT).

### Dashboard: board, notes and agents · `deskwidgets`
<img src="assets/showcase/14-dashboard.webp" alt="Dashboard" width="100%">

The board button in the top bar pours the island down over the whole screen. Inside are a kanban **board** and
**notes**, both kept as plain Markdown files in your notes folder. Esc drains it back, and the apps underneath are
never touched.

- **Quick capture**: a small pill takes a thought without opening anything.
- **Agents on the board**: Claude Code and Codex can work the board through the bundled `notes` MCP server. They add
  cards, claim one ("working since…") and comment, and you reply in the card's thread. It all updates live.

### Screen-share privacy · `deskwidgets`
<img src="assets/showcase/15-privacy.webp" alt="Privacy while sharing" width="100%">

While your screen is being shared (Meet, Discord, OBS…), the dashboard hides every card, note and comment. Quick
capture still works, with the text you type masked.

---

## How it fits together

```
           ┌──────────────────────── Isle (third-party) ────────────────────────┐
           │  the island: music, timers, notifications, the Home page            │
           └───────────────┬────────────────────────────────┬───────────────────┘
                           │ anchor for the goo             │ Home page cards
     ┌─────────────────────▼────────────────────┐   ┌───────▼────────┐
     │ parasite: Zorin's own pieces become goo   │   │ islehome       │
     │ menus · Alt+Tab · dialogs · windows ·     │   └────────────────┘
     │ island drips                              │
     └─────────────────────┬────────────────────┘
                           │ one engine: springs + SDF shader (from Isle)
  ┌────────────┬───────────┴───┬──────────────┬──────────────┬──────────────────┐
  │ lockrice   │ blobbar       │ notchlaunch  │ barstyles    │ deskwidgets      │
  │ lock +     │ taskbar pills │ Super opens  │ four bar     │ Wi-Fi · Updates  │
  │ greeter    │ + barstats    │ the launcher │ layouts      │ dashboard ·      │
  └────────────┴───────────────┴──────────────┴──────────────┤ notes MCP server │
                                                             └────────┬─────────┘
                                                      codepulse (Code badge + Tree)

             goo-shell@local: the control app with a switch for every part
```

- **One goo engine.** Each edge has a spring, using Isle's own spring values. A signed-distance shader draws the
  rounded body, the shoulders and the stretching strands. It only runs while something moves, so a settled shape costs
  nothing.
- **A parasite, not a replacement.** GNOME's menus, dialogs and switcher still open and close themselves. The goo is a
  separate layer that follows their rectangle on screen and hides only their own background. If a part fails, it turns
  itself off and Zorin's look comes back.
- **Safe at the lock screen.** GNOME disables extensions at the lock screen, so every add-on cleans up completely in
  `disable()` and rebuilds after unlock.

| Folder | What it is |
|---|---|
| `extensions/goo-shell@local` | **Goo Shell**, the control app: switch every feature, motion effect, widget and companion extension on or off |
| `extensions/parasite@local` | Goo motion for menus, Alt+Tab, dialogs, windows and the island |
| `extensions/lockrice@local` | The goo lock screen |
| `extensions/barstyles@local` | Top-bar layouts: spread, grouped, one island, bezel |
| `extensions/blobbar@local` | The bottom taskbar drawn as black goo pills |
| `extensions/barstats@local` | CPU, temperature, RAM, disk and network in the taskbar |
| `extensions/notchlaunch@local` | The Super key opens the launcher out of the notch |
| `extensions/islehome@local` | The control centre in Isle's Home |
| `extensions/deskwidgets@local` | Desktop widgets (Wi-Fi doctor, Updates), the dashboard (notes and board), and the `notes` MCP server |
| `extensions/codepulse@local` | The GitHub badge and the repo tree (a GNOME port of Gitpulse, MIT) |
| `greeter/` | The login screen: the goo greeter add-on and the login-screen theme |
| `config/` | Settings for every add-on (`dconf/`), the goo's own files (`home/`), the launcher theme (`launcher/`), the optional terminal setup (`dotfiles/`), and [`THIRD-PARTY.md`](config/THIRD-PARTY.md) |
| `assets/` | The lock-screen picture, small fonts, and the showcase GIFs |
| `tests/` | The headless GNOME Shell test harness and its scenarios |
| `tools/` | Install and restore scripts, plus `tools/showcase/`, which makes the GIFs in this README |

## Install

### You need

- **Zorin OS 18** (GNOME Shell 46, Wayland). The goo is drawn on Zorin's own taskbar and menu, so other distros will
  only get part of it.
- **[Isle](https://github.com/zickrian/isle)** with its helper `isled`. This is the island everything pours out of.
- **[Open Bar](https://github.com/neuromorph/openbar)**, **[Modern Clock](https://github.com/Tony-Rain/modern-clock-gnome)**
  and **[Lock screen background](https://github.com/sunwxg/gnome-shell-extension-unlockDialogBackground)**.
- Optional: **[Vicinae](https://github.com/vicinaehq/vicinae)** (the launcher the Super key opens out of the notch),
  and **Node.js** at `/usr/bin/node` (only for letting Claude Code and Codex use the Dashboard notes).

`tools/install.sh` checks for all of these when it finishes and lists anything missing, with a link for each.

### Steps

```sh
git clone https://github.com/exoxeph/goo-shell.git && cd goo-shell
tools/install.sh --enable-all          # install every add-on and switch them all on
# or only some:  tools/install.sh parasite@local lockrice@local
```

Then log out and back in. On Wayland, the shell only loads extension code at login.

To change things later, open **Goo Shell settings…** from the bar-style menu (the grid button in the top bar), or run
`gnome-extensions prefs goo-shell@local`. Every feature has its own switch.

## Restore the whole look

1. Install the parts under **You need** above.
2. Run `tools/install.sh --enable-all`, then `tools/apply-config.sh`.
   - It asks for your **notes folder** (default `~/Notes`) and for the **project folders** the Code widget reads
     (default `~/Projects`, separated by commas). Set `NOTES_DIR` and `PROJECT_DIRS` to skip these questions.
   - It sets up the goo look: add-on settings, the dark theme, the wallpaper, the bar style and a Super+Shift+I
     shortcut that switches Isle's assistant. Your own shortcuts and add-ons are kept, and ours are added beside them.
     It switches off only Zorin's own window effects that fight the goo (the dash, magic lamp and window-move effects).
   - Any file it replaces is first backed up next to itself as `*.before-goo`.
   - Add `--dotfiles` to also get the terminal setup (Ghostty, Starship, Atuin, ble.sh, Fastfetch). It only switches on
     inside Ghostty.
   - It also offers to connect the notes to **Claude Code** and **Codex** through the `notes` MCP server.
3. Set your city in **GNOME Weather**. Isle Home, the lock screen and the login screen all follow it.
4. Run `pkexec greeter/system.sh` to install the login screen. It needs admin rights, and it also copies your GNOME
   Weather city to the login screen.
5. Log out and back in.

## Testing: a throwaway headless shell

Every change is tested on a real GNOME Shell running headless, never on the live desktop:

```sh
STAGE=<folder with *@local copies> SHOT_SCENARIO=<name> tests/shell-shot.sh <output folder>
```

`tests/shell-shot.sh` starts a private `gnome-shell --headless --mode=zorin` on a 3840×2400 virtual monitor at 200%,
with a copy of your settings and the add-ons from `STAGE`. The driver (`tests/shot@test`) runs one scenario (menus,
lock and unlock, the dashboard, Code, the Wi-Fi states and more). It writes PASS/FAIL lines and screenshots, then
quits.

The add-ons expose small test hooks only while the harness runs. For example, Parasite's goo can be frozen at any
point or stepped one frame at a time, so the motion is the same on every run. The virtual keyboard delivers no key
events, so scenarios drive everything through those hooks and pointer clicks.

### How the animations and films are made

The animations and films in this README are filmed with the same harness, using only demo data. See
[`docs/showcase.md`](docs/showcase.md):

```sh
bash tools/showcase/demo.sh <demo folder>             # demo notes, boards and git repos
tools/showcase/capture.sh <scene> <demo folder> <runs folder>
python3 -I tools/showcase/apple.py gifs <runs folder> assets/showcase    # every animation (WebP)
python3 -I tools/showcase/apple.py film <runs folder> <output folder>    # the 22 s film and the hero
python3 -I tools/showcase/film_long.py film <runs folder> <output folder> # the one-minute film (60 fps)
```

`tests/shot@test/showcase.js` films each scene in slow motion. It slows the shell's clock, timers and animations by
the same factor (50×), so taking one 4K screenshot a second still gives about 45 frames a second of footage.

`tools/showcase/apple.py` (Pillow only) then cuts them in a keynote style: a black stage, the screen in a dark laptop,
and one continuous eased camera that rises, pushes in and dives into the part of the screen that matters while the
rest dims. Headlines are set in Inter with a white-to-accent gradient, on soft scrims. The shots and copy live in
`tools/showcase/apple_recipes.py`. The film's music is synthesised there too: 100 BPM in A minor, with every cut on
the beat. Every animation is an animated WebP at a steady 30 fps and 1280×720: full colour, and a fraction of a
GIF's size. A cut that comes out too big is written at a lower image quality, never at fewer frames.

The one-minute film (`tools/showcase/film_long.py`) is 1920×1080 at 60 fps. Each frame blends the two nearest frames
of footage by time, so the goo moves continuously. It has its own 120 BPM soundtrack that builds to a montage.

## Privacy

Neither this repo nor its GIFs contain any personal data:
- Everything shown in the GIFs is demo data: the user, notes, boards, repos, the GitHub account, the Wi-Fi network
  and the weather city.
- While filming, the real user name and every network name are masked in every frame.
- Your own notes, tokens and folders stay on your machine. The settings in `config/` use placeholders for anything
  personal.

## Rules the code follows

- Never edit files owned by Zorin or GNOME packages, and never change Zorin's own session mode.
- Every add-on cleans up completely in `disable()`, because GNOME disables extensions at the lock screen.
- Being idle costs nothing: animations run only while something moves, and the desktop cards pause under maximised
  or fullscreen windows.

## Credits

- **[Isle](https://github.com/zickrian/isle)** by zickrian (GPL-3.0-or-later). The island itself, plus the goo
  shader, the spring values and the lock-screen mascot code.
- **[Gitpulse](https://github.com/Muddyblack/kde-gitpulse)** by Muddyblack (MIT). The GitHub engine behind the Code
  widget.
- **[Open Bar](https://github.com/neuromorph/openbar)** by neuromorph and
  **[Modern Clock](https://github.com/Tony-Rain/modern-clock-gnome)**. The bar styling and the desktop clock.
- **[bloub](https://github.com/jeremy-prt/bloub)** and
  **[open-bot-avatar](https://github.com/DominikScholz/open-bot-avatar)** (MIT). The mascot's faces and shapes.
- **Impasto**. The inspiration for "everything comes out of the island".

Licensed GPL-3.0-or-later (see [`LICENSE`](LICENSE)). The parts ported from Gitpulse stay MIT; see each extension's `NOTICE`.
