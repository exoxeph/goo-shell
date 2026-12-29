<div align="center">

# Goo Shell

**Your desktop, poured.**<br>
Goo Shell turns the panels, windows and menus of Zorin OS 18 into living goo, and gives you a cat.

![Release](https://img.shields.io/github/v/release/exoxeph/goo-shell?style=flat-square&labelColor=15161f&color=e8e8f0&label=release)
![Zorin OS 18](https://img.shields.io/badge/Zorin_OS-18-e8e8f0?style=flat-square&labelColor=15161f&logo=zorin&logoColor=white)
![GNOME 46 to 51](https://img.shields.io/badge/GNOME-46_to_51-e8e8f0?style=flat-square&labelColor=15161f&logo=gnome&logoColor=white)
![GPL-3.0-or-later](https://img.shields.io/badge/license-GPL--3.0-e8e8f0?style=flat-square&labelColor=15161f)

<img src="assets/readme/hero.webp" alt="A web shoots out of the top bar, black goo runs down it and dries into a panel" width="100%">

**[Website](https://exoxeph.github.io/goo-shell/)** · **[Film](https://exoxeph.github.io/goo-shell/#film)** · **[Guide](docs/guide.md)** · **[Releases](https://github.com/exoxeph/goo-shell/releases)**

</div>

## Install

```sh
curl -fsSL https://github.com/exoxeph/goo-shell/releases/latest/download/get.sh | sh
```

Then log out and back in. It downloads about 5 MB, asks before each step and doesn't need `sudo`. Run it again to update.
[Uninstalling, other systems and manual setup](docs/install.md)

## A closer look

| | |
|:---:|:---:|
| <img src="assets/readme/windows.webp" alt="A window pulled up from the taskbar in black goo"><br>**Windows** get reeled in from the taskbar | <img src="assets/readme/board.webp" alt="A task board coming down over the desktop"><br>**Board and notes** come down over everything |
| <img src="assets/readme/lock.webp" alt="The lock screen hanging from the top bar"><br>**The lock screen** drops out of the notch | <img src="assets/readme/menus.webp" alt="The Zorin menu pouring out of its button"><br>**Menus** pour from the button you pressed |
| <img src="assets/readme/pods.webp" alt="A pod of files opening at the edge of the screen"><br>**Desk pods** hold your loose files, once you switch them on | <img src="assets/readme/wallpaper.webp" alt="Picking a wallpaper from the island"><br>**Wallpapers** bring their own colour and widgets |
| <img src="assets/readme/drop.webp" alt="A drop of black goo falls from the top bar and spreads into the power-off box"><br>**Power off** falls as a heavy drop, in Venom | <img src="assets/readme/gallery.webp" alt="Goo runs down threads and dries into the widget gallery"><br>**The widget gallery** comes down on a web, in Venom |

## What you get

- **Two moods.** Lite is playful and the default. Venom, in the picture at the top, is wet and shoots webs, from the menus and
  sliders to the lock and login screens. Both come in dark and light.
- **A cat.** Ink naps on your widgets, plays in the evening and asks for nothing.
- **Widgets.** Clock, weather, music, GitHub, a Wi-Fi doctor and more, or [write your own](examples/widgets.md).
- **A board and notes** in plain Markdown files, which Claude Code and Codex can work on too.
- **GitHub in the top bar.** Read, approve and merge a pull request without opening a browser.
- **Clipboard history** on `Super`+`Shift`+`V`, and every shortcut on `Super`+`/`.

The [guide](docs/guide.md) covers every part.

## Good to know

- **It's still your desktop.** GNOME's own menus and windows do the work, and no system files are changed. Each part has its own
  switch, and one that hits an error steps aside.
- **Where it works.** It's used every day on Zorin OS 18. Ubuntu 24.04 and GNOME 47 to 51 on Fedora are tested, but not in daily use,
  and go without the [taskbar goo](docs/install.md#what-it-works-on).
- **What it costs.** About 1.5% of one processor core at rest, and 60 MB of memory. [All the numbers](docs/guide.md#speed-and-what-it-costs)
- **How it's made.** Much of the code was written with AI. [How it works](docs/how-it-works.md) · [Contributing](CONTRIBUTING.md)

## The film

<a href="https://exoxeph.github.io/goo-shell/#film"><img src="assets/readme/film.webp" alt="Watch Cat & Mouse: a giant goo cat looks down at a small mouse pointer" width="100%"></a>

**Cat & Mouse**, a four-minute cartoon about a tidy mouse pointer and a black cat. Click to watch it, with sound.

## Credits

The island is [Isle](https://github.com/zickrian/isle) by zickrian, and the GitHub panel started as
[Gitpulse](https://github.com/Muddyblack/kde-gitpulse) by Muddyblack. [Everyone else](docs/credits.md) who made this possible.

GPL-3.0-or-later. Found a problem? [Tell me](https://github.com/exoxeph/goo-shell/issues).
