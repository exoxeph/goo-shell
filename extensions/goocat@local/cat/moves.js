// SPDX-License-Identifier: GPL-3.0-or-later
// The goo cat's moves. No GNOME and no browser in here: a move is a function from time (0 to 1) to a pose, and a pose
// is a flat list of numbers, so any two poses can be mixed.
// Units: the cat stands about 45 high. x is its left, y up, z forward; y = 0 is the floor.
const PI = Math.PI, TAU = PI * 2;
const {sin, cos, max, min, abs} = Math;
export const clamp = (v, a = 0, b = 1) => max(a, min(b, v));
export const smooth = t => t * t * (3 - 2 * t);
const bump = (t, a, b) => t <= a || t >= b ? 0 : sin((t - a) / (b - a) * PI);   // 0, up to 1, back to 0
export const window01 = (t, a, b, c, d) => smooth(clamp((t - a) / (b - a))) * (1 - smooth(clamp((t - c) / (d - c))));

export const REST = Object.freeze({
    yaw: 0, pitch: 0, roll: 0, up: 0, squash: 1, melt: 0, dome: 0,
    px: 0, py: 15.5, pz: -9, cx: 0, cy: 16.5, cz: 7, hx: 0, hy: 30, hz: 14, hyaw: 0, hpitch: 0, hroll: 0,
    earL: 0, earR: 0,
    flx: 5.5, fly: 3, flz: 10, frx: -5.5, fry: 3, frz: 10, blx: 6, bly: 3, blz: -11, brx: -6, bry: 3, brz: -11,
    tl: 0.45, tc: 0.24, ts: 0, tsc: 0, tw: 0.1, tp: 0,
    open: 1, happy: 0, lookx: 0, looky: 0, dizzy: 0, mouth: 0,
    zzz: 0, hearts: 0, stars: 0, bubble: 0, hitL: 0, hitR: 0, buzz: 0, drops: 0, fx: 0,
});
export const pose = (over, base = REST) => ({...base, ...over});

export const SIT = pose({py: 9.5, pz: -6, cy: 18, cz: 2.5, hy: 31.5, hz: 7, flz: 8, frz: 8, flx: 4, frx: -4,
    blx: 8.5, brx: -8.5, blz: 2, brz: 2, tl: -1.05, tc: 0.2, ts: 0.9, tsc: 0.4});
export const LOAF = pose({py: 9, pz: -7, cy: 9.5, cz: 5, hy: 19, hz: 12, flz: 9, frz: 9, flx: 5, frx: -5,
    blx: 8, brx: -8, blz: -4, brz: -4, tl: -0.9, tc: 0.15, ts: 0.9, tsc: 0.42});
export const CURL = pose({px: -2, py: 8.5, pz: -7, cy: 8, cz: 4, hx: 3, hy: 12, hz: 11, hyaw: 0.35, hroll: -0.22, hpitch: 0.12,
    earL: 0.25, earR: 0.25, flx: 6, frx: -3, flz: 9, frz: 9, blx: 8, brx: -8, blz: -3, brz: -5,
    tl: -0.8, tc: 0.12, ts: 1.0, tsc: 0.42, tw: 0, open: 0});
const BOW = pose({py: 19, pz: -10, cy: 9, cz: 7, hy: 17, hz: 15, hpitch: -0.25, flz: 21, frz: 21,
    tl: 1.0, tc: 0.12, open: 0.15, earL: 0.3, earR: 0.3});
export const COIL = pose({py: 12, cy: 12.5, hy: 24, hz: 12, earL: 0.25, earR: 0.25, tl: 0.1, tc: 0.12});
const REAR = pose({py: 11.5, pz: -7, cy: 24, cz: 0, hy: 37, hz: 4, flz: 11, frz: 11, fly: 24, fry: 24, blz: -3, brz: -3,
    blx: 7, brx: -7, tl: -0.1, tc: 0.12, looky: -0.6});
const POUNCE = pose({py: 17, pz: -8, cy: 11, cz: 11, hy: 21, hz: 19, hpitch: 0.2, flz: 24, frz: 24, tl: 0.9, tc: 0.1,
    looky: -0.7});
// on its back, paws in the air: the whole cat is rolled over and the head rolled back upright
const BACK = pose({roll: PI, up: -2.5, py: 16, cy: 17, hy: 15.5, hz: 19, hroll: PI, hpitch: -0.15,
    fly: 3, fry: 1, bly: 4, bry: 2, flz: 8, frz: 12, blz: -15, brz: -19, flx: 11, frx: -8, blx: 9, brx: -8,
    tl: 0.4, tc: -0.04, ts: 0.3, dizzy: 1, earL: 0.6, earR: 0.6});
