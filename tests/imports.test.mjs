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

test('an add-on imports only what lies in its own folder, and only names that are there', () => {
    const wrong = [];
    for (const file of [...readdirSync(`${root}extensions`, {recursive: true}).map(name => `extensions/${name}`),
        ...readdirSync(`${root}greeter`, {recursive: true}).map(name => `greeter/${name}`)].filter(name => name.endsWith('.js'))) {
        const code = readFileSync(root + file, 'utf8');
        for (const [, names, from] of code.matchAll(/^import\s*(?:\{([^}]*)\}\s*from\s*|[^{}'"]*)'(\.[^']*)'/gm)) {
            const target = new URL(from, `file:///${file}`).pathname.slice(1);
            if (target.split('/')[1] !== file.split('/')[1]) {
                wrong.push(`${file} imports ${from}`);
                continue;
            }
            const there = readFileSync(root + target, 'utf8');
            for (const name of (names ?? '').split(',').map(each => each.trim().split(/\s+as\s+/)[0]).filter(Boolean))
                if (!new RegExp(`^export[^;(]*\\b${name}\\b`, 'm').test(there))
                    wrong.push(`${name} is not in ${target} (${file})`);
        }
    }
    assert.deepEqual(wrong, []);
});
