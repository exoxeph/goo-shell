// Draws every move as a row of frames: gjs -m tools/cat/sheet.gjs <out.png> [look] [yaw in degrees] [move,move...]
import Cairo from 'cairo';
import System from 'system';
import GLib from 'gi://GLib';
import {MOVES} from '../../extensions/goocat@local/cat/moves.js';
import {LOOKS, shapes} from '../../extensions/goocat@local/cat/draw.js';
import {paint} from '../../extensions/goocat@local/cat/paint-cairo.js';

const [out, look = 'ink', yaw = '-60', only] = System.programArgs;
const names = only ? only.split(',') : Object.keys(MOVES), N = 12, W = 150, H = 150, S = 1.75;
const surface = new Cairo.ImageSurface(Cairo.Format.ARGB32, 110 + N * W, names.length * H);
const cr = new Cairo.Context(surface);
cr.setSourceRGB(0.42, 0.45, 0.55); cr.paint();
cr.setSourceRGB(0.13, 0.14, 0.2); cr.rectangle(110 + N / 2 * W, 0, N / 2 * W, names.length * H); cr.fill();
let worst = 0, total = 0, n = 0;
names.forEach((name, row) => {
    cr.setSourceRGB(1, 1, 1); cr.setFontSize(15); cr.moveTo(8, row * H + 80); cr.showText(MOVES[name].label);
    for (let i = 0; i < N; i++) {
        const pose = MOVES[name].at(i / (MOVES[name].loop ? N : N - 1));
        pose.yaw += Number(yaw) * Math.PI / 180;
        const t = GLib.get_monotonic_time(), list = shapes(pose, LOOKS[look]);
        cr.save(); cr.translate(110 + (i + 0.5) * W, row * H + 122); cr.scale(S, S);
        paint(cr, list); cr.restore();
        const ms = (GLib.get_monotonic_time() - t) / 1000;
        worst = Math.max(worst, ms); total += ms; n++;
    }
});
surface.writeToPNG(out);
cr.$dispose();
print(`${n} frames, ${(total / n).toFixed(2)} ms each, slowest ${worst.toFixed(2)} ms`);
