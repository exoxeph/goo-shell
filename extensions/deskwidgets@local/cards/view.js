// SPDX-License-Identifier: GPL-3.0-or-later
import Cairo from 'cairo';
import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import St from 'gi://St';
import {VERTICAL} from '../box.js';
import {ink} from '../dashboard/tone.js';
import {stats} from '../wifi/verdict.js';

const center = Clutter.ActorAlign.CENTER;
const box = (style_class, vertical = false) => new St.BoxLayout({style_class, ...(vertical && VERTICAL)});
const label = (style_class, text = '') => new St.Label({style_class, text, y_align: center});
const number = n => Number.isFinite(n) ? String(Math.round(n)) : '—';

function tile(row, title, unit) {
    const item = box('dw-tile dw-stat', true);
    item.x_expand = true;
    item.add_child(label('dw-title', title));
    const line = box('dw-number');
    const value = label('dw-value');
    line.add_child(value);
    line.add_child(label('dw-unit', unit));
    item.add_child(line);
    row.add_child(item);
    return value;
}

export class View {
    constructor(speed, reset) {
        this.actor = box('dw-card', true);
        this.actor.reactive = true;
        const header = box('dw-header');
        this.icon = new St.Icon({style_class: 'dw-icon', icon_name: 'network-wireless-signal-excellent-symbolic',
            y_align: center});
        header.add_child(this.icon);
        const names = box('dw-names', true);
        names.x_expand = true;
        names.y_align = center;
        this.caption = label('dw-heading', 'WI-FI');
        names.add_child(this.caption);
        this.name = label('dw-name');
        this.subtitle = label('dw-subtitle');
        names.add_child(this.name);
        names.add_child(this.subtitle);
        header.add_child(names);
        this.pill = label('dw-pill');
        header.add_child(this.pill);
        this.actor.add_child(header);

        const row = box('dw-row');
        this.signal = tile(row, 'SIGNAL', '%');
        this.link = tile(row, 'LINK', 'Mb/s');
        this.loss = tile(row, 'LOSS', '%');
        this.actor.add_child(row);

        const graph = box('dw-tile dw-graph', true);
        this.delay = label('dw-title');
        graph.add_child(this.delay);
        this.area = new St.DrawingArea({style_class: 'dw-plot'});
        this.area.connect('repaint', () => this._paint());
        graph.add_child(this.area);
        const legend = box('dw-legend');
        this.dot = label('', '●');
        this.internetDot = label('', '●');
        this.router = label('');
        this.internet = label('');
        this.traffic = label('');
        this.traffic.x_expand = true;
        this.traffic.x_align = Clutter.ActorAlign.END;
        for (const child of [this.dot, this.router, this.internetDot, this.internet, this.traffic])
            legend.add_child(child);
        graph.add_child(legend);
        this.actor.add_child(graph);

        this.message = label('dw-message');
        this.message.clutter_text.line_wrap = true;
        this.message.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
        this.message.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
        this.actor.add_child(this.message);
        const buttons = box('dw-row dw-buttons');
        for (const [key, text, action] of [['speed', 'Speed test', speed], ['reset', 'Reset Wi-Fi', reset]]) {
            const button = new St.Button({style_class: 'dw-button', label: text, x_expand: true, can_focus: true});
            button.connect('clicked', action);
            buttons.add_child(button);
            this[key] = button;
        }
        this.actor.add_child(buttons);
    }

    setAccent(accent) {
        this._accent = accent;
        this.caption.style = ink('color: ' + accent + ';');
        this._graphColors();
    }

    _graphColors() {
        // Use the legend itself as the palette for the plot, including after a wallpaper change.
        this.dot.style = !this._warning && this._accent ? ink('color: ' + this._accent + ';') : '';
        this.dot.style_class = this._warnInternet ? 'dw-line' : this._warning || 'dw-line';
        this.internetDot.style_class = this._warnInternet ? this._warning : 'dw-line';
        this.delay.style_class = this._warning ? 'dw-title ' + this._warning : 'dw-title';
        this.area.queue_repaint();
    }

