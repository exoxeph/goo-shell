# Install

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

## What it works on

- **Zorin OS 18** (GNOME Shell 46, Wayland), where everything works and where it is used every day.
- **Ubuntu 24.04** (GNOME 46) and **GNOME Shell 47 to 51** on Fedora 41 to 45. These are tested on clean hidden desktops, not in daily use. The
  bottom taskbar goo and its stats need Zorin's taskbar, so they stay off. Isle closes GNOME's calendar as soon as it
  opens. Open Bar does not support GNOME 50 and 51 yet, so there goo-shell draws the bar's pills itself.
  The login screen (`greeter/`) is for Zorin only.
- **Isle 1.9.1** (or 1.8.6). The control centre stays off on other versions, so a newer Isle may need a goo-shell update
  first.

Optional: **[Vicinae](https://github.com/vicinaehq/vicinae)** (the launcher the Super key opens out of the notch), and
**Node.js** at `/usr/bin/node` (only for letting Claude Code and Codex use the Dashboard notes).

## From a clone

```sh
git clone https://github.com/exoxeph/goo-shell.git && cd goo-shell
tools/setup.sh install                 # the same steps as the one command
# or only some add-ons:  tools/install.sh parasite@local lockrice@local
```

To change things later, open **Goo Shell settings…** from the bar-style menu (the grid button in the top bar), or run
`gnome-extensions prefs goo-shell@local`. Every feature has its own switch.

## Restore the whole look

1. Install the add-ons listed under [Install](#install).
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
