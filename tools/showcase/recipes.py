"""The README GIFs: which frames, which zooms, which captions. Boxes are logical pixels (x, y, w, h) of 1920x1200.

Clip timings (ms) come from each run's frames.txt; Parasite's stepped clips are spaced evenly at 50 fps."""
from edit import Clip, Seg, FULL

LOCK_BODY = (176, 0, 1568, 980)
TOP = (480, 0, 960, 600)


def gifs(runs):
    """Every GIF, newest feature first (edit.py stops once it has made the ones asked for, so a single new GIF
    can be made without the other scenes' frames)."""
    yield wallpaper(runs)
    yield from classic(runs)


def wallpaper(runs):
    """16. Wallpaper & feel: Isle's button, the picker pouring out, a wallpaper flooding out of the island, a colour and
    a bar style of its own, another wallpaper keeping its own, back again, draining away."""
    lk = Clip(runs, 'looks', 'looks')
    isle, panel, middle = (440, 0, 1040, 650), (380, 0, 1160, 725), (240, 0, 1440, 900)
    a = lk.t(30)   # the first wallpaper is clicked; then 3.6 s wave, 1.4 s colour, 2.6 s bar, 3.8 s, 3.8 s, close
    return {'name': '16-wallpaper-feel.gif', 'fps': 12, 'segments': [
        Seg(lk, still=2, dur=1300, box=isle, title='Wallpaper & feel', caption='the wallpaper button in Isle'),
        Seg(lk, start=lk.t(4), end=lk.t(28), speed=0.6, box=panel, title='Picker', caption='pours out of the island'),
        Seg(lk, start=a, end=a + 3600, angled=True, title='Wallpaper',
            caption='floods out of the island, the clock takes its colour'),
        Seg(lk, start=a + 3600, end=a + 5000, box=middle, title='Feel', caption='pin a colour for this wallpaper'),
        Seg(lk, start=a + 5000, end=a + 7600, speed=1.2, box=middle, title='Bar', caption='and its own bar style',
            xfade=0),
        Seg(lk, start=a + 7600, end=a + 11400, speed=1.3, title='Another wallpaper', caption='keeps its own colour and bar'),
        Seg(lk, start=a + 11400, end=a + 15200, speed=1.3, title='Back again', caption='its colour and bar come with it'),
        Seg(lk, start=a + 15200, end=None, hold=500, box=panel, title='Click outside',
            caption='it drains back into the island'),
    ]}


