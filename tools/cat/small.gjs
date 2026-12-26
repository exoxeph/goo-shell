// The perch's poses at the size they have in the taskbar, and three times that: gjs -m tools/cat/small.gjs <out.png>
import Cairo from 'cairo';
import System from 'system';
import {HOLDS, Perch} from '../../extensions/goocat@local/perch.js';
import {ALL as MOVES} from '../../extensions/goocat@local/cat/house.js';
import {LOOKS, shapes} from '../../extensions/goocat@local/cat/draw.js';
import {paint} from '../../extensions/goocat@local/cat/paint-cairo.js';

const S = 1.35, W = 120;
const rows = [...Object.keys(HOLDS).filter(n => n !== 'gone').map(n => [n, null]), ...Object.keys(MOVES).filter(n => !MOVES[n].loop).map(n => ['sit', n])];
const surface = new Cairo.ImageSurface(Cairo.Format.ARGB32, 90 + W * 6 + 260, rows.length * 100);
const cr = new Cairo.Context(surface);
rows.forEach(([held, move], row) => {
    cr.setSourceRGB(...row % 2 ? [0, 0, 0] : [0.42, 0.5, 0.6]); cr.rectangle(0, row * 100, 2000, 100); cr.fill();
    cr.setSourceRGB(1, 1, 1); cr.setFontSize(14); cr.moveTo(8, row * 100 + 55); cr.showText(move ?? held);
    const perch = new Perch(held === 'watch' ? 'sit' : held);
    perch.hold(held);
    for (let i = 0; i < 30; i++)
        perch.tick(1 / 30);
    if (move)
        perch.play(move);
    for (let i = 0; i < 7; i++) {
        const list = shapes(perch.pose(), LOOKS.ink), big = i === 6;
        cr.save(); cr.translate(90 + (i + 0.5) * W + (big ? 60 : 0), row * 100 + 86); cr.scale(big ? 1.9 : S, big ? 1.9 : S); paint(cr, list); cr.restore();
        for (let k = 0; k < 10; k++)
            perch.tick(1 / 30);
    }
});
surface.writeToPNG(System.programArgs[0]);
cr.$dispose();
