// SPDX-License-Identifier: MIT
// Small St building blocks for the black-goo look.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import St from 'gi://St';

const VERTICAL = 'orientation' in St.BoxLayout.prototype
    ? {orientation: Clutter.Orientation.VERTICAL} : {vertical: true};

export const LANE_COLORS = ['#60a5fa', '#c084fc', '#fb923c', '#4ade80', '#f472b6', '#2dd4bf', '#facc15', '#a78bfa'];
/** Pill tone per lane colour, so a branch pill matches its lane. */
export const LANE_TONES = ['blue', 'purple', 'orange', 'green', 'pink', 'teal', 'yellow', 'violet'];

/** Gitpulse's tone vocabulary (positive/negative/neutral/accent/muted) → pill classes. */
export const TONE = {positive: 'green', negative: 'red', neutral: 'amber', accent: 'blue', muted: 'grey',
    good: 'green', warn: 'amber', bad: 'red'};

export function label(text, styleClass = '', props = {}) {
    const l = new St.Label(Object.assign({text: String(text ?? ''), style_class: styleClass,
        y_align: Clutter.ActorAlign.CENTER}, props));
    l.clutter_text.ellipsize = Pango.EllipsizeMode.END;
    return l;
}

export function box(styleClass = '', props = {}) {
    return new St.BoxLayout(Object.assign({style_class: styleClass}, props));
}

export function vbox(styleClass = '', props = {}) {
    return new St.BoxLayout(Object.assign({style_class: styleClass, ...VERTICAL}, props));
}

export function spacer() {
    return new St.Widget({x_expand: true});
}

export function pill(text, tone = 'grey', extra = '') {
    return new St.Label({text: String(text), style_class: `cp-pill cp-pill-${TONE[tone] ?? tone} ${extra}`,
        y_align: Clutter.ActorAlign.CENTER});
}

export function button(text, styleClass, onClick) {
    const b = new St.Button({label: text, style_class: `cp-button ${styleClass}`, can_focus: true,
        y_align: Clutter.ActorAlign.CENTER, x_align: Clutter.ActorAlign.START});
    if (onClick)
        b.connect('clicked', () => onClick(b));
    return b;
}

export function iconButton(iconName, styleClass, onClick, gicon = null) {
    const b = new St.Button({style_class: `cp-icon-button ${styleClass}`, can_focus: true,
        y_align: Clutter.ActorAlign.CENTER,
        child: new St.Icon(gicon ? {gicon, style_class: 'cp-icon'} : {icon_name: iconName, style_class: 'cp-icon'})});
    if (onClick)
        b.connect('clicked', () => onClick(b));
    return b;
}

/** A clickable row (St.Button holding a box). */
export function row(styleClass, onClick) {
    const inner = box('cp-row-inner', {x_expand: true});
    const b = new St.Button({style_class: `cp-row ${styleClass}`, child: inner, x_expand: true, can_focus: true,
        x_align: Clutter.ActorAlign.FILL});
    if (onClick)
        b.connect('clicked', () => onClick(b));
    else
        b.reactive = false;
    b.inner = inner;
    return b;
}

export function avatar(text, mine = true, styleClass = '') {
    return new St.Bin({style_class: `cp-avatar ${mine ? 'cp-avatar-me' : 'cp-avatar-other'} ${styleClass}`,
        y_align: Clutter.ActorAlign.CENTER,
        child: new St.Label({text, style_class: 'cp-avatar-text', x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER})});
}

export function sectionTitle(text, right = '') {
    const b = box('cp-section-title-row', {x_expand: true});
    // letter-spacing is not in St's width measurement: never ellipsize these
    const l = label(text.toUpperCase(), 'cp-section-title');
    l.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
    b.add_child(l);
    b.add_child(spacer());
    if (right) {
        const r = label(right.toUpperCase(), 'cp-section-title');
        r.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
        b.add_child(r);
    }
    return b;
}