const BALL = pose({py: 13, pz: -4.5, cy: 14, cz: 4, hy: 15, hz: 8.5, hpitch: 0.75, flx: 5, frx: -5, blx: 6, brx: -6,
    fly: 6, fry: 6, flz: 6, frz: 6, bly: 5, bry: 5, blz: 2, brz: 2, tl: -1.35, tc: -0.3, tw: 0, open: 0.1,
    earL: 0.9, earR: 0.9});
const PUDDLE = pose({melt: 1, hz: 9, pz: -5, cz: 4, tl: -0.2, tc: 0, ts: 1.2, tsc: 0.5, tw: 0, earL: 0.7, earR: 0.7});

const WRAPS = new Set(['yaw', 'roll', 'pitch', 'hroll', 'hyaw']);
/** Between two poses; `turns` takes angles the short way round (for joining two moves, not inside one). */
export function mix(a, b, t, turns = false) {
    const out = {};
    for (const key in REST) {
        let d = b[key] - a[key];
        if (turns && WRAPS.has(key))
            d = Math.atan2(sin(d), cos(d));
        out[key] = a[key] + d * t;
    }
    return out;
}

/** The pose at `t` on a track of [time, pose] stops. */
export function track(stops, t) {
    let i = 0;
    while (i < stops.length - 2 && t >= stops[i + 1][0])
        i++;
    const [t0, a] = stops[i], [t1, b] = stops[i + 1];
    return mix(a, b, smooth(clamp((t - t0) / (t1 - t0))));
}

const alive = (p, t, breaths = 1) => {      // breathing and a swaying tail, whole cycles so that it loops
    const b = sin(t * TAU * breaths);
    p.cy += b * 0.45; p.hy += b * 0.75; p.py += b * 0.2;
    p.tp = t * TAU * breaths;
    return p;
};
const blink = (t, at, wide = 0.035) => 1 - bump(t, at - wide, at + wide);

// A paw's path: on the floor it moves back at an even speed (so it does not slide), then swings forward in the air.
function step(phase, reach, duty, lift) {
    phase -= Math.floor(phase);
    if (phase < duty)
        return [reach * (1 - 2 * phase / duty), 0];
    const u = (phase - duty) / (1 - duty);
    return [reach * (2 * smooth(u) - 1), sin(u * PI) * lift];
}

const WALK = {reach: 5.5, duty: 0.6}, RUN = {reach: 10, duty: 0.36};

function walk(t) {
    const p = pose({tw: 0.22, tp: t * TAU, tl: 0.7, tc: 0.18});
    for (const [leg, at] of [['bl', 0], ['fl', 0.25], ['br', 0.5], ['fr', 0.75]]) {
        const [z, y] = step(t + at, WALK.reach, WALK.duty, 4.2);
        p[leg + 'z'] += z; p[leg + 'y'] += y;
    }
    p.cy += cos(t * 2 * TAU) * 0.7; p.py += cos(t * 2 * TAU + 1.6) * 0.7;
    p.hy += cos(t * 2 * TAU - 0.5) * 0.7;
    p.cx = sin(t * TAU) * 0.8; p.px = -sin(t * TAU) * 0.8; p.hroll = sin(t * TAU) * 0.04;
    return p;
}

function run(t) {
    const p = pose({tw: 0.12, tp: t * TAU, tl: 0.12, tc: 0.03, earL: 0.55, earR: 0.55, hy: 25, hz: 18, hpitch: -0.05});
    for (const [leg, at] of [['bl', 0], ['br', 0.08], ['fl', 0.5], ['fr', 0.58]]) {
        const [z, y] = step(t + at, RUN.reach, RUN.duty, 5.5);
        p[leg + 'z'] += z; p[leg + 'y'] += y;
    }
    const s = sin(t * TAU + 0.4);           // the back bunches up and stretches out
    p.up = max(0, sin(t * 2 * TAU - 0.9)) * 2.2;
    p.pz += s * 2.4; p.cz -= s * 2.4; p.hz -= s * 1.6;
    p.py += s * 1.8; p.cy -= s * 1.2; p.hy -= s * 1.0;
    return p;
}

