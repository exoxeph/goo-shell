// SPDX-License-Identifier: GPL-3.0-or-later
// A basket with a ball of yarn. Drag it out and throw it; the ball itself is yarn/toy.js.
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import {action, row, starter, text} from '../../host/starter.js';
import {ink} from '../../dashboard/tone.js';
import {Toy, drawBall} from '../../yarn/toy.js';
import {picture} from '../../host/dressed.js';

const WIDE = 96, HIGH = 62;     // the picture, css px

function basket(cr, k, full) {
    cr.scale(k, k);
    if (full) {
        cr.save();
        cr.translate(48, 25);
        drawBall(cr, 21);
        cr.restore();
    }
    // the bowl, in front of the ball
    const bowl = () => {
        cr.newPath();
        cr.moveTo(12, 30);
        cr.curveTo(13, 50, 22, 59, 34, 59);
        cr.lineTo(62, 59);
        cr.curveTo(74, 59, 83, 50, 84, 30);
        cr.closePath();
    };
    bowl();
    cr.setSourceRGB(...ink([0.17, 0.17, 0.2]));
    cr.fill();
    cr.save();
    bowl();
    cr.clip();
    cr.setLineWidth(1.6);
    cr.setSourceRGB(...ink([0.29, 0.29, 0.34]));
    for (let i = 0; i < 3; i++) {
        for (let x = 6 - (i % 2) * 7; x < 96; x += 14) {
            cr.moveTo(x, 38 + i * 8);
            cr.curveTo(x + 4, 42 + i * 8, x + 10, 42 + i * 8, x + 14, 38 + i * 8);
        }
        cr.stroke();
    }
    cr.restore();
    cr.setLineCap(1);
    cr.setLineWidth(5);
    cr.setSourceRGB(...ink([0.36, 0.36, 0.42]));
    cr.moveTo(11, 31);
    cr.lineTo(85, 31);
    cr.stroke();
}

export function create(context) {
    let toy = null;
    // the picture and where the button goes: {area, words, hint}
    const original = ({body, small}) => {
        const strip = row(body, small);
        const area = new St.DrawingArea({style: `width: ${WIDE}px; height: ${HIGH}px;`, reactive: true,
            x_align: small ? Clutter.ActorAlign.CENTER : Clutter.ActorAlign.START, y_align: Clutter.ActorAlign.CENTER});
        area.connect('repaint', () => {
            const cr = area.get_context();
            basket(cr, area.get_surface_size()[0] / WIDE, !toy?.out);
            cr.$dispose();
        });
        strip.add_child(area);
        const words = small ? strip : row(strip, true);
        words.y_align = Clutter.ActorAlign.CENTER;
        return {area, words, hint: small ? [] : [text(words, ''), text(words, '')]};
    };
    const worn = ({body, small, kit, face}) => {
        if (face.name)
            kit.head(body, face.name);
        const stack = kit.stack(body), area = picture(kit, null, {width: 204 * St.ThemeContext.get_for_stage(global.stage).scale_factor}, face.thread, pen => toy?.out || face.ball(pen));
        area.set({reactive: true, x_expand: true, x_align: Clutter.ActorAlign.START, y_expand: true});
        // drawn for the whole card, not only for what is below the title
        area.translation_y = -kit.top * St.ThemeContext.get_for_stage(global.stage).scale_factor;
        stack.add_child(area);
        return {area, words: kit.col(stack, small ? '' : 'padding-right: 16px;', {x_expand: true, y_expand: true, y_align: Clutter.ActorAlign.CENTER,
            x_align: small ? Clutter.ActorAlign.CENTER : Clutter.ActorAlign.END}), hint: []};
    };
    const card = starter(context, ctx => {
        const {small, preview, grid, end, kit, face} = ctx, {area, words, hint} = (face ? worn : original)(ctx);
        const press = () => toy?.out ? toy.putBack() : toy?.take();
        const button = face ? kit.pill(words, '', press) : action(words, 'Take it out', press);
        if (!face) {
            button.style_class = 'dw-button';
            button.x_align = small ? Clutter.ActorAlign.CENTER : Clutter.ActorAlign.START;
        }
        const update = () => {
            const playing = !!toy?.out, docked = !preview && grid.docked;
            const says = playing ? 'Put it back' : 'Take it out';
            if (face)
                button.say(says);
            else
                button.label = says;
            // small in a look there is only the ball itself to take
            button.visible = !docked && (!face || !small || playing);
            const lines = docked ? ['It is for the desktop,', 'not for in here.'] : ['Drag it out and throw it.', 'Your widgets are the walls.'];
            hint.forEach((label, i) => (label.text = lines[i]));
            area.queue_repaint();
        };
        if (toy) {
            toy.onChange = update;
            end(() => (toy.onChange = () => {}));
            area.connect('button-press-event', (_, event) => {
                if (event.get_button() !== Clutter.BUTTON_PRIMARY || toy.out || grid.docked || grid.editing)
                    return Clutter.EVENT_PROPAGATE;
                toy.take(...event.get_coords());
                return Clutter.EVENT_STOP;
            });
        }
        update();
    });
    if (!context.preview)
        toy = new Toy(context.id, card.actor, context.grid);
    return {...card, toy, destroy() {
        toy?.destroy();
        card.destroy();
    }};
}
