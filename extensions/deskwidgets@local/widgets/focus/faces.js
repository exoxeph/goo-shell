// SPDX-License-Identifier: GPL-3.0-or-later
// The focus timer in the looks. Built once; gives the function that shows {time, share, running, words}.
import Clutter from 'gi://Clutter';

const {CENTER} = Clutter.ActorAlign;
const START = 'media-playback-start-symbolic', PAUSE = 'media-playback-pause-symbolic';

export function stealth({kit, body, small, large}, {press, reset}) {
    let time, words, set, keys;
    if (small) {
        const box = kit.col(body, 'padding: 13px 18px 14px;', {y_expand: true});
        const line = kit.row(box), left = kit.col(line, '', {x_expand: true});
        words = kit.text(left, '', {size: 12, color: 'mid'});
        time = kit.figure(left, '', {size: 33, line: 34, track: -0.04});
        keys = kit.row(line);
        kit.spring(box);
        set = kit.meter(box);
    } else {
        const box = kit[large ? 'row' : 'col'](body, `padding: 12px; ${large ? 'spacing: 18px;' : ''}`, {y_expand: true, x_expand: true});
        const side = large ? 172 : 136, around = kit.stack(box, {x_expand: !large, y_expand: true});
        set = kit.ring(around, side);
        const inside = kit.col(around, '', {x_expand: true, y_expand: true, x_align: CENTER, y_align: CENTER});
        time = kit.text(inside, '', {size: large ? 36 : 30, weight: kit.heavy, x_align: CENTER, style: 'letter-spacing: -1px;'});
        if (large) {
            const beside = kit.col(box, 'spacing: 10px;', {x_expand: true, y_align: CENTER});
            kit.text(beside, 'Focus', {size: 16, weight: 600});
            words = kit.text(beside, '', {color: 'mid', size: 13, wrap: true});
            keys = kit.row(beside, 'spacing: 6px;');
        } else {
            words = kit.text(inside, '', {size: 12, color: 'low', x_align: CENTER});
            keys = kit.row(box, 'spacing: 6px;', {x_align: CENTER});
        }
    }
    const main = kit.button(keys, START, 'Start', press, {main: large});
    if (!small)
        kit.button(keys, 'view-refresh-symbolic', 'Start over', reset);
    return state => {
        time.text = state.time;
        words.text = state.words === 'Ready' && !large ? 'Focus' : state.words;
        set(state.share);
        main.child.icon_name = state.running ? PAUSE : START;
        main.accessible_name = state.running ? 'Pause' : 'Start';
    };
}

export const smoke = stealth;

export function terminal({kit, body, small, large}, {press, reset}) {
    const {right} = kit.head(body, 'focus');
    const box = kit.col(body, `padding: ${small ? 9 : 16}px 16px ${small ? 11 : 14}px;`, {y_expand: true});
    const line = kit.row(box, '', {y_expand: !small}), time = kit.text(line, '', {size: large ? 64 : small ? 24 : 38, weight: 700, x_expand: true, x_align: small ? Clutter.ActorAlign.START : CENTER});
    if (small)
        kit.spring(box);
    const set = kit.meter(box), keys = small ? line : kit.row(box, 'spacing: 8px; padding-top: 12px;');
    const main = kit.pill(keys, 'Start', press, true);
    if (!small)
        kit.pill(keys, 'Reset', reset);
    return state => {
        time.text = state.time;
        right.text = state.words === 'Paused' ? 'paused' : state.running ? 'running' : 'ready';
        set(state.share);
        main.say(small ? state.running ? 'stop' : 'go' : state.running ? 'Pause' : 'Start');
    };
}
