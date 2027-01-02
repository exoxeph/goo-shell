# Guide

Everything Goo Shell does, part by part. To install it, see [Install](install.md).

To change anything, open **Goo Shell settings…** from the grid button in the top bar. Every part has its own switch.

**On this page:** [Lite or Venom](#lite-or-venom) · [Dark or light](#dark-or-light) · [Lock screen](#lock-screen--lockrice) · [Top-bar styles](#top-bar-styles--barstyles) · [Wallpaper & feel](#wallpaper--feel--deskwidgets) · [The island drips](#the-island-drips--parasite-island) · [Menus pour out of their button](#menus-pour-out-of-their-button--parasite-menus) · [Alt+Tab hangs from the island](#alttab-hangs-from-the-island--parasite-switcher) · [Dialogs hang from the island](#dialogs-hang-from-the-island--parasite-dialogs) · [Windows open and close as goo](#windows-open-and-close-as-goo--parasite-windows) · [Isle Home control centre](#isle-home-control-centre--islehome) · [Taskbar goo pills and live stats](#taskbar-goo-pills-and-live-stats--blobbar--barstats) · [Wi-Fi doctor](#wi-fi-doctor--deskwidgets) · [Updates](#updates--deskwidgets) · [Widgets](#widgets--deskwidgets) · [Desk pods](#desk-pods-your-desktop-files-folded-away--deskpods) · [Code](#code-github-at-a-glance-plus-your-branch-tree--codepulse) · [The cat](#the-cat--goocat) · [Dashboard](#dashboard-board-notes-and-agents--deskwidgets) · [Screen-share privacy](#screen-share-privacy--deskwidgets) · [Island tools](#island-tools--goo-shell) · [One place for settings](#one-place-for-settings--goo-shell) · [Speed, and what it costs](#speed-and-what-it-costs)

## Lite or Venom
<img src="../assets/readme/drop.webp" alt="The power-off box in Venom" width="720">

**Lite**, the default, is playful: things stretch, drip and snap back. **Venom** is made of wet goo, everywhere from
the menus to the lock screen. Switch in Goo Shell settings, under Goo motion › Parasite › **Animations**.

The login screen takes the mode you had when you installed it: run `greeter/install.sh` again after switching. The cat, the tour,
the cheat sheet, the clipboard list and the volume popup look the same in both.

## Dark or light

Everything is black goo with light text until you choose **Light** in Goo Shell settings, under Theme. Then the goo is white, the
desktop goes to its own light style with it, and the cat is Snow. Choosing Dark puts back what you had. GNOME's **Dark Style**
switch takes the goo back to dark too. The login screen is always dark.

## Lock screen · `lockrice`
<img src="../assets/readme/lock.webp" alt="Lock screen" width="720">

When you lock the screen, the notch drops a goo body on writhing strands. The body holds the clock, the weather and a
small mascot with something to say. When you unlock, the body is swallowed back into the notch, the padlock opens and
the mascot says hello. The login screen (`greeter/`) uses the same look.

## Top-bar styles · `barstyles`
<img src="../assets/readme/bar-styles.webp" alt="Bar styles" width="720">

There are four layouts for the top bar:
- **Spread** puts the icons at the edges.
- **Grouped** gathers them round the island.
- **One island** turns the whole bar into one capsule.
- **Bezel** gives the screen a black frame that the island drops out of. When a window needs that space, the island melts into the frame; it comes back down when the space is free.

Pick one from the four pictures in the grid button's menu. Each change animates into place.

## Wallpaper & feel · `deskwidgets`
<img src="../assets/readme/wallpaper.webp" alt="Wallpaper & feel" width="720">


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
- **And its own Look.** The Look row in the picker changes the widgets, the desk pods and the taskbar for the wallpaper
  on screen, in Lite and in Venom alike:
  - **Original**: black goo, as it always was. Every wallpaper has it until you choose another.
  - **Stealth**: matte, nearly black cards with thin edges.
  - **Smoke**: dark glass that lets the wallpaper through.
  - **Terminal**: thin frames with a name tag and typewriter letters. The taskbar calls your apps by name.
- Beside it you choose whether that wallpaper has pods and, except in Original, on which edge; and **Quiet icons**,
  taskbar icons in grey that get their colour back under the pointer.
- **Arrange** puts your widgets in order in one go, **Undo** takes that back, and **Tidy away** hides them for now.
- **And its own widgets.** The cards you add, move or remove while a wallpaper is on screen come back with it. Small
  boxes on each picture in the picker show where they sit. To keep one set on every wallpaper, press **Same widgets
  everywhere** in the picker.

## The island drips · `parasite` (island)
<img src="../assets/showcase/03-island-goo.webp" alt="Island goo" width="720">

When Isle's island grows or shrinks, it sheds goo. Drips form at its shoulders, stretch and snap back.

## Menus pour out of their button · `parasite` (menus)
<img src="../assets/readme/menus.webp" alt="Goo menus" width="720">

Quick Settings, the Zorin menu, tray menus and the Code popup grow out of the button that opened them as a goo body,
then drain back into it. The menu itself is still GNOME's own, so keyboard focus, accessibility and every item work as
before.

## Alt+Tab hangs from the island · `parasite` (switcher)
<img src="../assets/readme/alt-tab.webp" alt="Alt+Tab" width="720">

The app switcher drops out of the island on a strand. When you let go, it is pulled back up.

## Dialogs hang from the island · `parasite` (dialogs)
<img src="../assets/readme/dialogs.webp" alt="Dialogs" width="720">

The power-off dialog, password prompts and Alt+F2 hang from the island like a drop of ink. In Venom the drop falls, spreads
into the box and lets go.

## Windows open and close as goo · `parasite` (windows)
<img src="../assets/readme/windows.webp" alt="Window goo" width="720">

When an app opens, black goo seeps from its edges. When it closes, the goo swallows it.

## Isle Home control centre · `islehome`
<img src="../assets/readme/isle-home.webp" alt="Isle Home" width="720">

This adds cards to Isle's Home page: quick toggles, the bar style, the weather, the calendar and session actions. To
open it, click the system pill in the top bar.

The weather follows the city set in **GNOME Weather**. If no city is set, the card asks you to set one, and clicking it
opens GNOME Weather.

## Taskbar goo pills and live stats · `blobbar` + `barstats`
<img src="../assets/readme/taskbar.webp" alt="Taskbar" width="720">

Zorin's taskbar is drawn as black pills. The pill under the pointer swells, and window previews grow out of the bar on
living tendrils. On the right, `barstats` shows CPU, temperature, RAM, disk and network. The numbers have fixed widths,
so the pill never jitters, and it costs next to nothing at idle.

## Wi-Fi doctor · `deskwidgets`
<img src="../assets/readme/wifi-doctor.webp" alt="Wi-Fi doctor" width="720">

A desktop card that tells you **where** the slowness is. It times the delay to your router and to the internet, then
says one of three things:
- **Healthy**
- **Router slow**: it's this Wi-Fi, so reset it.
- **Provider slow**: your Wi-Fi is fine, so blame your provider.

It also has a speed test and a one-click Wi-Fi reset. The card sits on the desktop, under every window.

## Updates · `deskwidgets`
<img src="../assets/showcase/12-updates.webp" alt="Updates" width="720">

This card counts the system, Snap and Flatpak updates that are waiting and lists the biggest first. It only counts and
shows them: installing is always left to Zorin's own updater.

## Widgets · `deskwidgets`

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
| Focus | Twenty-five minutes of work, counted down. It goes on over a lock or a restart |
| GitHub | Reviews waiting for you and failed builds |
| Only on this laptop | Projects with files not committed or commits not uploaded, also in other branches. A click opens the project. Needs no sign-in |
| System | CPU, memory, battery and temperature |
| Wi-Fi | The Wi-Fi doctor above |
| Updates | The Updates card above |

Each wallpaper can have its own set of cards (see [Wallpaper & feel](#wallpaper--feel--deskwidgets)).

You can [write your own](../examples/widgets.md): a folder with two files, or a script that prints text. Other people's
widgets ask before they run.

**Installed before widgets existed?** Run the [install command](install.md) again, then log out and back in.

## Desk pods: your desktop files, folded away · `deskpods`
<img src="../assets/showcase/17-desk-pods.webp" alt="Desk pods on the left edge of the screen, one of them open" width="720">

Instead of icons all over the desktop, a strip of black pods on the edge of the screen. Each pod shows how many things
are in it, and pours open when you click it.

- The first time, your desktop is sorted into pods by kind, and you choose to keep them or change them.
- Press **+** for your own: a **folder**, a **collection** of files and apps from anywhere, or **recent** files.
- Drag between pods, or out into a window. Rename a file or move it to the Trash from its menu.
- Sorting only changes what a pod shows: your files stay in the folders they are in.

Pods are **off** until you want them: Goo Shell settings › Desktop › switch **Desktop icons** off. Switch it on again and
your old icons are back. (On a desktop without icons, such as Fedora's, the switch is called **Desk pods**.)

## Code: GitHub at a glance, plus your branch tree · `codepulse`
<img src="../assets/readme/code.webp" alt="Code widget" width="720">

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

## The cat · `goocat`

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

## Dashboard: board, notes and agents · `deskwidgets`
<img src="../assets/readme/board.webp" alt="Dashboard" width="720">

The board button in the top bar pours the island down over the whole screen. Inside are a kanban **board** and
**notes**, both kept as plain Markdown files in your notes folder. Esc drains it back, and the apps underneath are
never touched.

- **Quick capture**: a small pill takes a thought without opening anything.
- **Agents on the board**: Claude Code and Codex can work the board through the bundled `notes` MCP server. They add
  cards, claim one ("working since…") and comment, and you reply in the card's thread. It all updates live.

## Screen-share privacy · `deskwidgets`
<img src="../assets/showcase/15-privacy.webp" alt="Privacy while sharing" width="720">

While your screen is being shared (Meet, Discord, OBS…), the dashboard hides every card, note and comment. Quick
capture still works, with the text you type masked.

## Island tools · `goo-shell`

- **A tour** the first time, of the things that are really on your screen, and **what is new** once after an update. Both can be
  seen again from the settings.
- **Shortcut cheat sheet** (`Super`+`/`): every shortcut from your live settings, with keys used twice marked.
- **Screenshots in notes and cards:** copy a screenshot and press `Ctrl`+`V` in a note or card. Agents can attach pictures too.
- **Clipboard history** (`Super`+`Shift`+`V`): Isle's history, plus save to a note or a card, pause for an hour and colour swatches. Isle keeps it on disk; Vicinae keeps its own too, which the pause does not cover.
- **Search and commands** in Vicinae: your notes, cards and GitHub projects, plus lock, dark mode, new note and the rest.

## One place for settings · `goo-shell`

The gear in Isle Home asks which you want: Isle's settings or Goo Shell's, where every add-on is, with search. Choose **Everyday** or **Developer**, save your setup to one file (no tokens, notes, folders or Wi-Fi names) and load it with a preview and undo, and match GNOME apps, the terminal and VS Code to the wallpaper's colour (each off until you switch it on).

## Speed, and what it costs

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
