// SPDX-License-Identifier: GPL-3.0-or-later
// Adapted from Isle's HomePage.fit and homeLayout, Copyright (C) 2026 zickrian.
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Gio from 'gi://Gio';
import St from 'gi://St';
import {controls, actions} from './controls.js';
import {dimensions, measure, panel} from './panel.js';
import {weather} from './weather.js';
import {oneGear} from './gear.js';

const widths = {
    controls: [[390, 426], [430, 472]],
    weather: [[188, 204], [208, 230]],
    actions: [[176, 192], [192, 216]],
};

function check(ok, why) {
    if (!ok)
        throw new Error(why);
}

function method(object, key, count) {
    check(typeof object?.[key] === 'function' && object[key].length === count, key);
}

export async function rulesFor(extension) {
    check(['1.8.6', '1.9.1'].includes(extension.metadata?.['version-name']), 'version');
    const src = extension.dir.get_child('src');
    const load = file => import(src.get_child(file + '.js').get_uri());
    const [rules, playback, compat, expanded] = await Promise.all(['homeRules', 'playback', 'compat', 'expanded'].map(load));
    for (const [key, n] of [['cardWidths', 1], ['balancedRows', 2], ['islandRoom', 1]])
        method(rules, key, n);
    method(playback, 'showsClosed', 1);
    method(compat, 'px', 1);
    method(compat, 'displayScale', 0);
    check(expanded.BOTTOM_PADDING === 20 && expanded.PAGE_HEIGHT === 150 &&
        expanded.LARGE_PAGE_HEIGHT === 210, 'page dimensions');
    check(rules.GAP === 8 && rules.EDGE === 20 && rules.PAGE_TOP === 6 &&
        rules.SIZES?.standard?.page === 150 && rules.SIZES?.large?.page === 210 &&
        rules.SIZES.standard.least === 600 && rules.SIZES.large.least === 720 &&
        Array.isArray(rules.CARD_PAGES) && rules.CARD_PAGES.includes('music') &&
        Object.keys(widths).every(key => !rules.CARD_PAGES.includes(key)), 'homeRules');
    for (const key of rules.CARD_PAGES) {
        for (const large of [false, true]) {
            const pair = rules.cardWidths(key, large);
            check(Array.isArray(pair) && pair.length === 2 && pair.every(Number.isFinite), 'card widths');
        }
    }
    return {...rules, showsClosed: playback.showsClosed, px: compat.px,
        displayScale: compat.displayScale, bottom: expanded.BOTTOM_PADDING};
}

export function inspect(controller) {
    const island = controller?._island;
    const view = controller?._expanded;
    check(controller?.constructor.name === 'Controller' && island instanceof St.Widget &&
        island.constructor.name === 'Island' && island.name === 'isleIsland' && island.get_stage() === global.stage, 'island');
    check(view instanceof St.BoxLayout && view.constructor.name === 'ExpandedView' &&
        island.contains(view) && view.page instanceof St.Widget, 'ExpandedView');
    for (const key of ['expand', '_holdOpen', 'collapse'])
        method(controller, key, 0);
    for (const [key, n] of [['pageNamed', 1], ['showPage', 1], ['_syncWidth', 0], ['_fitHome', 2]])
        method(view, key, n);
    const home = view.pageNamed('home');
    check(home instanceof St.Widget && home.constructor.name === 'HomePage' && view.contains(home) &&
        home.name === 'home' && typeof home.available === 'boolean' && typeof home.active === 'boolean' &&
        home._row instanceof St.Widget && home._row.constructor.name === 'HomeRow' &&
        home._row.get_parent() === home && Array.isArray(home._row.rows) &&
        home._empty instanceof St.Label && home._cards instanceof Map && Array.isArray(home._shown) &&
        typeof home._extraHeight === 'number' && typeof home._large === 'boolean' &&
        home._settings instanceof Gio.Settings && home._settings.settings_schema.has_key('home-cards') &&
        typeof home.hidden === 'boolean' && '_width' in home &&
        home.daemon?.state && !Object.hasOwn(home, 'fit'), 'HomePage');
    for (const [key, n] of [['fit', 1], ['_build', 2], ['_startCard', 1], ['markCold', 0],
        ['onActivate', 0], ['onDeactivate', 0]])
        method(home, key, n);
    for (const [name, entry] of home._cards) {
        check(!Object.hasOwn(widths, name) && entry.actor instanceof St.Button &&
            entry.actor.get_parent() === home._row && entry.actor.has_style_class_name('isle-home-card') &&
            typeof entry.update === 'function', 'card ' + name);
    }
    method(controller, '_expandedHeader', 0);
    method(view, 'syncHeight', 0);
    method(view, '_syncPageHeights', 0);
    check(home.layout_manager instanceof Clutter.BinLayout && home._row.visible &&
        Number.isFinite(home.pageHeight) && home.extraHeight === home._extraHeight &&
        Number.isFinite(view.pageHeight) && !home._cards.has('idleMusic') &&
        GObject.signal_lookup('extra-height-changed', home.constructor.$gtype) &&
        GObject.signal_lookup('settings-requested', view.constructor.$gtype), 'page sizing');
    for (const [name, type] of [['music', 'MediaPage'], ['calendar', 'CalendarPage'],
        ['notifications', 'NotificationsPage']]) {
        const page = view.pageNamed(name);
        check(page instanceof St.Widget && page.constructor.name === type && view.contains(page), type);
    }
    const media = view.pageNamed('music');
    method(media, 'homeCard', 0);
    method(media, '_buildEmpty', 0);
    check('homeShown' in media, 'music visibility');
    method(view.pageNamed('calendar'), 'busyDays', 1);
    method(home, '_calendarCard', 1);
    method(home, '_notificationsCard', 0);
    return {controller, view, home, island};
}

