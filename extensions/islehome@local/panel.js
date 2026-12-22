// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

// Ask for no minimum, just like HomeRow. Otherwise an SSID or song title
// can widen the whole island during its opening animation.
export const Surface = GObject.registerClass(
class IsleHomeSurface extends St.Widget {
    _init(arrange) {
        super._init({x_expand: true, y_expand: true, clip_to_allocation: true});
        this.arrange = arrange;
    }

    vfunc_get_preferred_width(_forHeight) {
        return [0, 0];
    }

    vfunc_get_preferred_height(_forWidth) {
        return [0, 0];
    }

    vfunc_allocate(bounds) {
        this.set_allocation(bounds);
        const [width, height] = bounds.get_size();
        if (width > 0 && height > 0)
            this.arrange(Math.floor(width), Math.floor(height));
    }
});

export function place(actor, x, y, width, height) {
    if (actor?.visible && width > 0 && height > 0)
        actor.allocate(Clutter.ActorBox.new(x, y, x + width, y + height));
}

export function dimensions(display, rules, header, monitorHeight) {
    const size = rules.SIZES[display.large ? 'large' : 'standard'];
    const room = rules.islandRoom(display);
    const width = Math.min(room, Math.max(display.large ? 990 : 900, 2 * Math.ceil(display.header / 2)));
    const ceiling = monitorHeight - 16;
    const height = Math.min(ceiling, Math.max(584, Math.round(width / 1.36)));
    const page = Math.max(size.page, Math.floor(height - header - rules.bottom));
    return {width, extra: page - size.page};
}

// Keep the native music player at the top. The weather and calendar
// share the rest, with the calendar aligned to the Bar style preview.
export function geometry(names, width, height, scale, large) {
    const px = n => Math.round(n * scale);
    const has = name => names.includes(name);
    const groups = [['controls'], ['music', 'idleMusic', 'weather', 'calendar'], ['notifications']]
        .map(group => group.filter(has)).filter(group => group.length);
    const gap = Math.min(px(16), Math.floor(width / 24), Math.floor(height / 22));
    const strip = has('actions') ? Math.min(px(44), Math.floor(height / 10)) : 0;
    const space = height - strip;
    const columns = [];
    const boxes = {};
    if (strip)
        boxes.actions = [0, 0, Math.min(width, px(198)), strip - Math.floor(strip / 4)];
    const inner = width - gap * (groups.length - 1);
    groups.forEach((group, index) => {
        const before = Math.round(inner * index / groups.length);
        const x = before + gap * index;
        const w = Math.round(inner * (index + 1) / groups.length) - before;
        columns.push(group);
        let available = space - gap * (group.length - 1);
        let y = strip;
        group.forEach((name, at) => {
            const left = group.length - at;
            const player = name === 'music' || name === 'idleMusic';
            const h = player && left > 1
                ? Math.min(Math.floor(available / left), px(large ? 162 : 138))
                : Math.round(available / left);
            boxes[name] = [x, y, w, h];
            available -= h;
            y += h + gap;
        });
    });
    return {boxes, columns};
}

function move(actor, parent) {
    const old = actor.get_parent();
    if (old === parent)
        return;
    old.remove_child(actor);
    parent.add_child(actor);
}

function rect(actor, scale) {
    const [x, y] = actor.get_transformed_position();
    const [w, h] = actor.get_transformed_size();
    return {x: x / scale, y: y / scale, width: w / scale, height: h / scale};
}

function union(rects) {
    const x = Math.min(...rects.map(r => r.x));
    const y = Math.min(...rects.map(r => r.y));
    return {x, y, width: Math.max(...rects.map(r => r.x + r.width)) - x,
        height: Math.max(...rects.map(r => r.y + r.height)) - y};
}

export function measure(target, rules, columns = null) {
    const scale = rules.displayScale();
    const {home, view, island} = target;
    const cards = {};
    const publicName = name => name === 'idleMusic' ? 'music' : name;
    for (const name of home._shown)
        cards[publicName(name)] = rect(home._cards.get(name).actor, scale);
    return {
        layout: columns ? 'control-centre' : 'isle-row',
        scale, panel: rect(view, scale), island: rect(island, scale),
        columns: (columns ?? []).map(group => union(group.map(name => cards[publicName(name)]))),
        cards,
    };
}

export function panel(target, rules) {
    const {home} = target;
    let columns = [];
    let names = [];
    let placeholder = null;
    let previousText;
    const host = new Surface((width, height) => {
        const layout = geometry(names, width, height, rules.px(1), home._large);
        columns = layout.columns;
        for (const [name, bounds] of Object.entries(layout.boxes))
            place(home._cards.get(name).actor, ...bounds);
    });
    host.style_class = 'ih-centre';
    home.add_child(host);
    home._row.hide();
    home._row.rows = [];

    function arrange(cards) {
        names = cards;
        columns = [];
        for (const [key, entry] of home._cards)
            move(entry.actor, cards.includes(key) ? host : home._row);
        cards.forEach((name, i) => host.set_child_at_index(home._cards.get(name).actor, i));
        if (!placeholder && cards.includes('notifications')) {
            const body = home._cards.get('notifications').body;
            const quiet = body instanceof St.BoxLayout && body.get_last_child();
            const text = quiet instanceof St.BoxLayout && quiet.get_last_child();
            if (!(text instanceof St.Label) || !text.has_style_class_name('isle-home-quiet'))
                throw new Error('notification empty state');
            placeholder = text;
            previousText = text.text;
            text.text = 'Nothing new';
        }
        host.queue_relayout();
    }

    return {
        arrange,
        measure: () => measure(target, rules, columns),
        release() {
            if (placeholder)
                placeholder.text = previousText;
            for (const actor of host.get_children())
                move(actor, home._row);
            home._row.show();
            host.destroy();
        },
    };
}
