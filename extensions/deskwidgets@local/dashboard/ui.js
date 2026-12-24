import St from 'gi://St';
import {VERTICAL} from '../box.js';
import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import Gio from 'gi://Gio';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export const center = Clutter.ActorAlign.CENTER;
export const box = (vertical = false, style_class = 'db-row', props = {}) =>
    new St.BoxLayout({...(vertical && VERTICAL), style_class, ...props});
export const label = (text, style_class = 'db-label') =>
    new St.Label({text, style_class, y_align: center});
export const spacer = () => new St.Widget({x_expand: true});
export function wrap(text, style) {
    const actor = label(text, style);
    actor.clutter_text.line_wrap = true;
    actor.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
    actor.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
    return actor;
}
export function button(text, fn, style_class = 'db-button') {
    const actor = new St.Button({label: text, can_focus: true, style_class, y_align: center});
    actor.connect('clicked', () => {
        try {
            fn();
        } catch (e) {
            Main.notifyError('Dashboard', e.message);
        }
    });
    return actor;
}
export function add(parent, ...children) {
    for (const child of children)
        parent.add_child(child);
    return parent;
}
export function scroll(child, horizontal = false) {
    const view = new St.ScrollView({x_expand: true, y_expand: true, overlay_scrollbars: true});
    view.set_policy(horizontal ? St.PolicyType.AUTOMATIC : St.PolicyType.NEVER, St.PolicyType.AUTOMATIC);
    view.set_child(child);
    return view;
}
export function conflict(doc) {
    return add(box(), label(doc.error || 'Changed on disk', 'db-alert'),
        button('Keep mine', () => doc.flush(true)), button('Load theirs', () => doc.load()));
}
export function link(title, url) {
    return button(title, () => Gio.AppInfo.launch_default_for_uri(url,
        global.create_app_launch_context(0, -1)), 'db-button db-link');
}
export function editor(text, hint, mono = false) {
    const entry = new St.Entry({text, hint_text: hint, can_focus: true, x_expand: true,
        style_class: 'db-editor' + (mono ? ' db-mono' : '')});
    const t = entry.clutter_text;
    t.single_line_mode = false;
    t.activatable = false;
    t.line_wrap = true;
    t.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
    t.ellipsize = Pango.EllipsizeMode.NONE;
    // Only the text itself takes a click; the padding, or an empty box, must too.
    entry.connect('button-press-event', () => {
        entry.grab_key_focus();
        return false;
    });
    return entry;
}
// An editor that fills its panel and scrolls. The entry takes only its wrapped
// text height so St cannot centre it in the empty space.
export function paper(entry) {
    const content = box(true, 'db-row', {reactive: true});
    const viewport = scroll(content);
    viewport.style_class = 'db-paper';
    entry.y_align = Clutter.ActorAlign.START;
    entry.y_expand = false;
    entry.clutter_text.y_align = Clutter.ActorAlign.START;
    if (entry.hint_actor)
        entry.hint_actor.y_align = Clutter.ActorAlign.START;
    content.connect('button-press-event', () => {
        entry.grab_key_focus();
        return true;
    });
    entry.clutter_text.connect('cursor-changed', text => {
        if (!text.has_key_focus() || !text.has_allocation())
            return;
        const rect = text.get_cursor_rect();
        const top = entry.y + text.y + rect.origin.y;
        viewport.get_vadjustment().clamp_page(top, top + rect.size.height);
    });
    add(content, entry);
    return viewport;
}
export function mask() {
    const bars = box(true, 'db-tile');
    for (const width of [80, 55, 70])
        add(bars, new St.Widget({style_class: 'db-bar', x_align: Clutter.ActorAlign.START,
            style: 'width: ' + width + 'px;'}));
    return bars;
}
