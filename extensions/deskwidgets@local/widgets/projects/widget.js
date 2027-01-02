// SPDX-License-Identifier: GPL-3.0-or-later
// What is only on this laptop, as the Code add-on finds it in your project folders, and a quick way into your projects.
import {action, provider, row, starter, text} from '../../host/starter.js';
import {addLine} from './line.js';
import * as Open from './open.js';
import {words} from './words.js';

/** The card in Original. */
function plain({body, header, small, large, end}, act) {
    const hint = text(header, '', 'dw-task-meta');
    end(() => hint.destroy());
    // the whole name has no room there
    if (small)
        header.get_child_at_index(1).text = 'ONLY HERE';
    const look = {
        name: (parent, name) => text(parent, name, 'dw-task-title'),
        branch: (parent, branch) => text(parent, branch, 'dw-task-meta'),
        says: (parent, says) => text(parent, says, 'dw-task-meta'),
        tool: (parent, icon, title, run) => {
            const button = action(parent, title, run, icon);
            button.add_style_class_name('dw-tool');
            button.child.icon_size = 15;
            return button;
        },
    };
    return ({safe, count, title, right, lines}) => {
        if (small) {
            text(body, String(safe ? lines.length && '✓' : count), 'dw-figure');
            text(body, safe ? title : lines[0].name);
            return;
        }
        hint.text = right;
        if (safe)
            text(body, title, 'dw-strong');
        const list = row(body, true, 'dw-projects');
        for (const line of lines)
            addLine(list, line, {look, act, roomy: large, preview: act.preview, hint: says => (hint.text = says ?? right)});
    };
}

export function create(context) {
    return starter(context, ctx => {
        const {actor, large, small, face, guard, clear, empty, preview} = ctx;
        const room = small ? 1 : face ? 5 : large ? 8 : 3;
        let code;
        const act = {
            preview, open: guard(({path}) => Open.editor(path)), terminal: Open.hasTerminal() && guard(({path}) => Open.terminal(path)),
            page: guard(({web}) => Open.page(web)), keep: guard(({key}) => code.keepHere(key)),
        };
        const show = (face ?? plain)(ctx, act);
        provider(ctx, 'codepulse@local', source => {
            if (!source?.watchProjects)
                return empty(words(null).says);
            code = source;
            let told;
            const release = source.watchProjects(guard(news => {
                const now = words(news, room), key = JSON.stringify(now);
                // it looks again under the pointer: the lines stay as they are while nothing changed
                if (key === told)
                    return;
                told = key;
                if (now.says)
                    return empty(now.says);
                clear();
                show(now);
            }));
            const hover = actor.connect('enter-event', guard(() => source.refreshProjects()));
            return () => {
                release();
                actor.disconnect(hover);
            };
        });
    });
}
