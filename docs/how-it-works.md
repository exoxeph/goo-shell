# How it works

For people who want to read or change the code.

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
| `config/` | Settings for every add-on (`dconf/`), the goo's own files (`home/`), the launcher theme (`launcher/`), the optional terminal setup (`dotfiles/`), and [`THIRD-PARTY.md`](../config/THIRD-PARTY.md) |
| `assets/` | The lock-screen picture, small fonts, and the animations and films in the README and guide |
| `tests/` | The headless GNOME Shell test harness and its scenarios |
| `get.sh` | The one-command web installer |
| `tools/` | The setup, install, restore, release-packing and code-checking scripts |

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

## Rules the code follows

[`CONTRIBUTING.md`](../CONTRIBUTING.md) has all of them, the quick check (`tools/check.sh`) and which tests go with what. The main ones:

- Never edit files owned by Zorin or GNOME packages, and never change Zorin's own session mode.
- Every add-on cleans up completely in `disable()`, because GNOME disables extensions at the lock screen.
- Being idle costs nothing: animations run only while something moves, and the desktop cards pause under maximised
  or fullscreen windows.

## Privacy

Neither this repo nor its animations contain any personal data:
- Everything shown in the animations and films is demo data: the user, notes, boards, repos, the GitHub account, the Wi-Fi network
  and the weather city.
- While filming, the real user name and every network name are masked in every frame.
- Your own notes, tokens and folders stay on your machine. The settings in `config/` use placeholders for anything
  personal.