export function card(title = '', right = '', styleClass = '') {
    const c = vbox(`cp-card ${styleClass}`);
    if (title)
        c.add_child(sectionTitle(title, right));
    return c;
}

export function scroll(child, styleClass = 'cp-scroll') {
    const s = new St.ScrollView({style_class: styleClass, x_expand: true, y_expand: true,
        hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.AUTOMATIC, overlay_scrollbars: true});
    s.set_child(child);
    return s;
}

/** A friendly empty or error state in the middle of a tab. */
export function placeholder(title, detail = '', iconName = 'dialog-information-symbolic', actionText = '', onAction = null) {
    const b = vbox('cp-placeholder', {x_expand: true, y_expand: true, x_align: Clutter.ActorAlign.CENTER,
        y_align: Clutter.ActorAlign.CENTER});
    b.add_child(new St.Icon({icon_name: iconName, style_class: 'cp-placeholder-icon', x_align: Clutter.ActorAlign.CENTER}));
    b.add_child(new St.Label({text: title, style_class: 'cp-placeholder-title', x_align: Clutter.ActorAlign.CENTER}));
    if (detail) {
        const d = new St.Label({text: detail, style_class: 'cp-placeholder-detail', x_align: Clutter.ActorAlign.CENTER});
        d.clutter_text.line_wrap = true;
        d.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
        b.add_child(d);
    }
    if (actionText) {
        const action = button(actionText, 'cp-button-primary cp-placeholder-button', onAction);
        action.x_align = Clutter.ActorAlign.CENTER;
        b.add_child(action);
    }
    return b;
}

/** Draw with cairo in logical pixels on an St.DrawingArea. */
export function drawing(width, height, paint, styleClass = 'cp-drawing') {
    const area = new St.DrawingArea({style_class: styleClass, style: `width: ${width}px; height: ${height}px;`});
    area.connect('repaint', a => {
        const cr = a.get_context();
        try {
            const [w, h] = a.get_surface_size();
            const k = w / width || 1;
            cr.scale(k, k);
            paint(cr, width, h / k);
        } catch (e) {
            logError(e, 'codepulse: drawing');
        } finally {
            cr.$dispose();
        }
    });
    return area;
}

export function rgba(hex, alpha = 1) {
    const h = hex.replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, alpha];
}

export function roundRect(cr, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    cr.newSubPath();
    cr.arc(x + w - rr, y + rr, rr, -Math.PI / 2, 0);
    cr.arc(x + w - rr, y + h - rr, rr, 0, Math.PI / 2);
    cr.arc(x + rr, y + h - rr, rr, Math.PI / 2, Math.PI);
    cr.arc(x + rr, y + rr, rr, Math.PI, 1.5 * Math.PI);
    cr.closePath();
}

export function openUrl(url) {
    if (!url)
        return;
    try {
        Gio.AppInfo.launch_default_for_uri(url, global.create_app_launch_context(0, -1));
    } catch (e) {
        console.warn(`codepulse: could not open ${url}: ${e.message}`);
    }
}

/** "4 days ago", "9 weeks ago", for the branch list (seconds in). */
export function ago(seconds) {
    const s = Math.max(0, seconds);
    const d = Math.floor(s / 86400);
    if (s < 3600)
        return `${Math.max(1, Math.floor(s / 60))} min ago`;
    if (d < 1)
        return `${Math.floor(s / 3600)} h ago`;
    if (d < 14)
        return `${d} day${d === 1 ? '' : 's'} ago`;
    if (d < 70)
        return `${Math.floor(d / 7)} weeks ago`;
    return `${Math.floor(d / 30)} months ago`;
}

/** "/home/me/Projects" → "~/Projects" for display. */
export function tilde(path) {
    const home = GLib.get_home_dir();
    const p = String(path || '');
    return p === home || p.startsWith(`${home}/`) ? `~${p.slice(home.length)}` : p;
}

export function clearChildren(actor) {
    for (const child of actor.get_children())
        child.destroy();
}
