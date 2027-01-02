// SPDX-License-Identifier: GPL-3.0-or-later
// The "Only on this laptop" card with projects of nobody: work that is only here, all backed up, and still looking; in every look and size.
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import St from 'gi://St';

const DAY = 86400;

export function projectsOfNobody(state = 'waiting') {
    const path = name => `/nowhere/${name}`, web = 'https://example.com', line = (name, more) => ({key: path(name), project: path(name), path: path(name), name, web, files: 0, commits: 0, ...more});
    const recent = ['lighthouse-site', 'tide-tables', 'harbour-radio', 'old-thesis', 'dotfiles', 'recipes'].map((name, i) => line(name, {lastCommit: Date.now() / 1000 - i * i * 2.2 * DAY, kept: i === 3}));
    if (state === 'looking')
        return {loaded: false, total: 0, kept: 0, waiting: [], recent: []};
    if (state === 'safe')
        return {loaded: true, total: 6, kept: 0, waiting: [], recent};
    return {loaded: true, total: 10, kept: 1, recent, waiting: [line('sea-chart-renderer', {files: 180, commits: 3}), line('weather-buoy', {files: 17}),
        line('weather-buoy', {key: 'buoy:solar', branch: 'solar', commits: 1}), line('boat-log', {all: true, web: ''})]};
}

/** The Code add-on tells of these from now on; gives the function that changes the state. */
export function pretend() {
    const pulse = Main.extensionManager.lookup('codepulse@local').stateObj, told = new Set();
    let state = 'waiting';
    Object.assign(pulse, {asked: 0, kept: [], refreshProjects: () => pulse.asked++, keepHere: key => pulse.kept.push(key),
        watchProjects: tell => (told.add(tell), tell(projectsOfNobody(state)), () => told.delete(tell))});
    return {pulse, told, set: now => {
        state = now;
        told.forEach(tell => tell(projectsOfNobody(state)));
    }};
}

export async function projects({note, wait, shot}) {
    const check = (ok, name) => note((ok ? 'PASS ' : 'FAIL ') + name);
    const {looks, widgets: host} = globalThis.__deskwidgetsTest, scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
    const {pulse, told, set} = pretend(), entry = host.catalog.get('projects');
    host.preferences.set_string('widgets-place', 'wallpaper');
    // nobody touches this desktop: after a minute the cards would rest, in the middle of a check
    host.monitor.remove_watch(host.watch);
    host.watch = 0;
    const find = (actor, fn) => fn(actor) ? [actor] : actor.get_children().flatMap(child => find(child, fn));
    const button = (card, name) => find(card.actor, a => a instanceof St.Button && a.accessible_name?.startsWith(name));
    for (const skin of ['original', 'stealth', 'smoke', 'terminal']) {
        [...host.live.keys()].forEach(id => host.remove(id));
        host.preferences.set_boolean('wifi-enabled', false);
        host.preferences.set_boolean('updates-enabled', false);
        looks.setLook({skin});
        await wait(1500);
        const places = {}, ids = ['small', 'medium', 'large'].map((size, i) => {
            const id = host.add(entry, size, {});
            places[id] = {x: [150, 400, 860][i], y: 200};
            return id;
        });
        host.preferences.set_string('positions', JSON.stringify(places));
        for (const state of ['waiting', 'safe', 'looking']) {
            set(state);
            host.pause(false);
            await wait(1800);
            await shot(`projects-${skin}-${state}`);
            for (const id of ids) {
                const {card, failed, item} = host.live.get(id), [x, y] = card.actor.get_transformed_position(), [w, h] = card.actor.get_transformed_size();
                const out = find(card.actor, a => a instanceof St.Button || a instanceof St.Label).filter(a => {
                    const [ax, ay] = a.get_transformed_position(), [aw, ah] = a.get_transformed_size();
                    return ax < x - 1 || ax + aw > x + w + 1 || ay + ah > y + h + 1;
                });
                check(!failed && !out.length, `${skin} ${state} ${item.size} ${Math.round(w / scale)}x${Math.round(h / scale)}${out.length ? ' out: ' + out.map(a => a.text ?? a.accessible_name) : ''}`);
            }
        }
        set('waiting');
        host.pause(false);
        await wait(600);
        const {card} = host.live.get(ids[1]), [pin] = button(card, 'Meant to stay'), [term] = button(card, 'Terminal');
        check(pin && term && pin.get_parent().opacity === 0, `${skin}: the buttons wait for the pointer`);
        pin.grab_key_focus();
        await wait(300);
        check(pin.get_parent().opacity === 255 && find(card.actor, a => a.text === 'Meant to stay').length === 1, `${skin}: and say what they do`);
        await shot(`projects-${skin}-near`);
        pulse.kept.length = 0;
        pin.emit('clicked', 1);
        check(pulse.kept.join() === '/nowhere/sea-chart-renderer', `${skin}: marks it: ${pulse.kept}`);
        global.stage.set_key_focus(null);
        const lines = told.size, was = button(card, 'Open sea-chart')[0];
        set('waiting');
        check(button(card, 'Open sea-chart')[0] === was, `${skin}: the same news leaves the lines alone`);
        ids.forEach(id => host.remove(id));
        check(lines === 3 && told.size === 0, `${skin}: nobody listens after they are gone: ${lines} ${told.size}`);
    }
}