function swat(side) {
    const other = side === 'fl' ? 'fr' : 'fl', x = side === 'fl' ? 1 : -1;
    const up = pose({hroll: -0.16 * x, hyaw: 0.2 * x, [side + 'y']: 27, [side + 'z']: 14, [side + 'x']: 8 * x,
        [other + 'y']: 9, [other + 'z']: 8}, REAR);
    const down = pose({hyaw: 0.15 * x, [side + 'z']: 25, [side + 'x']: 5 * x, [other + 'z']: 14}, POUNCE);
    return t => {
        const p = track([[0, REST], [0.16, COIL], [0.36, up], [0.46, down], [0.66, down], [1, REST]], t);
        p[side === 'fl' ? 'hitL' : 'hitR'] = window01(t, 0.42, 0.47, 0.5, 0.75);
        p.fx = clamp((t - 0.44) / 0.32);
        return p;
    };
}

function both(t) {
    const down = pose({squash: 0.94}, POUNCE);
    const p = track([[0, REST], [0.16, COIL], [0.38, REAR], [0.48, down], [0.68, POUNCE], [1, REST]], t);
    p.hitL = p.hitR = window01(t, 0.44, 0.49, 0.53, 0.78);
    p.fx = clamp((t - 0.46) / 0.32);
    return p;
}

function lie(t) {
    const p = track([[0, REST], [0.3, SIT], [0.45, SIT], [0.72, pose({open: 0.45}, LOAF)], [1, CURL]], t);
    p.zzz = smooth(clamp((t - 0.88) / 0.12));
    return p;
}

function sleep(t) {
    const p = pose({zzz: 1, fx: t}, CURL), b = sin(t * TAU);
    p.cy += b * 0.8; p.py += b * 0.7; p.hy += b * 0.35;
    p.earL += bump(t, 0.6, 0.68) * 0.3;
    return p;
}

function wake(t) {
    const p = track([[0, CURL], [0.14, CURL], [0.3, pose({open: 0.7}, LOAF)], [0.44, pose({tl: 0.6}, COIL)], [0.6, BOW],
        [0.76, BOW], [1, REST]], t);
    p.zzz = 1 - smooth(clamp(t / 0.1));
    p.mouth = window01(t, 0.52, 0.6, 0.7, 0.78);        // a yawn
    return p;
}

function stretch(t) {
    const p = track([[0, REST], [0.24, BOW], [0.72, pose({cz: 5.5, hz: 13.5, hpitch: -0.4, pz: -11}, BOW)], [1, REST]], t);
    p.tw = 0.2; p.tp = t * TAU * 2;
    p.mouth = window01(t, 0.3, 0.42, 0.55, 0.68) * 0.9;
    return p;
}

function fall(t) {
    const spin = pose({py: 13, cy: 14, hy: 27, hz: 11, flx: 8, frx: -8, blx: 8, brx: -8, dizzy: 1, tl: 0.1, tc: 0.02});
    const p = track([[0, REST], [0.08, spin], [0.36, spin], [0.46, pose({up: 4}, BACK)], [0.5, pose({squash: 0.9}, BACK)],
        [0.54, BACK], [0.82, BACK], [0.93, pose({dizzy: 0.4, open: 0.8}, COIL)], [1, REST]], t);
    p.yaw = smooth(clamp(t / 0.42)) * TAU * 2;
    p.hroll += sin(t * 40) * 0.13 * window01(t, 0.1, 0.2, 0.3, 0.42);
    const kick = window01(t, 0.52, 0.58, 0.76, 0.82);
    p.fly += sin(t * 62) * 1.6 * kick; p.bry += sin(t * 62 + 2) * 1.8 * kick; p.frz += sin(t * 50) * 1.6 * kick;
    p.stars = window01(t, 0.48, 0.55, 0.8, 0.9);
    p.fx = t * 5;
    p.yaw %= TAU;
    return p;
}

function purr(t) {
    const on = window01(t, 0, 0.14, 0.86, 1);
    const p = pose({happy: on, hroll: sin(t * TAU * 2) * 0.13 * on, yaw: smooth(t) * TAU, tl: 0.45 + 0.45 * on,
        tw: 0.1 + 0.2 * on, tp: t * TAU * 3, squash: 1 + sin(t * TAU * 4) * 0.025 * on});
    p.cy += on * 1.5; p.hy += on;
    p.cx = p.px = sin(t * TAU * 22) * 0.35 * on;
    p.buzz = on; p.hearts = on; p.fx = t * 2;
    p.yaw %= TAU;
    return p;
}

function meow(t) {
    const on = window01(t, 0.1, 0.24, 0.68, 0.88);
    const p = pose({hpitch: -0.42 * on, mouth: on * (0.8 + 0.2 * sin(t * 30)), open: 1 - 0.75 * on, tw: 0.15, tp: t * TAU});
    p.hy += on * 1.5; p.cy += on * 0.8; p.earL = p.earR = on * 0.25;
    p.bubble = window01(t, 0.14, 0.26, 0.74, 0.92);
    return p;
}

