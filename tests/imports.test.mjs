// A missing import only shows once that line runs, and then the whole add-on fails to start. This finds it without a desktop.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';

const root = new URL('../', import.meta.url).pathname;
const NAMES = ['GLib', 'Gio', 'St', 'Main', 'Clutter', 'GObject', 'Shell', 'Meta', 'Pango', 'Cairo', 'PanelMenu', 'PopupMenu', 'Graphene', 'Cogl', 'Soup', 'GdkPixbuf'];

test('what a file uses, it imports', () => {
    const missing = [];
    for (const dir of ['extensions', 'greeter'])
        for (const file of readdirSync(root + dir, {recursive: true}).filter(name => name.endsWith('.js'))) {
            const code = readFileSync(`${root}${dir}/${file}`, 'utf8').replace(/\/\*.*?\*\/|(^|\s)\/\/[^\n]*/gs, '');
            for (const name of NAMES) {
                const used = new RegExp(`(?<![\\w.'/])${name}\\.`).test(code);
                const known = new RegExp(`import[^;]*\\b${name}\\b[^;]*from|(const|let)[^;=]*\\b${name}\\b[^;=]*=|function[^)]*\\b${name}\\b[^)]*\\)`).test(code);
                if (used && !known)
                    missing.push(`${name} in ${file}`);
            }
        }
    assert.deepEqual(missing, []);
});
