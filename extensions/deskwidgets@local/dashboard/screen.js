import Clutter from 'gi://Clutter';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Board} from '../board/view.js';
import {Notes} from '../notes/view.js';
import {box, button, add, label, spacer, scroll, center, wrap} from './ui.js';
import {ink} from './tone.js';

export class Screen {
    constructor(host, monitor) {
        this.host = host;
        this.monitor = monitor;
        const {x, y, width, height} = monitor;
        const actor = this.actor = new St.Widget({x, y, width, height, reactive: true, clip_to_allocation: true});
        host.overlay.add_child(actor);
        const wall = this.wall = new St.Widget({width, height});
        const background = Main.layoutManager._backgroundGroup;
        if (background)
            add(wall, new Clutter.Clone({source: background, x: -x, y: -y,
                width: global.stage.width, height: global.stage.height}));
        this.dim = new St.Widget({width, height, style: ink('background-color: rgba(3,3,6,0.86);')});
        add(wall, this.dim);
        const top = (monitor.index === host.primary ? 68 : 28) * host.scale;
        this.content = box(true, 'db-space', {name: 'dashboard-content', y: top, width, height: height - top});
        this.notice = box(true);
        this.body = box(false, 'db-body', {y_expand: true});
        const nav = this.nav = box(false, 'db-nav', {x_align: center});
        this.dots = ['Work', 'Widgets'].map((name, i) => button(name, () => host.page(i, this)));
        add(nav, ...this.dots, button('?', () => this.showTips()), button('×', () => host.close()));
        add(actor, wall, add(this.content, this.notice, this.body, nav));
        actor.connect('button-press-event', (_, event) => {
            // Only for itself: GNOME 51 cancels a button whose press is claimed by something behind it.
            if (global.stage.get_event_actor(event) !== actor)
                return false;
            host.close();
            return true;
        });
        // Clutter only sends mouse events through reactive actors, so nothing behind this one
        // hears a card being dragged or let go. This actor is reactive, and hidden while the dashboard is closed.
        actor.connect('captured-event', (_, event) => host.pointer(event));
        actor.connect('enter-event', () => {
            host.active = this;
            return false;
        });
    }
    fade(opacity) {
        this.wall.opacity = this.content.opacity = opacity;
        if (this.coach)
            this.coach.opacity = opacity;
    }
    dismissCoach() {
        this.coach?.destroy();
        this.coach = null;
    }
    welcome() {
        const {width, height} = this.monitor;
        this.coach = new St.Widget({name: 'dashboard-coach', width, height, reactive: true,
            layout_manager: new Clutter.BinLayout(), style_class: 'db-dim'});
        const card = box(true, 'db-coach', {x_align: center, y_align: center,
            width: Math.min(width - 40 * this.host.scale, 600 * this.host.scale)});
        add(card, label('Your dashboard', 'db-coach-title'));
        const shortcut = this.host.shortcut('capture');
        const tips = ['Press Esc or click the background to close.',
            'Click + Add card or press N in a column.',
            shortcut ? 'Press ' + shortcut + ' to capture a note or task.' : 'Set a capture shortcut in Dashboard settings.'];
        tips.forEach((text, i) => add(card, add(box(), label(String(i + 1), 'db-number'),
            wrap(text, 'db-tip'))));
        add(card, wrap('When you share just one window, your dashboard stays outside the shared window.',
            'db-footnote'), button('Got it', () => this.dismissCoach(), 'db-accept'));
        add(this.actor, add(this.coach, card));
    }
    showTips() {
        this.tips?.destroy();
        const text = 'N   Add    ·    Arrows   Focus    ·    Enter   Details    ·    F2   Edit    ·    Shift + Enter   New line    ·    Space   Done    ·    Delete   Remove\nShift + ← →   Move    ·    Ctrl + F   Find    ·    Ctrl + PgUp / PgDn   Pages    ·    Super + Shift + N   Clipboard    ·    Esc   Close\n@ Board + Tab   ·   Menu   Assign or move   ·   Enter   Comments and activity';
        const shortcuts = text.replace('Super + Shift + N', this.host.shortcut('capture-clipboard'));
        this.tips = add(box(false, 'db-banner'), label(shortcuts), spacer(), button('Got it', () => {
            this.tips.destroy();
            this.tips = null;
        }));
        add(this.notice, this.tips);
    }
    privacy(refresh = true) {
        this.banner?.destroy();
        this.banner = null;
        if (this.host.hidden) {
            this.board?.closeCard();
            this.banner = add(box(false, 'db-banner db-amber'),
                label("You're sharing your screen. Notes and cards are hidden.", 'db-alert'), spacer(),
                button('Show anyway', () => this.host.reveal()));
            add(this.notice, this.banner);
        }
        if (refresh) {
            this.board?.render();
            this.notes?.render();
        }
    }
    show(index) {
        if (this.board && index !== this.index)
            this.wet?.pane(true);
        this.index = index;
        this.dots.forEach((dot, i) => {
            dot.label = (i === index ? '●  ' : '○  ') + ['Work', 'Widgets'][i];
            dot.style_class = i === index ? 'db-button db-active' : 'db-button';
        });
        if (!this.board && !index) {
            this.board = new Board(this.host, this);
            this.notes = new Notes(this.host, this);
            // Fix both requests before the box layout distributes space.
            // Content changes must never compete with the split.
            const inner = this.content.get_theme_node().adjust_for_width(this.monitor.width);
            const available = Math.round(inner - this.body.get_theme_node().get_length('spacing'));
            const boardWidth = Math.round(available * 0.64);
            this.board.actor.x_expand = this.notes.actor.x_expand = false;
            this.board.actor.width = boardWidth;
            this.notes.actor.width = available - boardWidth;
            add(this.body, this.board.actor, this.notes.actor);
        }
        if (this.board) {
            if (index) this.board.closeCard();
            const back = !index && !this.board.actor.visible;
            this.board.actor.visible = !index;
            if (back)           // Clutter's rows forget how high they are while they are hidden, and the chips would have no height
                this.board.render();
            this.notes.actor.visible = !index && !this.board.drawer;
        }
        if (!this.widgets) {
            this.dock = box(false, 'db-body', {x_align: center, y_align: center});
            this.empty = label('Widgets are on the wallpaper', 'db-title');
            this.widgets = box(true, 'db-body', {x_expand: true});
            add(this.body, add(this.widgets, this.empty, scroll(this.dock, true)));
        }
        this.widgets.visible = !!index;
    }
    pause() {
        this.dismissCoach();
        this.tips?.destroy();
        this.tips = null;
        this.board?.stop();
        this.notes?.stop();
    }
    resume() {
        this.board?.select(this.board.name);
        this.notes?.select(this.notes.path);
    }
}
