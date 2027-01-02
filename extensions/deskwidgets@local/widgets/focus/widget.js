// SPDX-License-Identifier: GPL-3.0-or-later
// Twenty-five minutes for one thing. They run on under a window; seconds are drawn only while the card is seen.
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {starter, row, text, action} from '../../host/starter.js';
import {LENGTH, read, toggled, written} from './clock.js';

const KEY = 'focus-timer';

export function create(context) {
    const {preferences, preview} = context;
    let bell = 0;
    const silence = () => {
        if (bell)
            GLib.Source.remove(bell);
        bell = 0;
    };
    // rings once, whichever card comes first, and also when they ended behind a lock
    const ring = () => {
        silence();
        const {left, running, over} = read(preferences.get_string(KEY), Date.now());
        if (over) {
            preferences.set_string(KEY, '');
            Main.notify('Focus', 'Your 25 minutes are over. Time for a break.');
        } else if (running) {
            bell = GLib.timeout_add(GLib.PRIORITY_DEFAULT, left * 1000 + 50, () => {
                bell = 0;
                ring();
                return GLib.SOURCE_REMOVE;
            });
        }
    };
    const heard = preview ? 0 : preferences.connect(`changed::${KEY}`, ring);
    if (!preview)
        ring();
    const card = starter(context, ctx => {
        const {body, small, watch, after, face} = ctx;
        const press = () => preview || preferences.set_string(KEY, toggled(preferences.get_string(KEY), Date.now()));
        const reset = () => preview || preferences.set_string(KEY, '');
        const show = face ? face(ctx, {press, reset}) : original();
        function original() {
            const line = row(body);
            const time = text(line, '', 'dw-figure');
            time.x_expand = true;
            const start = action(line, 'Start', press, 'media-playback-start-symbolic');
            action(line, 'Start over', reset, 'view-refresh-symbolic').visible = !small;
            const says = text(body, '');
            return ({left, running, words}) => {
                time.text = written(left);
                start.child.icon_name = `media-playback-${running ? 'pause' : 'start'}-symbolic`;
                says.text = words;
            };
        }
        let turn = 0;
        const tick = () => {
            const {left, running} = read(preferences.get_string(KEY), Date.now()), mine = ++turn;
            show({left, running, time: written(left), share: left / LENGTH, words: running ? 'One thing at a time' : left < LENGTH ? 'Paused' : 'Ready'});
            if (running)
                after(left % 1 * 1000 + 20, () => mine === turn && tick());
        };
        watch(preferences, `changed::${KEY}`, tick);
        tick();
    });
    const {destroy} = card;
    return Object.assign(card, {destroy() {
        silence();
        if (heard)
            preferences.disconnect(heard);
        destroy();
    }});
}
