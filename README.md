<div align="center">

# goo-shell

**A black, living desktop for Zorin OS: menus, dialogs, windows and the lock screen pour out of the top-bar island as
goo and drain back into it.**

![GNOME Shell 46 to 51](https://img.shields.io/badge/GNOME_Shell-46_to_51-4A86CF?style=flat-square&logo=gnome&logoColor=white)
![Zorin OS 18](https://img.shields.io/badge/Zorin_OS-18-15A6F0?style=flat-square&logo=zorin&logoColor=white)
![Wayland](https://img.shields.io/badge/Wayland-ready-FFBC00?style=flat-square&logo=wayland&logoColor=black)
![License](https://img.shields.io/badge/license-GPL--3.0--or--later-8A2BE2?style=flat-square)
![Add-ons](https://img.shields.io/badge/add--ons-11-111111?style=flat-square)

<img src="assets/showcase/hero.webp" alt="Your desktop is alive: the lock screen drops out of the notch as black goo" width="100%">

**[▶ Watch the one-minute film, with sound](assets/showcase/goo-shell-film-60s.mp4)**

</div>

goo-shell is a set of GNOME Shell extensions built around [Isle](https://github.com/zickrian/isle)'s island. Zorin's own
menus, dialogs and windows are still the ones doing the work. The extensions only change how they look and move: one
shared goo engine (spring physics plus a signed-distance shader) gives every piece the same black body, curved
shoulders, blobby spring motion and strands that stretch and snap back.

Nothing in Zorin's or GNOME's files is touched. Every part has its own switch, and a part that hits an error steps
aside so Zorin's normal version shows again.

---

## What's new in 0.0.3

- **Venom:** a second set of animations, made of wet goo, for the island, the GitHub panel, the dashboard, Alt+Tab, app
  windows, taskbar previews, desk pods and the top bar. **Lite**, the animations you know, stays the default. Switch in Goo
  Shell settings, under Goo motion › Parasite › **Animations**.
- **[The cat](#the-cat--goocat):** Ink lives among your widgets, with a day of its own, furniture and a ball of yarn.
- **[Light theme](#dark-or-light):** white goo, and Snow, a white cat.
- **[Desk pods](#desk-pods-your-desktop-files-folded-away--deskpods):** your desktop files in pods instead of loose icons. Off
  until you want them.
- **[Island tools](#island-tools--goo-shell):** a tour, a shortcut cheat sheet, clipboard history and search.
- **Notes and board:** a real note editor with pen colours and pictures, due dates, and cards linked to GitHub issues.
- **[GitHub pages](#code-github-at-a-glance-plus-your-branch-tree--codepulse):** read, comment on, approve and merge without
  leaving the desktop.
- **[Widgets](#widgets--deskwidgets):** a new gallery, and a set of their own for each wallpaper.
- **[One place for settings](#one-place-for-settings--goo-shell)**, with search, and [four goo speeds](#speed-and-what-it-costs).
- Works on GNOME 46 to 51.

---

## Gallery

### Dark or light

Everything is black goo with light text until you choose **Light** in Goo Shell settings, under Theme. Then the goo is white, the
desktop goes to its own light style with it, and the cat is Snow. Choosing Dark puts back what you had. GNOME's **Dark Style**
switch takes the goo back to dark too. The login screen is always dark.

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
- **And its own widgets.** The cards you add, move or remove while a wallpaper is on screen come back with it. Small
  boxes on each picture in the picker show where they sit. To keep one set on every wallpaper, press **Same widgets
  everywhere** in the picker.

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

### Widgets · `deskwidgets`

Black cards on the desktop that you pick yourself. Open the **widget gallery** from the Widgets tab in Isle Home, or
right-click the board button. Each card comes in two or three sizes, and you can add the same one twice.

| Widget | What it shows |
|---|---|
| Clock | Time, date and a second time zone |
| Calendar | The month and today's events |
| Weather | Now and the next hours |
| Music | Cover, title, play and skip |
| Today | Cards due today from your boards |
| Sticky note | One of your notes |
| Yarn | A ball to throw about the desktop. Your widgets are the walls |
| Bed, box, window, scratching post, food bowl | Furniture for [the cat](#the-cat--goocat) |
| GitHub | Reviews waiting for you and failed builds |
| System | CPU, memory, battery and temperature |
| Wi-Fi | The Wi-Fi doctor above |
| Updates | The Updates card above |

Each wallpaper can have its own set of cards (see [Wallpaper & feel](#wallpaper--feel--deskwidgets)).

You can [write your own](examples/widgets.md): a folder with two files, or a script that prints text. Other people's
widgets ask before they run.

**Installed before widgets existed?** Run the [install command](#install) again, then log out and back in.

### Desk pods: your desktop files, folded away · `deskpods`
<img src="assets/showcase/17-desk-pods.webp" alt="Desk pods on the left edge of the screen, one of them open" width="100%">

Instead of icons all over the desktop, a strip of black pods on the edge of the screen. Each pod shows how many things
are in it, and pours open when you click it.

- The first time, your desktop is sorted into pods by kind, and you choose to keep them or change them.
- Press **+** for your own: a **folder**, a **collection** of files and apps from anywhere, or **recent** files.
- Drag between pods, or out into a window. Rename a file or move it to the Trash from its menu.
- Sorting only changes what a pod shows: your files stay in the folders they are in.

Pods are **off** until you want them: Goo Shell settings › Desktop › switch **Desktop icons** off. Switch it on again and
your old icons are back. (On a desktop without icons, such as Fedora's, the switch is called **Desk pods**.)

### Code: GitHub at a glance, plus your branch tree · `codepulse`
<img src="assets/showcase/13-code.webp" alt="Code widget" width="100%">

A badge in the top bar counts what needs you. Its popup has these tabs:
- **Inbox**
- **Actions**, where failed runs expand
- **Pull requests** and **Issues**
- **Profile** and **Status**
- **Tree**, which draws the local branch graph of any repo in your project folders. **All repos** shows what is
  waiting to be pushed or pulled everywhere.

Open a pull request, an issue or a build as a full page: read the changes, comment, approve or merge, see which step of a
build failed with its log, and turn an issue into a card or a card into an issue. Merging asks first.

The GitHub side is a GNOME port of [Gitpulse](https://github.com/Muddyblack/kde-gitpulse) (MIT).

### The cat · `goocat`

Ink, a black cat, lives on your desktop, among your widgets. It is company, not a status light: it has its own day and asks
nothing of you.

- **Its day**: the clock decides what it does, the date decides where and how. It stretches in the morning, wanders from
  widget to widget, naps for long, plays in the evening and is asleep before midnight. No two days are the same.
- **At every widget something else**: its tail swings with the clock, it watches the rain and hides from thunder, sways to
  your music, stalks the Wi-Fi line, walks along the GitHub squares and picks at the corner of your notes, never changing them.
- **Furniture**: a bed, a box, a window with the sky of the hour, a scratching post and a food bowl that never needs filling.
  They are widgets: right-click one, open the gallery, and put them where you like.
- **Yarn**: throw the ball and it runs after it, bats it about and drags it a little way back. Twice a day at most it asks you
  for a game. If you are busy, it plays alone.
- **Never in the way**: it sits on the edges, clicks go to your widgets, and it moves when you use the one it is on. When
  windows cover the desktop it naps in the empty part of the taskbar, or of the top bar where there is no taskbar.
- **You**: it wakes up with a yawn when you come back, and stretches when you need a break. When a board card is due it goes up
  to the island and calls you. Pet it with a click, click twice for a paw, hold for a pounce, scroll for a roll. It sleeps when
  you are away or do not want to be disturbed.

With the light theme Snow, a white cat, takes its place; you can also pick either one for good.

It is not in screenshots, recordings or shared screens unless you say so. The cat is on from the start; Goo Shell settings has
a switch for all of it and one for each part.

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

### Island tools · `goo-shell`

- **A tour** the first time, of the things that are really on your screen, and **what is new** once after an update. Both can be
  seen again from the settings.
- **Shortcut cheat sheet** (`Super`+`/`): every shortcut from your live settings, with keys used twice marked.
- **Screenshots in notes and cards:** copy a screenshot and press `Ctrl`+`V` in a note or card. Agents can attach pictures too.
- **Clipboard history** (`Super`+`Shift`+`V`): Isle's history, plus save to a note or a card, pause for an hour and colour swatches. Isle keeps it on disk; Vicinae keeps its own too, which the pause does not cover.
- **Search and commands** in Vicinae: your notes, cards and GitHub projects, plus lock, dark mode, new note and the rest.

### One place for settings · `goo-shell`

The gear in Isle Home asks which you want: Isle's settings or Goo Shell's, where every add-on is, with search. Choose **Everyday** or **Developer**, save your setup to one file (no tokens, notes, folders or Wi-Fi names) and load it with a preview and undo, and match GNOME apps, the terminal and VS Code to the wallpaper's colour (each off until you switch it on).

### Speed, and what it costs

**Goo speed** in the settings has four steps, and each applies at once: **calm**, **normal**, **fast**, and **light**, which is as quick as
fast but leaves out the strands and ripples, for slower computers.

What it adds to the same desktop without goo-shell, as a share of **one** processor core. Measured on a laptop with Intel
graphics, at 3840×2400 and 60 frames a second:

| | Doing nothing | Opening and closing a menu every 2 seconds |
|---|---|---|
| Everything on: processor | +1.5% | +14% |
| Everything on: graphics | under 0.1% | +3% |

It uses about 60 MB of memory in the desktop. Desk pods, if you switch them on, are a small app of their own and take up
to 150 MB more. The widgets are the largest part when idle (+1%), the goo menus the largest part when a menu moves (+5%).
Not measured: battery life, and while a video plays. Measure your own with `tests/cost.sh <results folder>`.

<details><summary>Each add-on on its own</summary>

Measured once each, so anything within half a percent of zero, up or down, is noise.

| | Doing nothing | Menus | Memory |
|---|---|---|---|
| Taskbar goo (`blobbar`) | +0.2% | +0.5% | 3 MB |
| Bar styles (`barstyles`) | +0.1% | +0.1% | 1 MB |
| Bar readings (`barstats`) | +0.1% | −0.2% | 0 MB |
| Widgets and dashboard (`deskwidgets`) | +1.0% | +1.5% | 11 MB |
| GitHub (`codepulse`) | −0.4% | +0.6% | 0 MB |
| Goo menus and windows (`parasite`) | −0.2% | +4.5% | 4 MB |
| Lock screen (`lockrice`) | +0.1% | +0.2% | 0 MB |
| Island home (`islehome`) | −0.5% | +0.9% | 2 MB |
| Island launcher (`notchlaunch`) | −0.2% | +0.8% | 1 MB |
| Settings (`goo-shell`) | −0.2% | +0.8% | −2 MB |
| Cat (`goocat`) | +0.1% | −0.1% | 6 MB |
| Desk pods, the part inside GNOME (`deskpods`) | 0.0% | −0.2% | −3 MB |

</details>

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
| `extensions/deskwidgets@local` | The widgets and their gallery, the dashboard (notes and board), and the `notes` MCP server |
| `extensions/deskpods@local` | Desk pods: desktop files, folders and apps in a strip on the screen edge (off until you switch it on) |
| `extensions/codepulse@local` | The GitHub badge and the repo tree (a GNOME port of Gitpulse, MIT) |
| `greeter/` | The login screen: the goo greeter add-on and the login-screen theme |
| `config/` | Settings for every add-on (`dconf/`), the goo's own files (`home/`), the launcher theme (`launcher/`), the optional terminal setup (`dotfiles/`), and [`THIRD-PARTY.md`](config/THIRD-PARTY.md) |
| `assets/` | The lock-screen picture, small fonts, and the animations and films in this README |
| `tests/` | The headless GNOME Shell test harness and its scenarios |
| `get.sh` | The one-command web installer |
| `tools/` | The setup, install, restore, release-packing and code-checking scripts |

## Install

```sh
curl -fsSL https://github.com/exoxeph/goo-shell/releases/latest/download/get.sh | sh
```

Then log out and back in. Run it as yourself, not with `sudo`.

It downloads about 5 MB (not this repo), says what it is going to do, and asks before each step:

1. Remembers your current settings, so they can be put back.
2. Offers each missing add-on: [Isle](https://github.com/zickrian/isle) 1.9.1 (the island everything pours out of),
   [Open Bar](https://github.com/neuromorph/openbar), [Modern Clock](https://github.com/Tony-Rain/modern-clock-gnome) and
   [Lock screen background](https://github.com/sunwxg/gnome-shell-extension-unlockDialogBackground).
3. Installs goo-shell's add-ons.
4. Offers the goo look: dark theme, wallpaper and bar style.

**Update:** run the same command again. Goo Shell tells you when a newer release is out: once a day it
asks GitHub for the latest release number, and you can switch that off in its settings. **Uninstall:**

```sh
curl -fsSL https://github.com/exoxeph/goo-shell/releases/latest/download/get.sh | sh -s -- uninstall
```

Uninstall removes goo-shell's add-ons and puts your settings and files back as they were. Your notes stay, and so do
the third-party add-ons.

### What it works on

- **Zorin OS 18** (GNOME Shell 46, Wayland), where everything works and where it is used every day.
- **Ubuntu 24.04** (GNOME 46) and **GNOME Shell 47 to 51** on Fedora 41 to 45. These are tested on clean hidden desktops, not in daily use. The
  bottom taskbar goo and its stats need Zorin's taskbar, so they stay off. Isle closes GNOME's calendar as soon as it
  opens. Open Bar does not support GNOME 50 and 51 yet, so there goo-shell draws the bar's pills itself.
  The login screen (`greeter/`) is for Zorin only.
- **Isle 1.9.1** (or 1.8.6). The control centre stays off on other versions, so a newer Isle may need a goo-shell update
  first.

Optional: **[Vicinae](https://github.com/vicinaehq/vicinae)** (the launcher the Super key opens out of the notch), and
**Node.js** at `/usr/bin/node` (only for letting Claude Code and Codex use the Dashboard notes).

### From a clone

```sh
git clone https://github.com/exoxeph/goo-shell.git && cd goo-shell
tools/setup.sh install                 # the same steps as the one command
# or only some add-ons:  tools/install.sh parasite@local lockrice@local
```

To change things later, open **Goo Shell settings…** from the bar-style menu (the grid button in the top bar), or run
`gnome-extensions prefs goo-shell@local`. Every feature has its own switch.

## Restore the whole look

1. Install the add-ons listed under **Install** above.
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

## Privacy

Neither this repo nor its animations contain any personal data:
- Everything shown in the animations and films is demo data: the user, notes, boards, repos, the GitHub account, the Wi-Fi network
  and the weather city.
- While filming, the real user name and every network name are masked in every frame.
- Your own notes, tokens and folders stay on your machine. The settings in `config/` use placeholders for anything
  personal.

## Rules the code follows

[`CONTRIBUTING.md`](CONTRIBUTING.md) has all of them, the quick check (`tools/check.sh`) and which tests go with what. The main ones:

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
- **[Cat cursor](https://cat-cursor-xi.vercel.app/)**. The inspiration for a lively little cat on the desktop. Ink and Snow, and how they
  move, are our own.

Licensed GPL-3.0-or-later (see [`LICENSE`](LICENSE)). The parts ported from Gitpulse stay MIT; see each extension's `NOTICE`.