def classic(runs):
    out = []
    out.append(hero(runs))

    def clip(run, name, even=None):
        return Clip(runs, run, name, even)

    # 1. lock screen
    lock = clip('lock', 'lock')
    out.append({'name': '01-lock.gif', 'fps': 15, 'size': (864, 540), 'segments': [
        Seg(lock, still=0, dur=900, angled=True, title='Lock', caption='Super+L'),
        Seg(lock, start=lock.t(2), end=lock.t(24), speed=0.35, box=FULL, box_to=LOCK_BODY, move=(0, 0.7),
            title='Lock', caption='the notch drops a goo body on strands'),
        Seg(lock, start=lock.t(24), end=lock.t(110), speed=2.0, box=LOCK_BODY,
            title='Lock', caption='clock, weather and a mascot with something to say', xfade=0),
        Seg(lock, start=lock.t(206), end=lock.duration, speed=0.8, hold=700, box=TOP,
            title='Unlock', caption='swallowed back up, and a hello'),
    ]})

    # 3. the island drips
    isl = clip('island', 'island')
    out.append({'name': '03-island-goo.gif', 'segments': [
        Seg(isl, start=isl.t(1), end=isl.t(14), speed=0.4, box=(380, 0, 1160, 725), title='Island',
            caption='drips as it grows'),
        Seg(isl, start=isl.t(58), end=isl.t(74), speed=0.4, hold=300, box=TOP, title='Island',
            caption='and as it shrinks back'),
    ]})

    # 9. Isle Home
    out.append({'name': '09-isle-home.gif', 'segments': [
        Seg(isl, still=0, dur=600, angled=True, title='Isle Home', caption='click the system pill'),
        Seg(isl, start=isl.t(1), end=isl.t(20), speed=0.6, angled=True, title='Isle Home',
            caption='toggles, weather, calendar, notifications', xfade=0),
        Seg(isl, still=40, dur=2200, box=(380, 0, 1160, 725), box_to=(480, 30, 600, 375), move=(0.15, 0.85),
            title='Isle Home', caption='quick controls and the bar style'),
        Seg(isl, still=40, dur=1800, box=(480, 30, 600, 375), box_to=(660, 250, 640, 400), move=(0.1, 0.8),
            title='Isle Home', caption='weather and calendar', xfade=0),
    ]})
    # 11. Wi-Fi doctor, 12. Updates
    wifi = clip('widgets', 'wifi')
    upd = clip('widgets', 'updates')
    WIFI = (1472, 50, 430, 472)
    UPD = (1472, 610, 430, 470)
    out.append({'name': '11-wifi-doctor.gif', 'fps': 12, 'segments': [
        Seg(wifi, still=0, dur=1300, angled=True, title='Wi-Fi doctor', caption='a desktop card, under your windows'),
        Seg(wifi, still=0, dur=1800, box=WIFI, card=True, title='Healthy', caption='router and internet both fast'),
        Seg(wifi, still=1, dur=2600, box=WIFI, card=True, title='Router slow', caption="it's this Wi-Fi: reset it"),
        Seg(wifi, still=2, dur=2600, box=WIFI, card=True, title='Provider slow', caption='Wi-Fi is fine, blame the provider'),
    ]})
    out.append({'name': '12-updates.gif', 'fps': 12, 'segments': [
        Seg(upd, still=1, dur=2400, box=UPD, card=True, title='Updates', caption='system, Snap and Flatpak, biggest first'),
        Seg(upd, still=0, dur=1600, box=UPD, card=True, title='Updates', caption='all up to date'),
        Seg(upd, still=2, dur=1600, box=UPD, card=True, title='Updates', caption="and honest when it can't check"),
    ]})
    # 4. menus
    mq = clip('menus', 'menu-quick', even=50)
    mz = clip('menus', 'menu-zorin', even=50)
    Q = (1020, 0, 760, 475)
    Z = (0, 575, 1000, 625)
    f = 20   # ms per stepped frame
    out.append({'name': '04-menus.gif', 'fps': 25, 'segments': [
        Seg(mq, still=0, dur=700, angled=True, title='Parasite', caption="Zorin's own menus, poured as goo"),
        Seg(mq, start=0, end=34 * f, speed=0.5, box=FULL, box_to=Q, move=(0, 0.45), title='Quick Settings',
            caption='grows out of its button', xfade=200),
        Seg(mq, start=34 * f, end=61 * f, speed=1, box=Q, xfade=0, title='Quick Settings', caption='grows out of its button'),
        Seg(mq, start=61 * f, end=mq.duration, speed=0.5, box=Q, xfade=0, title='Quick Settings', caption='and drains back in'),
        Seg(mz, start=0, end=34 * f, speed=0.5, box=Z, title='Zorin menu', caption='pours up from its taskbar pill'),
        Seg(mz, start=34 * f, end=61 * f, speed=1, box=Z, xfade=0, title='Zorin menu', caption='pours up from its taskbar pill'),
        Seg(mz, start=61 * f, end=mz.duration, speed=0.5, hold=300, box=Z, xfade=0, title='Zorin menu',
            caption='and is swallowed back'),
    ]})
    # 2. bar styles (modes switched at these clip times); a wide strip at 1:1 so the bar reads
    bar = clip('barstyles', 'bar')
    L, C, R = (0, 0, 960, 330), (480, 0, 960, 330), (960, 0, 960, 330)
    WIDE = (0, 0, 1920, 660)
    out.append({'name': '02-bar-styles.gif', 'fps': 15, 'size': (960, 330), 'segments': [
        Seg(bar, start=0, end=1900, speed=0.8, box=WIDE, box_to=L, move=(0.35, 0.7), title='Spread',
            caption='icons out at the edges'),
        Seg(bar, start=1900, end=1900, hold=900, box=L, box_to=R, move=(0, 0.9), xfade=0, title='Spread',
            caption='icons out at the edges'),
        Seg(bar, start=1950, end=4000, box=C, title='Grouped', caption='gathered round the island'),
        Seg(bar, start=4100, end=6100, box=C, title='One island', caption='the whole bar is one capsule'),
        Seg(bar, start=6150, end=8800, box=WIDE, box_to=C, move=(0.4, 0.85), title='Bezel',
            caption='a black frame the island drops out of'),
    ]})
    # 5. Alt+Tab
    sw = clip('switcher', 'switcher', even=50)
    SW = (340, 0, 1120, 700)
    out.append({'name': '05-alt-tab.gif', 'fps': 25, 'segments': [
        Seg(sw, still=0, dur=700, angled=True, title='Alt+Tab', caption='three apps open'),
        Seg(sw, start=0, end=40 * f, speed=0.5, box=FULL, box_to=SW, move=(0, 0.35), title='Alt+Tab',
            caption='the switcher drops out of the island'),
        Seg(sw, start=40 * f, end=95 * f, speed=1, box=SW, xfade=0, title='Alt+Tab', caption='hanging on a strand'),
        Seg(sw, start=95 * f, end=125 * f, speed=0.5, hold=400, box=SW, xfade=0, title='Alt+Tab',
            caption='let go, and it is pulled back up'),
    ]})
    # 6. dialogs
    dg = clip('dialogs', 'dialog', even=50)
    DG = (340, 0, 1240, 775)
    out.append({'name': '06-dialogs.gif', 'fps': 25, 'segments': [
        Seg(dg, start=0, end=36 * f, speed=0.5, box=FULL, box_to=DG, move=(0, 0.3), title='Dialogs',
            caption='Power Off drops out of the island'),
        Seg(dg, start=36 * f, end=80 * f, speed=1, box=DG, xfade=0, title='Dialogs', caption='hanging like a drop of ink'),
        Seg(dg, start=100 * f, end=130 * f, speed=0.5, hold=500, box=DG, xfade=0, title='Dialogs',
            caption='Cancel, and it is drawn back in'),
    ]})
    # 7. windows
    wn = clip('windows', 'window', even=50)
    WN = (0, 16, 480, 580)   # stops short of the date on the wallpaper (it turned midnight while filming)
    out.append({'name': '07-windows.gif', 'fps': 25, 'segments': [
        Seg(wn, start=0, end=40 * f, speed=0.5, box=WN, card=True, title='Windows', caption='an app opens: goo seeps from its edges'),
        Seg(wn, start=40 * f, end=60 * f, speed=1, box=WN, card=True, xfade=0, title='Windows', caption='an app opens: goo seeps from its edges'),
        Seg(wn, start=90 * f, end=wn.duration, speed=0.5, hold=500, box=WN, card=True, title='Windows',
            caption='it closes: the goo swallows it'),
    ]})
    # 8. overview
    ov = clip('overview', 'overview', even=50)
    OV = (560, 0, 800, 500)
    out.append({'name': '08-overview.gif', 'fps': 25, 'segments': [
        Seg(ov, still=0, dur=600, angled=True, title='Activities', caption='open the overview'),
        Seg(ov, start=0, end=22 * f, speed=0.4, box=FULL, box_to=OV, move=(0.2, 1), title='Activities',
            caption='search and workspaces grow out of the island'),
        Seg(ov, start=22 * f, end=45 * f, speed=1, box=OV, xfade=0, title='Activities',
            caption='search and workspaces grow out of the island'),
        Seg(ov, start=46 * f, end=ov.duration, speed=0.8, hold=300, box=OV, box_to=FULL, move=(0.3, 0.9), xfade=0,
            title='Activities', caption='and are drawn back up when you leave'),
    ]})
    # 10. taskbar + stats
    tb = clip('taskbar', 'taskbar')
    st = clip('taskbar', 'stats')
    TB = (0, 760, 704, 440)
    out.append({'name': '10-taskbar.gif', 'fps': 15, 'caption_top': True, 'segments': [
        Seg(tb, still=0, dur=800, angled=True, title='Taskbar', caption="Zorin's taskbar as black goo pills"),
        Seg(tb, start=0, end=tb.duration, speed=1.3, hold=600, box=TB, title='Taskbar',
            caption='a swell under the pointer, previews on tendrils'),
        Seg(st, still=0, dur=900, box=(1376, 1150, 544, 50), card=True, title='Bar stats',
            caption='CPU, temperature, RAM, disk, network'),
        Seg(st, still=3, dur=900, box=(1376, 1150, 544, 50), card=True, xfade=0, title='Bar stats',
            caption='CPU, temperature, RAM, disk, network'),
        Seg(st, still=5, dur=900, box=(1376, 1150, 544, 50), card=True, xfade=0, title='Bar stats',
            caption='CPU, temperature, RAM, disk, network'),
    ]})
    # 14. dashboard, 15. screen-share privacy
    dopen = clip('dashboard', 'dash-open')
    dboard = clip('dashboard', 'dash-board')
    dcap = clip('dashboard', 'dash-capture')
    dag = clip('dashboard', 'dash-agent')
    dsh = clip('dashboard', 'dash-share')
    BOARD = (30, 90, 1180, 738)
    DRAWER = (1150, 90, 770, 481)
    CAP = (480, 0, 960, 600)
    pour = [Seg(dopen, start=0, end=dopen.t(9), speed=0.3, hold=200, title='Dashboard',
                caption='the island pours down over the screen')]
    drain = []
    try:
        dp, dd = clip('dashpour', 'pour'), clip('dashpour', 'drain')
        pour = [Seg(dp, start=0, end=dp.t(16), speed=0.25, hold=200, title='Dashboard',
                    caption='the island pours down over the screen')]
        drain = [Seg(dd, start=0, end=dd.t(16), speed=0.25, hold=600, title='Esc',
                     caption='and it drains back into the island')]
    except (SystemExit, FileNotFoundError):
        pass
    out.append({'name': '14-dashboard.gif', 'fps': 15, 'segments': [
        Seg(dopen, still=0, dur=700, angled=True, title='Dashboard', caption='the board button in the top bar'),
        *pour,
        Seg(dboard, still=0, dur=2200, box=FULL, box_to=BOARD, move=(0.2, 0.8), title='Board + notes',
            caption='plain Markdown files, kanban on the left', xfade=0),
        Seg(dcap, start=0, end=dcap.duration, speed=1.0, hold=500, box=CAP, title='Quick capture',
            caption='a thought, without opening anything'),
        Seg(dag, still=1, dur=1500, box=BOARD, title='Claude Code', caption='adds a card through the notes MCP server'),
        Seg(dag, still=2, dur=1700, box=BOARD, title='Claude Code', caption='claims it: working since…', xfade=0),
        Seg(dag, still=4, dur=1800, box=DRAWER, title='Claude Code', caption='asks in the card thread'),
        Seg(dag, still=5, dur=1600, box=DRAWER, title='You', caption='reply right there', xfade=0),
        Seg(dag, still=6, dur=1800, box=FULL, title='Done', caption='finished, with a summary, all live'),
        *drain,
    ]})
    out.append({'name': '15-privacy.gif', 'fps': 12, 'segments': [
        Seg(dag, still=7, dur=1600, box=FULL, title='Dashboard', caption='your board and notes'),
        Seg(dsh, still=0, dur=2600, box=FULL, title='Screen sharing', caption='every card, note and comment is hidden'),
        Seg(dsh, still=1, dur=1400, box=FULL, title='Sharing stopped', caption='everything is back'),
    ]})
    # 13. Code
    try:
        cd = clip('code', 'code')
        POP = (240, 30, 1440, 900)
        # the last eleven frames are stills: inbox, actions, pulls, issues, profile, status, actions with a run open,
        # all repos (tree), one repo, the repo picker, all repos again
        n = len(cd.paths)
        inbox, actions, pulls, issues, profile, status, drawer, tree0, repo, picker, allrepos = range(n - 11, n)
        out.append({'name': '13-code.gif', 'fps': 15, 'segments': [
            Seg(cd, still=0, dur=700, angled=True, title='Code', caption='a GitHub badge in the top bar'),
            Seg(cd, start=cd.t(1), end=cd.t(9), speed=0.4, box=FULL, box_to=POP, move=(0.3, 1), title='Code',
                caption='its popup pours out as goo'),
            Seg(cd, still=inbox, dur=1400, box=POP, title='Inbox', caption='what needs you, newest first', xfade=0),
            Seg(cd, still=drawer, dur=1600, box=POP, title='Actions', caption='failed runs open up in place'),
            Seg(cd, still=pulls, dur=1300, box=POP, title='Pull requests', caption='yours and the ones waiting on you'),
            Seg(cd, still=profile, dur=1500, box=POP, title='Profile', caption='contributions at a glance'),
            Seg(cd, still=status, dur=1300, box=POP, title='Status', caption="GitHub's own status"),
            Seg(cd, still=repo, dur=2200, box=POP, box_to=(240, 60, 960, 600), move=(0.2, 0.8), title='Tree',
                caption='the branch graph of a local repo'),
            Seg(cd, still=allrepos, dur=1900, box=POP, title='All repos', caption='what to push or pull, everywhere'),
        ]})
    except (SystemExit, FileNotFoundError):
        pass   # not filmed yet
    return out


