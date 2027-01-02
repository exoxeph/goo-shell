# Working on Goo Shell

Bug reports, fixes and better animations are all welcome. This page is what keeps twelve add-ons one project.

## Before a commit

```sh
tools/check.sh      # a few seconds: unit tests, lint, shared copies, dead code
```

Then run the hidden-desktop checks of what you touched. They never use your own desktop:

```sh
tests/cats.sh /tmp/results <scenario> <scenario>...     # side by side, four at a time; more makes timing checks fail
```

Some have checks, some only leave pictures in the results folder: compare those with `tests/compare.py <before> <after>`.

| You touched | Scenarios |
|---|---|
| Cat, yarn | `cat catroom catlock catwork catedge catdue catnap yarn yarncat yarnaway` |
| Cat on the desktop, its furniture | `pethome petout petlock petswap petroom petwork petdesk pethours pethands` |
| Widgets, gallery, wallpapers | `deskwidgets gallery widget-sets sticky` |
| Dashboard, notes | `dashboard editor cardclick` |
| Goo: menus, dialogs, windows | `parasite dialogs parasite-switches` |
| Taskbar goo and stats, bar styles | `bar bezel tuck stylemenu identity-taskbar identity-life` |
| Isle Home | `islehome islehome-bezel islandgoo` |
| Code / GitHub | `codepulse` |
| Launcher | `pourprobe` |
| Lock screen | `lock`, and `tests/greeter.sh`: it shares files with the login screen |
| Settings, tour, shortcuts | `tools clicks guidenew guidenews guidelock` |
| Desk pods | `tests/pods.sh` |
| Anything that draws or runs on a timer | `tests/cost.sh <results> none <add-on>`, before and after |
| The goo in `parasite@local/venom/` | `thrift venomaside`; `hoard`, with and without `KEYFILE_SET="org/gnome/shell/extensions/parasite:style='venom'"`, prints what each animation costs |
| Shell API that differs per GNOME version | `tools/package.sh`, then `tests/stranger/checks.sh <results> gnome50 <scenario>` |
| Install, update, first start | `tools/package.sh`, then `tests/install-test.sh` and `tests/stranger/update.sh` |

`tests/stranger/` installs what is in `dist/`. Without `tools/package.sh` first it tests the previous version.

## Where code goes

- **An add-on is on its own.** It is installed in a folder of its own and imports nothing from another.
- **New colours are written for the dark theme.** The light one is made from them (`flip.js`). A stylesheet and the goo's shader
  turn over by themselves; a colour set in code goes through `ink()` from `tone.js`, asked for while drawing, not at the top of a
  file. What must look the same in both (a photo, a dimmed background, a colour someone chose) stays out of `ink()`, or gets
  `/* both tones */` before its CSS rule. What lies on Isle's island or the top bar is turned as a whole: no `ink()` there.
- **Shared code has one source.** What two add-ons need is one file, listed in `tools/copies.sh`. Edit the first file of its
  line, then run `tools/copies.sh`. Look there before writing a spring, a goo body, a signal list or weather code.
- **Add-ons ask each other politely.** Through `Main.extensionManager.lookup(uuid)?.stateObj` and a method made for it, and each works
  when the other is missing or off.
- **Numbers apart from GNOME.** What can be decided without the shell (positions, states, parsing) is a file without `gi://` imports,
  with a unit test. `goocat@local/spot.js` and `mind.js` are the pattern.
- **New things are new files, not new branches.** A widget is a folder in `deskwidgets@local/widgets/` that nothing else has to know;
  a part of an add-on is a class with `destroy()`. A list of data beats a chain of `if`s.
- **A file over about 500 lines** is doing two jobs. Split it by job when you next work on it.

## What every change keeps

- `disable()` undoes everything `enable()` did: signals, timers, actors, files being watched. GNOME calls it at every lock. It can
  also call either one twice in a row.
- Idle costs nothing. Listen for a change instead of asking on a timer; stop the clock when nothing moves.
- Draw only what can be seen. What is covered, empty or see-through is hidden, a sheet is no larger or finer than what is on it, and an
  effect goes when the movement ends. Mind what brings it back: a lock or an error may come at any moment.
- A frame has 16.7 ms, on a laptop's own graphics chip, at 200% and in both themes. A hidden desktop does not wait for the chip, so its frames look
  smooth when a real screen would drop them: read the graphics time.
- Measure the layout when it was laid out anew, not at every frame. Load once what several parts need.
- Goo **is** the movement: it stretches, carries, lets go. Goo drawn beside a normal animation looks stuck on.
- "Reduce animation" is honoured, and a feature has a switch in Goo Shell settings.
- Files of GNOME or Zorin packages are never edited, and Zorin's own session mode never overridden.
- Works on GNOME 46 to 51, with and without Zorin's taskbar.
- No personal details: no names, places, networks, tokens or home folder paths, in code, pictures or commits.

## Tests

- Fix a bug by first writing the check that fails because of it.
- Compare speed in turns (A, B, B, A) and one at a time: `tests/turns.sh`. Side by side, or as the chip gets warm, the same code differs by half.
- A check counts (clocks, sheets, sizes, what is left). Milliseconds are for people to read.
- Wait for the event, not for a number of seconds.
- A check that fails is a finding until you know why. Measure what moved before changing the check.
