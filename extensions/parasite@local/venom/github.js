// Venom's GitHub panel: a root grows out of its button and forks like a commit graph, flesh fills in between the branches,
// and the panel is what is left when that has dried. Menus hands the panel over (mood.own).
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {Dried, Root} from './graft-look.js';
import {END, Graft, HEALED, LENGTH, grown} from './graft.js';
import {Look} from './look.js';
import {MenuCarry} from './menus.js';
import {FULL} from './web.js';

export class Github extends MenuCarry {
    _kinds = [Dried, Look, Root];
    // a panel that shows nothing yet
    _hidden = {place: [0, 0, 1, 1], panel: [1, 1, 0, 1], fit: [1, 1], time: [0, 0, 0, 0]};

    _takes(menu) {
        return menu === Main.panel.statusArea['codepulse@local']?.menu;
    }

    _make(state, {width, height, pill}) {
        const box = {width, height, root: [(pill[0] + pill[2]) / 2, pill[3] - 6]};
        state.web ??= new Graft(box);
        if (state.web.front === 0)
            state.drawn = box;
        state.web.open(box);
    }

    _draw({web: graft, drawn}, {width, height, pill}, corner) {
        const shared = {
            panel: [width, height, corner, graft.size],
            fit: [drawn.width / width, drawn.height / height],
            time: [graft.front, graft.seed, graft.swell, grown(graft.front) * LENGTH * graft.size],
            lines: graft.lines, kinds: graft.kinds, cells: graft.near,
        };
        const fading = Math.max(0, (graft.front - 0.5) / (END - 0.5));
        return {cut: shared, goo: {...shared, pill}, look: {time: [1.2 + (FULL - 1.2) * fading, graft.seed, 0, 0], room: [1e5, 1e5, 0]}};
    }

    _hold(graft, t) {
        for (let i = 0; graft.opening && i < 2000 && graft.front < t * END; i++)
            graft.step(0.002);
        if (!graft.opening)
            graft.front = (1 - t) * HEALED;
    }
}
