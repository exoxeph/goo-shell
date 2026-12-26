// SPDX-License-Identifier: GPL-3.0-or-later
// The goo cat's moves: things only a cat made of goo can do. No GNOME in here: a move is a function from time (0 to 1)
// to a pose, and a pose is a flat list of numbers, so any two poses can be mixed.
// Units: the cat stands about 45 high. x is its left, y up, z forward; y = 0 is the floor.
const PI = Math.PI, TAU = PI * 2;
const {sin, cos, max, min} = Math;
export const clamp = (v, a = 0, b = 1) => max(a, min(b, v));
export const smooth = t => t * t * (3 - 2 * t);
/** 0, up between a and b, 1, and down again between c and d. */
export const window01 = (t, a, b, c, d) => smooth(clamp((t - a) / (b - a))) * (1 - smooth(clamp((t - c) / (d - c))));

export const REST = Object.freeze({
    yaw: 0, up: 0, squash: 1, melt: 0, dome: 0,
    px: 0, py: 15.5, pz: -9, cx: 0, cy: 16.5, cz: 7, hx: 0, hy: 30, hz: 14, hyaw: 0, hpitch: 0, hroll: 0,
    earL: 0, earR: 0,
    flx: 5.5, fly: 3, flz: 10, frx: -5.5, fry: 3, frz: 10, blx: 6, bly: 3, blz: -11, brx: -6, bry: 3, brz: -11,
    tl: 0.45, tc: 0.24, ts: 0, tsc: 0, tw: 0.1, tp: 0,
    open: 1, smile: 0, wince: 0, lookx: 0, looky: 0, mouth: 0,
    beadx: 0, beady: 20, beadz: 0, bead: 0,         // a drop of itself that comes off and goes back in
    bubble: 0, rise: 0, pop: 0, ripple: 0, seek: 0, fx: 0,
});
export const pose = (over, base = REST) => ({...base, ...over});

export const SIT = pose({py: 9.5, pz: -5.5, cy: 17.5, cz: 1.5, hy: 31, hz: 6.5, flz: 7.5, frz: 7.5, flx: 3.6, frx: -3.6,
    blx: 8.8, brx: -8.8, blz: 2.5, brz: 2.5, tl: -1.0, tc: 0.16, ts: 1.25, tsc: 0.3, tw: 0});
const sit = over => pose(over, SIT);
/** Asleep: a smooth heap with ears, one side of it breathing out a bubble. */
export const HEAP = sit({melt: 0.5, dome: 0.55, py: 9, cy: 11, hy: 17, hz: 9, hroll: 0.24, open: 0, earL: 0.35, earR: 0.2, flz: 10, frz: 10});