def hero(runs):
    """The top of the README: the best moments on the floating, tilted screen."""
    c = lambda run, name, even=None: Clip(runs, run, name, even)
    lock, isl = c('lock', 'lock'), c('island', 'island')
    mq, sw = c('menus', 'menu-quick', even=50), c('switcher', 'switcher', even=50)
    dp, dboard, dag = c('dashpour', 'pour'), c('dashboard', 'dash-board'), c('dashboard', 'dash-agent')
    f = 20
    return {'name': 'hero.gif', 'size': (1200, 750), 'fps': 15, 'segments': [
        Seg(lock, start=lock.t(1) + 40, end=lock.t(22), speed=0.4, angled=True, box=(240, 0, 1440, 900),
            title='goo-shell', caption='the lock screen drops out of the notch'),
        Seg(isl, start=isl.t(1), end=isl.t(14), speed=0.5, hold=500, angled=True, title='Isle Home',
            caption='the island opens, dripping'),
        Seg(mq, start=0, end=40 * f, speed=0.5, hold=300, angled=True, box=(720, 0, 1200, 750), title='Menus',
            caption='pour out of their button'),
        Seg(sw, start=0, end=45 * f, speed=0.5, hold=300, angled=True, title='Alt+Tab', caption='hangs from the island'),
        Seg(dp, start=0, end=dp.t(16), speed=0.3, angled=True, title='Dashboard', caption='the island pours down'),
        Seg(dboard, still=0, dur=1000, angled=True, title='Dashboard', caption='board and notes', xfade=0),
        Seg(dag, still=5, dur=1600, angled=True, title='Agents', caption='Claude Code works a card, live'),
    ]}
