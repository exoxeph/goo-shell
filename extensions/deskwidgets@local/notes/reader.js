import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import {add, box, button, label, link, spacer, wrap} from '../dashboard/ui.js';
import {ink} from '../dashboard/tone.js';
import {localFile} from './store.js';
import {cells, lead, prose, rows, sourcePosition, codeMarkup} from './prose.js';
import {size} from './style.js';
import {parse as unink} from './ink.js';
import {showFull} from './full.js';

// As wide as the room it gets, up to its own size, keeping its shape.
const Picture = GObject.registerClass(class DeskPicture extends St.Widget {
    _init(file, width, height, tallest) {
        super._init({style_class: 'md-picture', x_align: Clutter.ActorAlign.START,
            request_mode: Clutter.RequestMode.HEIGHT_FOR_WIDTH,
            style: `background-image: url("${file.get_uri().replace(/"/g, '%22')}"); background-size: contain;`});
        this.picture = file;
        this.full = [width, height];
        const fit = Math.min(1, tallest / height);
        this._size = [Math.round(width * fit), Math.round(height * fit)];
    }
    vfunc_get_preferred_width() {
        return [Math.min(48, this._size[0]), this._size[0]];
    }
    vfunc_get_preferred_height(forWidth) {
        const [width, height] = this._size;
        const h = forWidth < 0 ? height : Math.round(height * Math.min(1, forWidth / width));
        return [h, h];
    }
});