/** Between two poses; `turns` takes angles the short way round (for joining two moves, not inside one). */
export function mix(a, b, t, turns = false) {
    const out = {};
    for (const key in REST) {
        let d = b[key] - a[key];
        if (turns && (key === 'yaw' || key === 'hyaw' || key === 'hroll'))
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

// jelly: how far it is out of shape a moment after a knock, 1 fading to 0
const jelly = (t, from, to, times) => t <= from || t >= to ? 0 : sin((t - from) / (to - from) * TAU * times) * (1 - (t - from) / (to - from)) ** 2;

// ── getting about: it has no steps, it pulls itself along or bounds

// Two paws together: back over the floor at an even speed, so that they do not slide, then forward through the air.
function pair(p, side, phase, {reach, floor, lift}) {
    phase -= Math.floor(phase);
    const u = (phase - floor) / (1 - floor), down = phase < floor;
    for (const leg of [side + 'l', side + 'r']) {
        p[leg + 'z'] += down ? reach * (1 - 2 * phase / floor) : reach * (2 * smooth(u) - 1);
        p[leg + 'y'] += down ? 0 : sin(u * PI) * lift;
    }
}
const CREEP = {reach: 7, floor: 0.62, lift: 3}, BOUND = {reach: 8, floor: 0.4, lift: 3};
const pace = ({reach, floor}, seconds) => 2 * reach / (floor * seconds);

// like a caterpillar: the front reaches out, the seat is drawn after it
function creep(t) {
    const p = pose({cy: 13, hy: 24, hz: 17, tl: 0.1, tc: 0.12, tw: 0.14, tp: t * TAU, earL: 0.2, earR: 0.2});
    pair(p, 'f', t, CREEP);
    pair(p, 'b', t + 0.5, CREEP);
    const s = sin(t * TAU);             // short and high, then long and low
    p.cz += s * 3.4; p.hz += s * 4; p.pz -= s * 2.4;
    p.py += -s * 3 + 1; p.cy -= s * 1.4; p.squash = 1 - s * 0.06;
    return p;
}

// one ball of goo, off the floor all at once
function bound(t) {
    const p = pose({hy: 26, hz: 15, cy: 15, tl: 0.3, tc: 0.1, earL: 0.4, earR: 0.4});
    pair(p, 'f', t, BOUND);
    pair(p, 'b', t, BOUND);
    const air = max(0, sin((t - BOUND.floor) / (1 - BOUND.floor) * PI)) * (t > BOUND.floor), low = sin(min(1, t / BOUND.floor) * PI);
    p.up = air * 9;
    p.squash = 1 + air * 0.1 - low * 0.24;
    p.tl += air * 0.6 - low * 0.5;
    p.hpitch = low * 0.12 - air * 0.12;
    return p;
}

// ── what it does when touched

/** Petted: it leans into the hand, first one cheek and then the other. */
function nuzzle(t) {
    const on = window01(t, 0, 0.16, 0.8, 1), s = sin(t * TAU * 2);
    return sit({hx: on * s * 7, cx: on * s * 3, hroll: -on * s * 0.42, hy: SIT.hy - on * 3, squash: 1 - 0.07 * on,
        smile: on, earL: on * (0.2 + s * 0.25), earR: on * (0.2 - s * 0.25), ripple: on * 0.7, fx: t * 2});
}

/** Poked: it winds up and bumps back with its forehead. The bump lands at BONK. */
export const BONK = 0.42;
const back = sit({hz: -1, hy: 27, cz: -3.5, cy: 15, squash: 0.92, earL: 0.5, earR: 0.5, open: 0.7});
const front = sit({hz: 21, hy: 19, cz: 10, cy: 13.5, pz: -2, py: 12, hpitch: 0.55, flz: 14, frz: 14, earL: 0.8, earR: 0.8, open: 0.1});
function bonk(t) {
    const p = track([[0, SIT], [0.26, back], [BONK, front], [0.54, front], [1, SIT]], t);
    p.squash += jelly(t, BONK, 1, 2) * 0.12;
    p.ripple = window01(t, 0.4, 0.46, 0.6, 0.95);
    p.fx = clamp((t - 0.4) / 0.55);
    return p;
}

/** Pressed: flat as jelly under a thumb, and wobbling back up. */
function squish(t) {
    const down = window01(t, 0, 0.18, 0.32, 0.5);
    const p = sit({squash: 1 - 0.56 * down + jelly(t, 0.44, 1, 2.5) * 0.24, earL: down * 0.9, earR: down * 0.9, open: 1 - 0.3 * down});
    p.wince = down;
    p.ripple = window01(t, 0.08, 0.2, 0.5, 0.9); p.fx = clamp((t - 0.08) / 0.8);
    return p;
}

/** Stirred: it sways from the seat up, each part later than the one below. */
function wobble(t) {
    const a = jelly(t, 0, 0.86, 3), b = jelly(t, 0.07, 0.93, 3), c = jelly(t, 0.14, 1, 3);
    return sit({px: a * 2, cx: b * 6, hx: c * 13, hroll: -c * 0.5, earL: c * 0.6, earR: -c * 0.6, ts: SIT.ts + b * 0.4});
}

// ── news

const stiff = sit({squash: 1.14, earL: -0.15, earR: -0.15, hy: 33});
const planted = sit({hy: 9, hz: 18, hpitch: 0.75, cy: 9.5, cz: 8, py: 18, pz: -7, flx: 11, frx: -11, flz: 13, frz: 13, blz: -7, brz: -7,
    blx: 7, brx: -7, wince: 1, earL: 0.6, earR: 0.6, tl: 1.2, tc: 0.02, ts: 0, tsc: 0});
/** Something went wrong: it goes stiff, tips onto its nose, and its tail comes down last. */
function faceplant(t) {
    const p = track([[0, SIT], [0.13, stiff], [0.2, stiff], [0.33, planted], [0.5, planted], [0.64, pose({tl: -0.2, tc: -0.1}, planted)],
        [0.8, pose({tl: -0.2, tc: -0.1}, planted)], [1, SIT]], t);
    p.squash += jelly(t, 0.33, 0.6, 2) * 0.16;
    p.ripple = window01(t, 0.31, 0.36, 0.46, 0.64); p.fx = clamp((t - 0.31) / 0.33);
    return p;
}

/** Something went right: three hops, each lower than the last. */
function bounce(t) {
    const hop = min(2, Math.floor(t * 3)), u = t * 3 - hop, on = window01(t, 0, 0.07, 0.93, 1), air = 4 * u * (1 - u), high = [11, 7, 3.5][hop];
    const p = sit({up: air * high, smile: on, squash: 1 + (air - 0.62) * 0.38 * on * (high / 11 + 0.3), earL: air * 0.4, earR: air * 0.4});
    p.fly += air * high * 0.4; p.fry += air * high * 0.4;
    p.tl += air * 0.9;
    p.ripple = window01(t, 0.3, 0.34, 0.4, 0.55) + window01(t, 0.64, 0.67, 0.72, 0.85) * 0.7;
    p.fx = clamp((t - (t < 0.6 ? 0.3 : 0.64)) / 0.24);
    return p;
}

/** Work done: its tail throws a drop of it over its head, and it catches the drop on the nose. */
function toss(t) {
    const fly = clamp((t - 0.2) / 0.48), up = window01(t, 0.05, 0.2, 0.28, 0.45), got = window01(t, 0.68, 0.73, 0.86, 1);
    const p = sit({tl: SIT.tl + up * 2.3, ts: SIT.ts * (1 - up), tsc: SIT.tsc * (1 - up), cz: SIT.cz - got});
    p.beadx = 0; p.beadz = -18 + 30 * fly; p.beady = 26 + 16 * fly + 136 * fly * (1 - fly);
    p.bead = 4.4 * window01(t, 0.16, 0.24, 0.68, 0.74);
    const watching = window01(t, 0.25, 0.38, 0.66, 0.76);
    p.hpitch = -0.5 * watching; p.looky = 0.8 * watching;
    p.squash = 1 - 0.13 * got + jelly(t, 0.76, 1, 1.5) * 0.08;
    p.smile = window01(t, 0.72, 0.78, 0.9, 1);
    return p;
}

/** Someone wants you: up on a long neck, a look to each side. */
function periscope(t) {
    const on = window01(t, 0, 0.18, 0.82, 1), side = window01(t, 0.22, 0.32, 0.44, 0.54) - window01(t, 0.44, 0.54, 0.7, 0.82);
    return sit({hy: SIT.hy + on * 17, cy: SIT.cy + on * 4, hz: SIT.hz - on * 2, hyaw: side * 0.7, lookx: side * 0.6, earL: -0.15 * on, earR: -0.15 * on,
        squash: 1 + 0.05 * on});
}

/** Power: from a low heap it fills up to the brim, and a bit over. */
function perk(t) {
    const low = window01(t, 0, 0.18, 0.24, 0.46);
    return sit({squash: 1 - low * 0.34 + jelly(t, 0.36, 1, 1.5) * 0.2, open: 1 - low * 0.7, earL: low * 0.6, earR: low * 0.6,
        smile: window01(t, 0.5, 0.58, 0.85, 1)});
}

const long = sit({pz: -14, py: 8, cz: 13, cy: 10, hz: 25, hy: 19, flz: 23, frz: 23, blz: -10, brz: -10, ts: 0.2, tsc: 0, tl: 0.1, tc: 0.05,
    earL: 0.4, earR: 0.4, open: 0.2, squash: 0.88});
/** Time for a break: it draws itself out like taffy, and snaps back. */
function taffy(t) {
    const p = track([[0, SIT], [0.34, long], [0.62, pose({hz: 29, cz: 15, pz: -17, blz: -13, brz: -13, squash: 0.8, open: 0}, long)], [0.76, SIT], [1, SIT]], t);
    p.squash += jelly(t, 0.72, 1, 2) * 0.2;
    p.mouth = window01(t, 0.3, 0.4, 0.52, 0.64);
    return p;
}

const neck = pose({melt: 0.3, dome: 0.6, hy: 39, hroll: 0, open: 0.7, earL: 0, earR: 0}, HEAP);
/** Awake again: the head comes up out of the heap, and the rest is pulled up after it. */
function emerge(t) {
    const p = track([[0, HEAP], [0.14, HEAP], [0.42, neck], [0.52, neck], [0.72, SIT], [1, SIT]], t);
    p.squash += jelly(t, 0.62, 1, 2) * 0.16;
    return p;
}

/** Something to say: it blows a bubble that floats up and pops. */
function blow(t) {
    const on = window01(t, 0, 0.14, 0.5, 0.66);
    const p = sit({hpitch: -0.3 * on, mouth: 0.45 * on, open: 1 - 0.5 * on, squash: 1 - 0.05 * on});
    p.bubble = t < 0.86 ? smooth(clamp((t - 0.1) / 0.4)) : 1 - clamp((t - 0.86) / 0.03);
    p.rise = clamp((t - 0.5) / 0.38);
    p.pop = window01(t, 0.86, 0.88, 0.9, 1); p.fx = clamp((t - 0.86) / 0.14);
    p.looky = 0.8 * window01(t, 0.55, 0.65, 0.9, 1);
    return p;
}

// ── what goes on until told otherwise

/** Working: it kneads the floor like dough. */
function knead(t) {
    const s = sin(t * TAU);
    const p = sit({cx: s * 1.8, hx: s * 1.2, hroll: s * 0.07, hpitch: 0.2, hy: SIT.hy - 2.5, hz: SIT.hz + 2, open: 0.7, looky: -0.7, flz: 11, frz: 11, flx: 5, frx: -5});
    p.fly += max(0, s) * 7; p.fry += max(0, -s) * 7;
    p.cy += Math.abs(s) * 1.2;
    p.ripple = 0.8; p.fx = t * 2;
    return p;
}

function settle(t) {
    const p = sit({}), b = sin(t * TAU);
    p.cy += b * 0.4; p.hy += b * 0.7; p.tp = t * TAU; p.tw = 0.12;
    return p;
}

/** seconds: how long one round takes. loop: ends where it starts; every other move starts and ends sitting, but for
 *  `emerge`, which starts asleep. speed: how far (units a second) it must travel for its paws to stay planted. */
export const MOVES = {
    sit: {seconds: 4.8, loop: true, at: settle},
    creep: {seconds: 0.95, loop: true, at: creep, speed: pace(CREEP, 0.95)},
    bound: {seconds: 0.56, loop: true, at: bound, speed: pace(BOUND, 0.56)},
    knead: {seconds: 1.5, loop: true, at: knead},
    nuzzle: {seconds: 2.4, at: nuzzle},
    bonk: {seconds: 0.62, at: bonk},
    squish: {seconds: 1.15, at: squish},
    wobble: {seconds: 1.5, at: wobble},
    faceplant: {seconds: 2.9, at: faceplant},
    bounce: {seconds: 1.8, at: bounce},
    toss: {seconds: 1.9, at: toss},
    periscope: {seconds: 2.3, at: periscope},
    perk: {seconds: 1.4, at: perk},
    taffy: {seconds: 2.7, at: taffy},
    emerge: {seconds: 2.1, at: emerge},
    blow: {seconds: 2.2, at: blow},
};
