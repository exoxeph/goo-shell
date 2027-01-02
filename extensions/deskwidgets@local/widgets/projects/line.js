// SPDX-License-Identifier: GPL-3.0-or-later
// A line of the card: a click opens the project; under the pointer come the other ways to open it, and "meant to stay here".
import Clutter from 'gi://Clutter';
import St from 'gi://St';

const {CENTER, END} = Clutter.ActorAlign;

/**
 * `look`: {name, branch, says: (parent, text, line) => adds a label, tool: (parent, icon, title, run) => adds and gives a button}.
 * `act`: {open, terminal (or null), page, keep}, each told the line. `roomy`: the tools are always there. `hint`: told what a button does.
 */
export function addLine(parent, line, {look, act, roomy, hint, preview}) {
    const {name, branch, says, waits, web} = line;
    const all = new St.BoxLayout({style: 'spacing: 10px;', x_expand: true, reactive: true, track_hover: true});
    const words = new St.BoxLayout({style: 'spacing: 7px;', x_expand: true, y_align: CENTER});
    look.name(words, name, line);
    if (branch)
        look.branch(words, branch, line);
    const button = new St.Button({child: words, x_expand: true, can_focus: !preview, reactive: !preview, style_class: 'sk-line', accessible_name: `Open ${name}, ${says}`});
    button.connect('clicked', () => act.open(line));
    all.add_child(button);
    const end = new St.Widget({layout_manager: new Clutter.BinLayout(), y_align: CENTER});
    const tools = new St.BoxLayout({x_align: END, y_align: CENTER, x_expand: true});
    const label = new St.BoxLayout({x_align: END, y_align: CENTER, x_expand: true});
    look.says(label, says, line);
    (roomy ? all : end).add_child(label);
    end.add_child(tools);
    all.add_child(end);
    const hints = new Map([[button, 'Open']]);
    const tool = (icon, title, run) => {
        const made = look.tool(tools, icon, title, () => run(line));
        made.reactive = made.can_focus = !preview;
        hints.set(made, title);
    };
    if (act.terminal)
        tool('utilities-terminal-symbolic', 'Terminal', act.terminal);
    if (web)
        tool('web-browser-symbolic', 'GitHub page', act.page);
    if (waits)
        tool('view-pin-symbolic', 'Meant to stay', act.keep);
    const on = actor => actor.hover || actor.has_key_focus();
    const paint = () => {
        const near = all.hover || [...hints.keys()].some(on), over = [...hints].findLast(([actor]) => on(actor));
        tools.opacity = near || roomy ? 255 : 0;
        label.opacity = near && !roomy ? 0 : 255;
        hint(over?.[1] ?? null);
    };
    for (const actor of [all, ...hints.keys()]) {
        for (const signal of ['notify::hover', 'key-focus-in', 'key-focus-out'])
            actor.connect(signal, paint);
    }
    tools.opacity = roomy ? 255 : 0;
    parent.add_child(all);
}