export function picture(note, url, tallest = global.stage.height * 0.6) {
    try {
        const path = decodeURIComponent(url).replace(/^\.\//, '');
        if (!/\.(png|jpe?g|webp|gif)$/i.test(path)) return null;
        if (GLib.path_is_absolute(path) || path.includes(':')) return null;
        const root = Gio.File.new_for_path(note.host.root);
        const target = root.resolve_relative_path(note.path).get_parent().resolve_relative_path(path);
        const relative = root.get_relative_path(target);
        if (!relative) return null;
        const file = localFile(note.host.root, relative);
        if (file.query_file_type(Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null) !== Gio.FileType.REGULAR) return null;
        const [format, width, height] = GdkPixbuf.Pixbuf.get_file_info(file.get_path());
        if (!format || !width || !height) return null;
        return new Picture(file, width, height, tallest);
    } catch { return null; }
}

export function reader(note, block, edit, toggle) {
    const {type, raw, checked, level} = block;
    const lines = rows(raw);
    const panel = box(true, 'md-block md-' + type, {x_expand: true});
    const links = [], hits = [];
    function words(markup) {
        const text = wrap('', 'db-prose' + (note.mono || type === 'code' ? ' db-mono' : ''));
        text.x_expand = true;
        if (level) text.style = 'font-size: ' + Math.round(15 * size(level)) + 'px; font-weight: bold;';
        text.clutter_text.set_markup(markup);
        return text;
    }
    const body = box(true, 'md-lines', {x_expand: true});
    if (!raw && note.placeholder) {
        add(body, label(note.placeholder));
    } else if (type === 'code') {
        const code = lines.slice(1, block.closed ? -1 : undefined);
        const source = raw.slice(raw.indexOf('\n') + 1, block.closed ? raw.lastIndexOf(lines.at(-1)) : undefined);
        add(panel, add(box(), label(block.info || 'Code', 'db-heading'), spacer(), button('Copy', () =>
            St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, lines.length > 1 ? source : ''))));
        // St drops a colour that starts at byte 0, so begin with a zero-width space.
        add(body, words('\u200b' + code.map(line => codeMarkup(line, block.info, ink)).join('\n')));
    } else if (type === 'table') {
        const grid = new Clutter.GridLayout({column_homogeneous: true});
        const table = new St.Widget({layout_manager: grid, x_expand: true,
            request_mode: Clutter.RequestMode.HEIGHT_FOR_WIDTH});
        lines.forEach((line, y) => {
            if (y === 1) return;
            cells(line).forEach((cell, x) => {
                const value = prose(cell, links, ink).markup;
                const text = words(y ? value : '<b>' + value + '</b>');
                text.add_style_class_name('md-cell');
                grid.attach(text, x, y ? y - 1 : 0, 1, 1);
            });
        });
        add(body, table);
    } else if (type === 'divider') {
        add(body, new St.Widget({style_class: 'md-rule'}));
    } else {
        if (type === 'callout') add(body, label(block.kind.toUpperCase(), 'db-heading'));
        let start = 0;
        for (const line of lines) {
            const {markup} = prose(line.replace(lead, ''), links, ink);
            // a line that is only pictures needs no words above them
            if (markup && !/^\s*(?:!\[[^\]]*\]\([^)\s]+\.(?:png|jpe?g|webp|gif)\)\s*)+$/i.test(line)) {
                const text = words(checked ? '<s>' + markup + '</s>' : markup);
                add(body, text);
                hits.push({field: text.clutter_text, line, start});
            }
            start += line.length + (raw.startsWith('\r\n', start + line.length) ? 2 : 1);
        }
    }
    const row = type === 'item' ? box(false, 'md-line') : panel;
    if (type === 'item') {
        row.style = 'padding-left: ' + Math.min(96, block.indent.replaceAll('\t', '    ').length * 9) + 'px;';
        if (checked == null) add(row, label(/^\d/.test(block.marker) ? block.marker : '•', 'db-prose'));
        else {
            const tick = button(checked ? '✓' : ' ', toggle, 'md-check' + (checked ? ' md-done' : ''));
            tick.accessible_name = checked ? 'Untick task' : 'Tick task';
            add(row, tick);
        }
    }
    const target = new St.Button({child: body, x_expand: true, can_focus: true, style_class: 'md-read',
        request_mode: Clutter.RequestMode.HEIGHT_FOR_WIDTH, accessible_name: 'Edit ' + type});
    // Keep the button's grab through release. Swapping actors on press loses
    // the drag, and the entry's padding differs from the rendered label's.
    function hit(x, y) {
        for (const {field, line, start} of hits) {
            const [ok, dx, dy] = field.transform_stage_point(x, y);
            if (!ok || dy < 0 || dy > field.height) continue;
            const pos = field.coords_to_position(dx, dy);
            return Array.from(unink(raw.slice(0, start)).text).length + sourcePosition(unink(line).text, pos);
        }
        return -1;
    }
    let anchor, held = 0;
    const release = () => {
        if (held) GLib.source_remove(held);
        held = 0;
    };
    target.connect('destroy', release);
    target.connect('notify::pressed', () => {
        const [x, y, mods] = global.get_pointer();
        release();
        if (target.pressed) anchor = hit(x, y);
        // GNOME 51 lets go of a button once the mouse moves on, and gives the rest of the drag to the scrolling page:
        // look for the mouse coming up, and select what it went over
        else if (mods & Clutter.ModifierType.BUTTON1_MASK) held = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 40, () => {
            const [x2, y2, now] = global.get_pointer();
            if (now & Clutter.ModifierType.BUTTON1_MASK) return GLib.SOURCE_CONTINUE;
            held = 0;
            const end = target.mapped ? hit(x2, y2) : -1;
            if (end !== -1 && end !== anchor) edit(anchor, end);
            return GLib.SOURCE_REMOVE;
        });
    });
    target.connect('clicked', () => {
        release();
        const end = anchor === undefined ? -1 : hit(...global.get_pointer());
        edit(anchor ?? end, end);
    });
    add(row, target);
    if (row !== panel) add(panel, row);
    for (const part of links) {
        if (/^https?:\/\//i.test(part.url)) add(panel, link('↗ ' + (part.text || part.url), part.url));
        else if (part.type === 'image') {
            const image = picture(note, part.url);
            if (!image) continue;
            add(body, image);
            // the picture opens itself; the words around it still edit
            image.reactive = true;
            image.connect('button-press-event', () => Clutter.EVENT_STOP);
            image.connect('button-release-event', () => {
                showFull(image);
                return Clutter.EVENT_STOP;
            });
            add(panel, button('⤢ Open full picture', () => showFull(image), 'db-button db-link'));
        }
    }
    for (const url of type === 'code' ? [] : raw.match(/https?:\/\/[^\s)<>]+/g) ?? [])
        if (!links.some(p => p.url === url)) add(panel, link('↗ ' + url, url));
    return panel;
}
