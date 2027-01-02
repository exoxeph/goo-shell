// SPDX-License-Identifier: GPL-3.0-or-later
// A look per wallpaper: switching looks and wallpapers brings back exactly what each had, and tells the others once.
import Gio from 'gi://Gio';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export async function skins({note, wait, shot}) {
    const check = (ok, name) => note((ok ? 'PASS ' : 'FAIL ') + name);
    let looks, host, prefs;
    const bind = () => {
        ({looks, widgets: host} = globalThis.__deskwidgetsTest);
        prefs = host.preferences;
    };
    bind();
    const background = new Gio.Settings({schema_id: 'org.gnome.desktop.background'});
    const folder = Gio.File.new_for_path('/usr/share/backgrounds');
    const files = folder.enumerate_children('standard::name', 0, null), walls = [];
    for (let info; (info = files.next_file(null));) {
        if (/\.(jpe?g|png)$/i.test(info.get_name()))
            walls.push(folder.get_child(info.get_name()).get_path());
    }
    const [A, B] = walls.sort();
    const wall = async path => {
        const uri = Gio.File.new_for_path(path).get_uri();
        background.set_string('picture-uri', uri);
        background.set_string('picture-uri-dark', uri);
        await wait(1500);
    };
    const wear = async skin => {
        looks.setLook({skin});
        await wait(1500);
    };
    // in which order they are written down does not matter
    const live = () => JSON.stringify([prefs.get_string('widgets-skin'), Object.entries(JSON.parse(prefs.get_string('positions'))).sort(([a], [b]) => a < b ? -1 : 1)]);
    const move = async (id, x, y) => {
        prefs.set_string('positions', JSON.stringify({...JSON.parse(prefs.get_string('positions')), [id]: {x, y}}));
        await wait(700);
    };

    await wall(A);
    for (const id of [...host.live.keys()])
        host.remove(id);
    prefs.set_string('wallpaper-widgets', '{}');
    await wait(400);
    const clock = host.add(host.catalog.get('clock'), 'small', {});
    host.add(host.catalog.get('calendar'), 'small', {});
    await wait(2000);
    check(looks.dress.now?.skin === 'original' && prefs.get_string('widgets-skin') === 'original', 'nothing chosen is Original');
    const original = live(), before = prefs.get_string('wallpaper-looks');
    const told = [];
    const stop = looks.dress.watch(now => told.push(now));
    check(told.length === 1, 'who asks hears the look at once');

    looks.setLook({skin: 'neon', side: 4});
    await wait(500);
    check(looks.chosen.skin === 'original' && told.length === 1, 'a look that does not exist is refused');

    const own = {};
    for (const skin of ['stealth', 'smoke', 'terminal']) {
        const had = told.length;
        await wear(skin);
        // Smoke's glass follows once it is made
        const most = skin === 'smoke' ? 2 : 1;
        check(told.length > had && told.length <= had + most && told.at(-1).skin === skin && !!told.at(-1).glass === (skin === 'smoke'), `${skin}: told once`);
        await move(clock, 200 + had * 60, 320);
        own[skin] = live();
        await shot('skins-' + skin);
    }
    host.pause(true);
    await wear('stealth');
    const card = [...host.grid._items.values()].find(item => item.id === clock)?.card.instance;
    check(card?.body.get_n_children() > 0, 'a card that comes while nobody is there is not empty');
    host.pause(false);
    await wear('original');
    check(live() === original, 'Original comes back exactly');
    await wear('smoke');
    check(live() === own.smoke, 'Smoke comes back exactly');

    for (let i = 0; i < 30 && !looks.dress.now.glass; i++)
        await wait(100);
    const had = told.length;
    await wall(B);
    check(prefs.get_string('widgets-skin') === 'original' && live() === original, 'a wallpaper without a look is Original, with the places of Original');
    check(told.length === had + 1 && told.at(-1).skin === 'original', `a new wallpaper is told once (${told.slice(had).map(d => [d.skin, d.accent, !!d.glass])})`);
    await move(clock, 96, 480);
    const second = live();
    await wall(A);
    check(live() === own.smoke, 'the wallpaper left has its look and places');
    await wear('terminal');
    check(live() === own.terminal, 'and those of its other looks');
    await wall(B);
    check(live() === second, 'the other wallpaper is as it was');

    prefs.set_boolean('widgets-everywhere', true);
    await wait(600);
    await wall(A);
    check(prefs.get_string('widgets-skin') === 'terminal', 'the same widgets everywhere still follow the look');
    await wall(B);
    check(live() === second, 'and go back');
    prefs.set_boolean('widgets-everywhere', false);
    await wait(1200);
    await wall(A);
    check(live() === own.terminal, 'switched off, the wallpaper has its own again');

    await Main.extensionManager.disableExtension('deskwidgets@local');
    await wait(1200);
    await Main.extensionManager.enableExtension('deskwidgets@local');
    await wait(3000);
    bind();
    check(live() === own.terminal && looks.dress.now?.skin === 'terminal', 'switched off and on, nothing is lost');
    const heard = told.length;
    stop();
    await wear('original');
    check(live() === original && told.length === heard, 'back to Original, and who stopped listening hears nothing');
    // the same colour on both: only the picture is another
    for (const path of [B, A])
        looks.remember(path, {skin: 'smoke', feel: '#3fa7d6'});
    await wall(A);
    await wait(1500);
    const glass = looks.glass.piece(0, 0);
    await wall(B);
    await wait(1500);
    check(!!glass && looks.glass.piece(0, 0) && looks.glass.piece(0, 0) !== glass, 'Smoke\u2019s glass is of the wallpaper on screen');
    const first = () => [...host.grid._items.values()].find(item => item.id === clock)?.card.instance.body.get_first_child(), face = first();
    looks.changed();
    await wait(1000);
    check(!!face && first() === face, 'cards whose colour stays are not built again');
    check(Object.keys(JSON.parse(before)).every(key => key in JSON.parse(prefs.get_string('wallpaper-looks'))), 'the other wallpapers kept theirs');
}
