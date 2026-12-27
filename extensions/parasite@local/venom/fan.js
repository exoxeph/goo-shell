// Venom's dashboard in numbers, free of GNOME: the island's web (web.js), shot over the whole screen, and the goo that fans out
// along it. Where it dries are the board's columns and the notes; between them it tears open again. In logical pixels.
import {clamp, held as taut, loose, mix, onEdge, pad} from './strand.js';
import {Web} from './web.js';

export const LINES = 7;
export const SOLID = 16;            // boxes that stay when it has dried
export const PANELS = 3;            // what it covers first
export const STRANDS = 28;
const SLOW = 0.8, QUICK = 1.35;     // over the whole screen it has further to go than on the island; over one panel, all day long, less

const between = (a, b) => mix(a, b, Math.random());

/** From the middle of the top edge of `width` x `height`, with `pill` as wide and `bar` as deep as what it is shot from.
 * `plain`: only the goo, no lines. */
export class Fan extends Web {
    // to both sides, to both corners, and to the bottom
    _throw() {
        const {width, height, pill, bar} = this._box, half = width / 2, turned = Math.random() < 0.5;
        this.seed = between(1, 60);
        this.lines = [
            [-half, height * between(0.26, 0.40)], [-half * between(0.90, 0.98), height], [-half * between(0.40, 0.56), height],
            [half * between(-0.12, 0.12), height], [half * between(0.40, 0.56), height], [half * between(0.90, 0.98), height], [half, height * between(0.26, 0.40)],
        ].map((to, i) => ({
            to, from: [clamp(to[0] * 0.19, 6 - pill / 2, pill / 2 - 6), bar - 6],
            angle: Math.atan2(to[0] / half, to[1] / height + 0.06) / (Math.PI / 2),
            wait: [0.024, 0.004, 0.018, 0, 0.028, 0.012, 0.036][turned ? LINES - 1 - i : i],
            out: 0, hit: 0, wave: between(8, 16) * (Math.random() < 0.5 ? -1 : 1), turns: between(3, 5),
        }));
    }

    get plain() {
        return this._box.plain;
    }

    step(dt) {
        return super.step(dt * (this.plain ? QUICK : SLOW));
    }
}

/** What the shaders need: `fan` from `origin`, over `panels`, leaving `solid`: boxes [x, y, w, h] on the screen. */
export function uniforms(fan, {origin: [x, y], half, height, neck}, panels, solid) {
    const here = ([left, top, w, h]) => [left - x, top - y, w, h], gone = clamp((fan.front - 1) / 0.35);
    return {
        body: [half, height, neck, clamp(Math.sqrt(half * 2 * height) / 720, 0.9, 2)],
        time: [fan.front, fan.seed, fan.swell, gone * gone * (3 - 2 * gone)],
        angles: fan.lines.map(line => line.angle),
        ends: fan.lines.flatMap(({from, to}) => [...from, ...to]),
        state: fan.lines.flatMap(line => (fan.plain ? [0, 0, 0, 1] : [line.out, line.hit, line.wave, line.turns])),
        panels: pad(panels.map(here), PANELS, 4),
        solid: pad(solid.map(here), SOLID, 4),
    };
}

/** A card torn out of its column: a few strands hold on, and snap. The column it would go to reaches for it. */
export class Tear {
    constructor(random = Math.random) {
        const pick = (a, b) => a + (b - a) * random();
        this.t = 0;
        this.hooks = Array.from({length: 9}, (_, i) => ({at: (i + pick(0.2, 0.8)) / 9, snap: pick(40, 110), thick: pick(1.8, 4.2), sag: pick(-10, 10), cut: 0, late: pick(0, 0.05)}));
    }

    /** where: the card's place, itself now, and the place it would take, each [x, y, w, h]; null once it is let go. */
    set(where) {
        if (!where)
            this.let = true;
        else
            this.where = where;
    }

    /** Whether there is anything to draw, now or while it is carried on. */
    step(dt) {
        this.t += dt;
        this.list = this._strands();
        return this.list.length > 0;
    }

    _strands() {
        const {home, now, slot} = this.where ?? {}, list = [];
        if (!home || this.let)
            return list;
        const part = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t)];
        for (const hook of this.hooks) {
            const [x, y] = onEdge([0, 0, home[2], home[3]], hook.at), a = [home[0] + x, home[1] + y], b = [now[0] + x, now[1] + y];
            const far = Math.hypot(b[0] - a[0], b[1] - a[1]);
            if (!hook.cut && far > hook.snap)
                hook.cut = this.t;
            if (!hook.cut && far > 3) {
                list.push(taut(a, b, hook.thick, 50, hook.sag));
            } else if (hook.cut) {
                const back = 0.42 * Math.exp(-(this.t - hook.cut) * 13);
                if (back > 0.03) {
                    list.push(loose(a, part(a, b, back), hook.thick * 1.6, 0.8));
                    list.push(loose(b, part(b, a, back * 0.4), hook.thick * 1.3, 0.6));
                }
            }
        }
        const near = slot && this.t > 0.42 ? Math.hypot(now[0] - slot[0], now[1] - slot[1]) : 1e4;
        if (near < 170) {
            this.hooks.slice(0, 5).forEach((hook, i) => {
                const x = 18 + (i + 0.5) / 5 * (now[2] - 36), out = clamp((170 - near) / 70 - hook.late * 8), a = [slot[0] + x, slot[1] - 8];
                if (out > 0.02)
                    list.push(taut(a, part(a, [now[0] + x, now[1] + 3], out), hook.thick, 60, hook.sag));
            });
        }
        return list.slice(0, STRANDS);
    }

    get uniforms() {
        return {count: this.list.length, ends: pad(this.list.map(each => each[0]), STRANDS, 4), ways: pad(this.list.map(each => each[1]), STRANDS, 4)};
    }
}
