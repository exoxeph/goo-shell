import St from 'gi://St';
import {add, box, button} from '../dashboard/ui.js';

export const commands = [
    ['Heading', '## '], ['Task', '- [ ] '], ['List', '- '], ['Number', '1. '],
    ['Quote', '> '], ['Note', '> [!note] '], ['Rule', '---'], ['Code', '```js\n\n```'],
    ['Table', '| A | B |\n| --- | --- |\n|   |   |'],
];

export function tools(edit, slash) {
    const bar = box(true, 'md-tools');
    if (slash) {
        for (let i = 0; i < commands.length; i += 3) {
            const row = box();
            for (const [name, value] of commands.slice(i, i + 3))
                add(row, button(name, () => edit.command(value)));
            add(bar, row);
        }
        return bar;
    }
    const row = box();
    add(bar, add(row, button('B', () => edit.format('**')), button('Highlight', () => edit.format('=='))));
    for (const color of ['#77dfae', '#80abff', '#ff8fa4']) {
        const dot = button('●', () => edit.format('<mark style="background-color:' + color + '">', '</mark>'), 'db-dot');
        dot.style = 'color: ' + color + ';';
        dot.accessible_name = 'Highlight ' + color;
        add(row, dot);
    }
    add(row, button('</>', () => edit.format('`')), button('Link', () => {
        const url = new St.Entry({hint_text: 'https://', can_focus: true, x_expand: true});
        const apply = () => {
            if (/^https?:\/\/[^\s)]+$/i.test(url.get_text())) edit.format('[', '](' + url.get_text() + ')');
        };
        url.clutter_text.connect('activate', apply);
        add(bar, add(box(), url, button('Apply', apply)));
        url.grab_key_focus();
    }));
    return bar;
}