function roll(t) {
    const p = track([[0, REST], [0.16, BALL], [0.84, BALL], [1, REST]], t);
    p.pitch = smooth(clamp((t - 0.06) / 0.88)) * TAU;
    p.up = window01(t, 0.1, 0.2, 0.8, 0.9) * -1;
    p.pitch %= TAU;
    return p;
}

function load(t) {
    const p = alive(pose({drops: 1, fx: t}, SIT), t, 1);
    const a = t * TAU * 2;                  // watches the drops go round over its head
    p.lookx = cos(a) * 0.8; p.looky = 0.75 + sin(a) * 0.25;
    p.hyaw = cos(a) * 0.12; p.hpitch = -0.16;
    return p;
}

function drag(t) {                          // walks backwards, pulling: the head is low and the seat high
    const p = walk(1 - t);
    p.hy -= 9; p.hz += 3; p.hpitch = 0.3; p.cy -= 3; p.py += 1; p.tl = 1; p.mouth = 0.25; p.looky = -0.5;
    p.hyaw = sin(t * TAU) * 0.2;
    return p;
}

function melt(t) {
    const p = track([[0, REST], [0.25, pose({squash: 0.9, open: 0.6}, COIL)], [1, PUDDLE]], t);
    p.open = 1 - 0.55 * bump(t, 0.1, 0.9);
    return p;
}
const puddle = t => pose({hx: sin(t * TAU) * 1.5, lookx: sin(t * TAU) * 0.7, open: blink(t, 0.3) * blink(t, 0.4),
    pz: PUDDLE.pz + sin(t * TAU)}, PUDDLE);

const idle = t => {
    const p = alive(pose({}), t, 2);
    p.tp = t * TAU; p.tw = 0.2;
    p.open = blink(t, 0.3, 0.02) * blink(t, 0.72, 0.02) * blink(t, 0.77, 0.02);
    p.hyaw = window01(t, 0.4, 0.46, 0.6, 0.68) * 0.35;
    p.earR = bump(t, 0.52, 0.58) * 0.5;
    return p;
};
const sit = t => {
    const p = alive(pose({}, SIT), t, 2);
    p.tp = t * TAU; p.tw = 0.18;
    p.open = blink(t, 0.25, 0.02) * blink(t, 0.8, 0.02);
    p.hroll = window01(t, 0.4, 0.48, 0.62, 0.7) * 0.2;
    return p;
};

/** seconds: how long one round takes. loop: ends where it starts. ends: the move it settles into.
 *  speed: how far (units a second) the cat must travel for its paws to stay planted. */
export const MOVES = {
    idle: {label: 'Idle', seconds: 4.4, loop: true, at: idle},
    walk: {label: 'Walk', seconds: 0.68, loop: true, at: walk, speed: 2 * WALK.reach / (WALK.duty * 0.68)},
    run: {label: 'Run', seconds: 0.42, loop: true, at: run, speed: 2 * RUN.reach / (RUN.duty * 0.42)},
    sit: {label: 'Sit', seconds: 4.6, loop: true, at: sit},
    load: {label: 'Loading', seconds: 2.6, loop: true, at: load},
    lie: {label: 'Lie down', seconds: 2.4, ends: 'sleep', at: lie},
    sleep: {label: 'Sleep', seconds: 3.8, loop: true, at: sleep},
    wake: {label: 'Wake up', seconds: 2.9, ends: 'idle', at: wake},
    left: {label: 'Left paw', seconds: 0.5, ends: 'idle', at: swat('fl')},
    right: {label: 'Right paw', seconds: 0.5, ends: 'idle', at: swat('fr')},
    both: {label: 'Both paws', seconds: 0.62, ends: 'idle', at: both},
    fall: {label: 'Spin and fall', seconds: 3.4, ends: 'idle', at: fall},
    purr: {label: 'Purr and turn', seconds: 2.8, ends: 'idle', at: purr},
    stretch: {label: 'Stretch', seconds: 2.6, ends: 'idle', at: stretch},
    meow: {label: 'Meow', seconds: 1.2, ends: 'idle', at: meow},
    roll: {label: 'Roll', seconds: 0.72, ends: 'idle', at: roll},
    drag: {label: 'Drag yarn', seconds: 0.8, loop: true, at: drag, speed: -2 * WALK.reach / (WALK.duty * 0.8)},
    melt: {label: 'Melt', seconds: 1.3, ends: 'puddle', at: melt},
    puddle: {label: 'Puddle', seconds: 4, loop: true, at: puddle},
    pour: {label: 'Pour out', seconds: 1.1, ends: 'idle', at: t => melt(1 - t)},
};