// Use Isle's balanced rows first. A wide first card can leave a balanced
// split too wide even when the same cards fit with one fewer on that row.
export function layout(names, display, rules) {
    const {large, height, header} = display;
    const {EDGE, PAGE_TOP, GAP} = rules;
    const room = rules.islandRoom(display);
    const size = rules.SIZES[large ? 'large' : 'standard'];
    const step = size.page - PAGE_TOP + GAP;
    const limit = Math.max(1, 1 + Math.floor((height - size.page) / step));
    const pair = name => widths[name]?.[Number(large)] ?? rules.cardWidths(name, large);
    const width = (row, i = 0) => row.reduce((sum, name) => sum + pair(name)[i] + GAP, 2 * EDGE - GAP);
    const packed = [];
    for (const name of names) {
        if (!packed.length || width([...packed.at(-1), name]) > room) {
            if (packed.length >= limit || width([name]) > room)
                break;
            packed.push([]);
        }
        packed.at(-1).push(name);
    }
    const cards = packed.flat();
    const even = rules.balancedRows(cards, packed.length);
    const rows = even.every(row => width(row) <= room) ? even : packed;
    const wanted = Math.max(size.least, header, ...rows.map(row => width(row, 1)));
    return {cards, rows, pair, width: Math.min(room, 2 * Math.ceil(wanted / 2)),
        extra: step * Math.max(0, rows.length - 1)};
}

