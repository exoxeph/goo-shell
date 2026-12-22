# Third-party parts the goo desktop uses

They are not stored in this repo. Reinstall them from their source, then run `tools/apply-config.sh` to restore their settings.

## GNOME Shell extensions (user-installed)

| Extension | UUID | Version | Source |
|---|---|---|---|
| Isle | `isle@zickrian.github.io` | 1.8.6 | https://github.com/zickrian/isle |
| Modern Clock | `modernclock@gnome-port` | 3.1 | https://github.com/Tony-Rain/modern-clock-gnome |
| Open Bar | `openbar@neuromorph` | 49 | https://github.com/neuromorph/openbar |
| Lock screen background | `unlockDialogBackground@sun.wxg@gmail.com` | 35 | https://github.com/sunwxg/gnome-shell-extension-unlockDialogBackground |

## Zorin and GNOME extensions used as they come (system packages)

- `zorin-taskbar@zorinos.com`
- `zorin-menu@zorinos.com`
- `zorin-desktop-icons@zorinos.com`
- `zorin-tiling-shell@zorinos.com`
- `zorin-appindicator@zorinos.com`
- `zorin-printers@zorinos.com`
- `user-theme@gnome-shell-extensions.gcampax.github.com`
- `drive-menu@gnome-shell-extensions.gcampax.github.com`
- `x11gestures@joseexposito.github.io`
- `GPU_profile_selector@lorenzo9904.gmail.com`

## Programs (installed in ~/.local/bin, not in git)

| Program | Version | Used for |
|---|---|---|
| isled | see Isle / upstream | Isle's helper service (music, timers, reminders) |
| isle-shelf | see Isle / upstream | Isle shelf helper |
| isle-whisper | see Isle / upstream | Isle voice helper |
| vicinae | ? | the launcher opened by the Super key (notchlaunch) |
| starship | starship 1.28.1 | shell prompt |
| atuin | atuin 18.29.0 (d57805f70157da858c3d7fb6644315cc7720f1dc) | shell history |
| fastfetch | fastfetch 2.73.1 (x86_64) | system info |
| blesh | see Isle / upstream | bash line editor (~/.local/share/blesh) |

## Fonts

- In `assets/fonts/`: isle, modernclock, nerd-symbols.
- Not in git (233 MB): JetBrains Mono Nerd Font, from https://www.nerdfonts.com/font-downloads. Merriweather comes from Google Fonts.
