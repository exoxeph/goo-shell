// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {current, Signals} from './signals.js';

const gallery = () => Main.extensionManager.lookup('deskwidgets@local')?.stateObj?.widgets?.gallery;

// Only reached after rulesFor and inspect accept this version and controller.
// Insert a sibling, never a page. Isle owns the page indices and keyboard order.
export function widgetTab(target) {
    const {view, controller} = target;
    const row = view._tabsBox;
    const calendar = view._tabs?.find?.(t => t.page?.name === 'calendar');
    if (!(row instanceof St.BoxLayout) || calendar?.tab?.get_parent() !== row || !calendar.icon)
        return null;
    const signals = new Signals();
    const icon = new St.Icon({gicon: Gio.FileIcon.new(Gio.File.new_for_uri(import.meta.url).get_parent()
        .get_child('icons').get_child('widgets-symbolic.svg')), icon_size: calendar.icon.icon_size});
    const inner = new St.BoxLayout({style_class: 'isle-tab-box'});
    inner.add_child(icon);
    const tab = new St.Button({style_class: 'isle-tab', accessible_name: 'Widgets', child: inner,
        track_hover: true, can_focus: true, y_align: Clutter.ActorAlign.CENTER});
    const tint = () => icon.opacity = tab.hover || tab.has_style_pseudo_class('active') ? 255 : 170;
    signals.watch(target.island);
    signals.connect(tab, 'notify::hover', tint);
    signals.connect(tab, 'clicked', () => {
        const menu = gallery();
        if (!menu)
            return;
        if (menu.root)
            return menu.close();
        controller._holdOpen();
        // Keep the live tabs above the gallery without showing the old page behind the pour.
        const {island} = target;
        const clipped = typeof island.has_clip === 'function' ? island.has_clip() : island.has_clip;
        const clip = clipped ? island.get_clip() : null;
        const [, top] = row.get_transformed_position();
        const [, y] = island.get_transformed_position();
        // Isle holds Escape as a shortcut while open, which would take it from the gallery. Lend it out.
        const escape = !!controller._escape;
        const restore = () => {
            if (escape)
                controller._syncEscape(true);
            if (!current(island))
                return;
            if (clip)
                island.set_clip(...clip);
            else
                island.remove_clip();
        };
        menu.open(null, {tab, row, tabs: view._tabs, tint, restore});
        if (menu.origin?.tab === tab && escape)
            controller._syncEscape(false);
        if (menu.origin?.tab === tab)
            island.set_clip(-island.width, 0, 3 * island.width, top + row.height + 6 *
                St.ThemeContext.get_for_stage(global.stage).scale_factor - y);
    });
    function sync() {
        if (!current(tab) || !current(row))
            return;
        const children = row.get_children().filter(child => child !== tab);
        const index = children.indexOf(calendar.tab);
        if (index >= 0 && row.get_children()[index + 1] !== tab)
            row.set_child_at_index(tab, index + 1);
        tab.visible = !!gallery() && calendar.tab.visible;
        tint();
        view._syncWidth();
    }
    row.insert_child_above(tab, calendar.tab);
    signals.connect(calendar.tab, 'notify::visible', sync);
    signals.connect(Main.extensionManager, 'extension-state-changed', (_, ext) => {
        if (ext.uuid === 'deskwidgets@local')
            sync();
    });
    signals.connect(row, 'child-added', (_, child) => {
        if (child === calendar.tab)
            sync();
    });
    sync();
    return {tab, destroy() {
        if (gallery()?.origin?.tab === tab)
            gallery().close(true);
        signals.clear();
        current(tab)?.destroy();
    }};
}