export function attach(target, settings, rules, fail) {
    const {controller, home, view} = target;
    const original = home.fit;
    let last;
    const added = new Map();
    let grid = null;

    function release() {
        grid?.release();
        grid = null;
        home._shown = home._shown.filter(name => !added.has(name));
        home._lines = null;
        for (const [name, entry] of added) {
            entry.stop();
            home._cards.delete(name);
            entry.actor.destroy();
        }
        added.clear();
    }

    function emptyPlayer(page) {
        const child = page._buildEmpty();
        check(child instanceof St.BoxLayout && child.has_style_class_name('isle-empty'), 'music empty state');
        const actor = new St.Button({child, can_focus: true, accessible_name: 'Music',
            style_class: 'isle-home-card ih-empty-music', clip_to_allocation: true});
        actor.connect('clicked', () => view.showPage('music'));
        return {name: 'idleMusic', actor, stop() {}, update() {}};
    }

    function build(name, page) {
        if (name === 'controls')
            return controls(grid ? rules.px : null, () => view.emit('settings-requested'), () => controller.collapse());
        if (name === 'actions')
            return actions(() => controller.collapse(), Boolean(grid));
        if (name === 'weather')
            return weather(Boolean(grid));
        if (name === 'idleMusic')
            return emptyPlayer(view.pageNamed('music'));
        const entry = home._build(name, page);
        check(entry?.actor instanceof St.Button && entry.actor.get_parent() === home._row &&
            typeof entry.update === 'function', 'build ' + name);
        return entry;
    }

    function plan(display, byName) {
        const enabled = key => settings.get_boolean(key);
        const music = rules.showsClosed(home.daemon.state.nowPlaying);
        if (grid) {
            const cards = [];
            if (enabled('actions'))
                cards.push('actions');
            if (enabled('controls'))
                cards.push('controls');
            if (byName.has('music'))
                cards.push(music ? 'music' : 'idleMusic');
            if (enabled('weather'))
                cards.push('weather');
            for (const name of ['calendar', 'notifications']) {
                if (byName.has(name))
                    cards.push(name);
            }
            const header = controller._expandedHeader() / rules.px(1);
            check(Number.isFinite(header) && header >= 0, 'expanded header');
            const height = (controller._monitor?.height ?? Infinity) / rules.px(1);
            return {cards, ...dimensions(display, rules, header, height)};
        }
        const picked = home._settings.get_strv('home-cards');
        const names = [...byName.keys()].filter(name => rules.CARD_PAGES.includes(name) &&
            picked.includes(name) && (music || name !== 'music'));
        if (enabled('weather'))
            names.splice(names.indexOf('music') + 1, 0, 'weather');
        if (enabled('controls'))
            names.unshift('controls');
        if (enabled('actions'))
            names.push('actions');
        if (controller._monitor)
            display.height += Math.max(0, controller._monitor.height / (2 * rules.px(1)) - 16);
        return layout(names, display, rules);
    }

    function fit(input) {
        check(Array.isArray(input?.pages) && typeof input.large === 'boolean' &&
            Number.isFinite(input.monitor) && Number.isFinite(input.header) &&
            input.zoom > 0 && input.height > 0 && input.pages.every(page => page instanceof St.Widget &&
                typeof page.name === 'string') && (!controller._monitor || Number.isFinite(controller._monitor.height)), 'fit arguments');
        last = input;
        const {pages, ...display} = input;
        const centre = settings.get_string('layout') === 'control-centre';
        if (centre !== Boolean(grid)) {
            release();
            if (centre)
                grid = panel(target, rules);
        }
        if (!centre && !Object.keys(widths).some(key => settings.get_boolean(key)))
            return original.call(home, input);
        const byName = new Map(pages.map(page => [page.name, page]));
        const {cards, rows, pair, width, extra} = plan(display, byName);
        const resized = home._large !== display.large;
        home._width = Math.ceil(rules.px(width) / 2) * 2;
        home._large = display.large;
        const lines = grid ? 'centre' : rows.map(row => row.length).join();
        const heightChanged = home._extraHeight !== extra;
        const was = home._shown;
        if (!heightChanged && !resized && was.join() === cards.join() &&
            lines === home._lines && home._empty.visible === !cards.length)
            return;
        for (const name of cards) {
            if (home._cards.has(name))
                continue;
            const entry = build(name, byName.get(name));
            if (Object.hasOwn(widths, name) || name === 'idleMusic') {
                added.set(name, entry);
                home._row.add_child(entry.actor);
            }
            home._cards.set(name, entry);
        }
        for (const [name, entry] of home._cards)
            entry.actor.visible = cards.includes(name);
        if (grid) {
            grid.arrange(cards);
        } else {
            cards.forEach((name, i) => home._row.set_child_at_index(home._cards.get(name).actor, i));
            home._row.rows = rows.map(row => row.map(name => ({
                actor: home._cards.get(name).actor, widths: pair(name),
            })));
            home._row.queue_relayout();
        }
        home._lines = lines;
        home._shown = cards;
        home._empty.visible = !cards.length;
        if (home.active) {
            for (const name of was.filter(key => !cards.includes(key)))
                home._cards.get(name).stop?.();
            for (const name of cards) {
                if (!was.includes(name))
                    home._startCard(home._cards.get(name));
                else if (resized)
                    home._cards.get(name).update();
            }
        }
        // This signal can synchronously ask for preferredWidth again.
        // Publish the finished layout before telling Isle to resize.
        if (heightChanged) {
            home._extraHeight = extra;
            home.emit('extra-height-changed');
        }
        home.markCold();
    }

    function wrapped(input) {
        try {
            fit(input);
        } catch (error) {
            fail(error);
        }
    }
    home.fit = wrapped;
    target.refresh = () => view._syncWidth();
    target.measure = () => grid ? grid.measure() : measure(target, rules);
    const ungear = oneGear(view, controller);
    target.restore = () => {
        ungear();
        if (home.fit === wrapped)
            delete home.fit;
        release();
        if (last && home.hidden)
            original.call(home, last);
        view._syncWidth();
    };
}