    setSize(size) {
        const [header, stats, graph, message, buttons] = this.actor.get_children();
        this.actor.add_style_class_name('dw-wifi');
        this.actor.add_style_class_name('dw-' + size);
        graph.visible = buttons.visible = size === 'large';
        stats.visible = message.visible = size !== 'small';
        if (size === 'small') {
            this.subtitle.hide();
            this.figure = label('dw-figure');
            this.figure.text = this.signal.text && this.signal.text !== '—' ? this.signal.text + '%' : '—';
            this.actor.add_child(this.figure);
            this.pill.x_align = Clutter.ActorAlign.START;
            header.remove_child(this.pill);
            this.actor.add_child(this.pill);
        }
    }

    update(info, status, router, internet, message) {
        this.name.text = info?.name ?? 'Disconnected';
        if (this.figure)
            this.figure.text = info ? number(info.signal) + '%' : '—';
        this.subtitle.text = info?.subtitle ?? 'Disconnected';
        const style = 'dw-' + status.state.toLowerCase();
        this.pill.style_class = 'dw-pill ' + style;
        this.pill.text = '● ' + status.state;
        this.icon.style_class = 'dw-icon ' + style;
        this.signal.text = number(info?.signal);
        this.link.text = number(info?.bitrate);
        const loss = stats(internet).loss;
        this.loss.text = number(loss);
        this.signal.style_class = info?.signal < 35 ? 'dw-value dw-amber' : 'dw-value';
        this.link.style_class = status.blameCard ? 'dw-value dw-amber' : 'dw-value';
        this.loss.style_class = loss > 10 ? 'dw-value ' + (status.state === 'Down' ? 'dw-down' : 'dw-amber') : 'dw-value';
        this.message.style_class = 'dw-message ' + style;
        this.message.text = message || status.message;
        this.reset.style_class = 'dw-button' + (status.blameCard ? ' dw-primary' : '');
        this._warning = status.state === 'Healthy' ? null : style;
        this._warnInternet = this._warning && info && !status.blameCard && !(info.signal < 35);
        this.router.text = 'Router ' + number(router.at(-1)) + ' ms';
        this.internet.text = 'Internet ' + number(internet.at(-1)) + ' ms';
        this._series = [router, internet];
        const count = Math.max(router.length, internet.length);
        this.delay.text = count ? 'DELAY · LAST ' + count + (count === 1 ? ' CHECK' : ' CHECKS') : 'DELAY';
        this._graphColors();
    }

    rates([down, up]) {
        this.traffic.text = '↓ ' + down.toFixed(1) + ' ↑ ' + up.toFixed(1) + ' Mb/s';
    }

    _paint() {
        const cr = this.area.get_context();
        try {
            const [w, h] = this.area.get_surface_size();
            const series = this._series ?? [];
            const slots = Math.max(0, ...series.map(samples => samples.length));
            const peak = Math.max(0, ...series.flat().filter(Number.isFinite));
            const max = Math.max(10, peak * 1.1);
            const dots = [this.dot, this.internetDot];
            const pad = h / 14;
            cr.setLineWidth(pad / 2);
            cr.setLineCap(Cairo.LineCap.ROUND); // Also draw isolated checks as dots.
            cr.setLineJoin(Cairo.LineJoin.ROUND);
            series.forEach((samples, index) => {
                const {red, green, blue} = dots[index].get_theme_node().get_foreground_color();
                cr.setSourceRGB(red / 255, green / 255, blue / 255);
                let gap = true;
                samples.forEach((v, i) => {
                    if (!Number.isFinite(v)) {
                        gap = true;
                        return;
                    }
                    // Share the available span and align the newest checks, keeping gaps in place.
                    const fraction = slots === 1 ? 1 : (slots - samples.length + i) / (slots - 1);
                    const x = pad / 2 + (w - pad) * fraction;
                    const y = h - pad - (h - 2 * pad) * v / max;
                    if (gap)
                        cr.moveTo(x, y);
                    cr.lineTo(x, y);
                    gap = false;
                });
                cr.stroke();
            });
        } finally {
            cr.$dispose();
        }
    }
}
