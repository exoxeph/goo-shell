// SPDX-License-Identifier: GPL-3.0-or-later
// The song in the looks: its cover is the tile. Each gives the function that shows where in the song it is, in seconds.
import Clutter from 'gi://Clutter';
import St from 'gi://St';

const minutes = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function stealth({kit, body, small, large, preview}, {title, artist, album, cover, buttons, length, playing, seek, visualiser}) {
    // on a cover the words are light in either theme
    const on = cover ? kit.night : kit;
    const stack = kit.stack(body);
    if (cover)
        kit.cover(stack, cover);
    const box = on.col(stack, 'padding: 14px 18px 13px;', {x_expand: true, y_expand: true});
    on.spring(box);
    if (visualiser)
        visualiser(box);
    const line = on.row(box, large ? 'padding-top: 12px;' : ''), words = on.col(line, '', {x_expand: true});
    on.text(words, title, {size: large ? 21 : small ? 15 : 18, weight: 600});
    if (artist)
        on.text(words, large && album ? `${artist}, ${album}` : artist, {color: cover ? '#c2c5cc' : 'mid', size: small ? 13 : 14});
    const keys = small ? on.row(box, 'padding-top: 4px; spacing: 4px;') : on.row(line, 'spacing: 4px;');
    for (const [name, icon, run] of buttons)
        on.button(keys, icon, name, run, {main: name === 'PlayPause', side: small ? 30 : 34, size: 16}).reactive = !preview;
    if (!length)
        return () => {};
    const wave = on.wave(box, seek, 'margin-top: 10px;');
    let from;
    if (large) {
        const foot = on.row(box, 'padding-top: 6px;');
        from = on.text(foot, '', {size: 12, color: 'mid'});
        on.spring(foot);
        on.text(foot, minutes(length), {size: 12, color: 'mid'});
    }
    return at => {
        wave([at / length, playing]);
        if (from)
            from.text = minutes(at);
    };
}

/** The cover goes over into the glass; the words stand at the right. */
export function smoke(ctx, song) {
    const {kit, body, small, large, preview} = ctx, {title, artist, cover, buttons, length, playing, seek, visualiser} = song;
    if (small)
        return stealth(ctx, song);
    const stack = kit.stack(body), end = {x_align: Clutter.ActorAlign.END};
    if (cover)
        kit.beside(stack, cover, large ? 250 : 190);
    const box = kit.col(stack, 'padding: 18px 20px 16px;', {x_expand: true, y_expand: true});
    kit.text(box, title, {size: large ? 24 : 19, weight: 500, ...end});
    if (artist)
        kit.text(box, artist, {color: 'mid', ...end});
    kit.spring(box);
    if (visualiser)
        visualiser(box);
    const keys = kit.row(box, 'spacing: 6px;', end);
    for (const [name, icon, run] of buttons)
        kit.button(keys, icon, name, run, {main: name === 'PlayPause', size: 16}).reactive = !preview;
    if (!length)
        return () => {};
    const wave = kit.wave(box, seek, 'margin-top: 12px;');
    return at => wave([at / length, playing]);
}

const WORDS = {Previous: 'prev', Next: 'next'};

export function terminal({kit, body, small, large, preview}, {title, artist, album, cover, buttons, length, playing, visualiser}) {
    kit.head(body, 'music', small ? '' : playing ? 'playing' : 'paused');
    const box = kit.col(body, `padding: ${small ? 14 : 16}px 16px 10px;`, {y_expand: true}), line = kit.row(box, 'spacing: 16px;');
    if (cover && !small) {
        const side = large ? 128 : 92;
        line.add_child(new St.Widget({style: `width: ${side}px; height: ${side}px; border-radius: 4px; background-image: url("${cover.get_uri()}"); background-size: cover;`}));
    }
    const words = kit.col(line, '', {x_expand: true});
    kit.text(words, title, {weight: 700, size: large ? 17 : 14});
    if (artist)
        kit.text(words, artist, {color: 'mid'});
    if (large && album)
        kit.text(words, album, {color: 'mid'});
    kit.spring(words);
    const time = length ? kit.text(words, '', {color: 'mid'}) : null;
    kit.spring(box);
    if (visualiser) {
        visualiser(box);
        kit.row(box, 'height: 10px;');
    }
    const bar = length ? kit.meter(box) : null, keys = kit.row(box, `spacing: ${small ? 2 : 10}px; padding-top: 8px;`);
    for (const [name, , run] of buttons) {
        if (!small || name !== 'Previous')
            kit.pill(keys, WORDS[name] ?? (playing ? 'pause' : 'play'), run, name === 'PlayPause').reactive = !preview;
    }
    return at => {
        if (!bar)
            return;
        bar(at / length);
        time.text = `${minutes(at)} / ${minutes(length)}`;
    };
}
